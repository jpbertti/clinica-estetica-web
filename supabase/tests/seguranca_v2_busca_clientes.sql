-- ============================================================================
-- Auditoria 12/12, V2: busca de clientes não serve para varrer a base
-- ----------------------------------------------------------------------------
-- Quem não é cliente da clínica aparece só com o nome abreviado ("Mariana V."),
-- sem telefone, e-mail, foto ou data de cadastro. Busca por e-mail ou telefone
-- exatos tem limite de 60 por clínica por hora; a que só acha cliente da
-- própria clínica não conta.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_v2_busca_clientes.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica, renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.sem_jwt() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.cria_cliente(p_id UUID, p_nome TEXT, p_email TEXT, p_tel TEXT) RETURNS VOID
LANGUAGE sql AS $$
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
            p_email, '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (p_id, p_nome, p_email, p_tel, 'cliente')
    ON CONFLICT (id) DO UPDATE SET nome_completo = EXCLUDED.nome_completo, telefone = EXCLUDED.telefone;
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; a2 UUID;
    fora UUID := '00000000-0000-4000-a000-0000000000f1';
    minha UUID := '00000000-0000-4000-a000-0000000000f2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND pc.profissional_id <> a1 ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR a2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    -- Cliente só da Renova (de fora para a Bella) e cliente da Bella.
    PERFORM pg_temp.cria_cliente(fora, 'Mariana Fora Vasconcelos', 'mariana.v2@auditoria.test', '11977770201');
    PERFORM pg_temp.cria_cliente(minha, 'Bruna Da Casa', 'bruna.v2@auditoria.test', '11977770202');
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c2, fora, 'servidor'), (c1, minha, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('a2', a2),
                            ('fora', fora), ('minha', minha);
END $$;

-- ── Nome abreviado e nenhum contato de quem é de fora ──────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V2.1 cliente de fora achada pelo e-mail vem só com o nome abreviado',
    r.id = pg_temp.id('fora') AND r.nome_completo = 'Mariana V.' AND NOT r.vinculado,
    format('nome=%s', r.nome_completo))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), 'mariana.v2@auditoria.test')) r ON true;
SELECT pg_temp.ok('V2.2 sem e-mail, telefone, foto nem data de cadastro',
    r.email IS NULL AND r.telefone IS NULL AND r.avatar_url IS NULL AND r.criado_em IS NULL,
    format('email=%s tel=%s', r.email, r.telefone))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), '(11) 97777-0201')) r ON true;
SELECT pg_temp.ok('V2.3 cliente da própria clínica continua com nome completo e contato',
    r.nome_completo = 'Bruna Da Casa' AND r.telefone = '11977770202' AND r.vinculado,
    format('nome=%s tel=%s', r.nome_completo, r.telefone))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), 'Bruna Da')) r ON true;
-- O pedido de vínculo continua funcionando com o id que a busca devolve.
SELECT pg_temp.ok('V2.4 pedir vínculo de quem foi achada continua funcionando',
    public.solicitar_vinculo_cliente(pg_temp.id('c1'), pg_temp.id('fora')) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── Limite por clínica por hora ────────────────────────────────────────────
-- Já foram 2 buscas por contato (V2.1 e V2.2). Varredura de telefones: 200 seguidas.
CREATE TEMP TABLE _varredura (i INT, aceita BOOLEAN, nome TEXT);
GRANT ALL ON _varredura TO authenticated;
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE i INT; v_nome TEXT;
BEGIN
    FOR i IN 1..200 LOOP
        BEGIN
            -- A cada 10, um número que existe (cliente de fora).
            SELECT b.nome_completo INTO v_nome
              FROM public.buscar_clientes(pg_temp.id('c1'),
                     CASE WHEN i % 10 = 0 THEN '11977770201' ELSE '119' || lpad((60000000 + i)::text, 8, '0') END) b
             LIMIT 1;
            INSERT INTO _varredura VALUES (i, true, v_nome);
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO _varredura VALUES (i, false, NULL);
        END;
    END LOOP;
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V2.5 das 200 buscas por telefone, só 58 passam (60 por hora, 2 já usadas)',
    count(*) FILTER (WHERE aceita) = 58, format('aceitas=%s', count(*) FILTER (WHERE aceita)))
  FROM _varredura;
SELECT pg_temp.ok('V2.6 depois do limite, todas recusadas',
    bool_and(NOT aceita), format('primeira recusada=%s', min(i) FILTER (WHERE NOT aceita)))
  FROM _varredura WHERE i > 58;
SELECT pg_temp.ok('V2.7 nenhuma das aceitas trouxe nome completo de cliente de fora',
    NOT EXISTS (SELECT 1 FROM _varredura WHERE nome = 'Mariana Fora Vasconcelos'));
SELECT pg_temp.ok('V2.8 as buscas ficam registradas por clínica',
    (SELECT count(*) FROM public.busca_clientes_registro WHERE clinica_id = pg_temp.id('c1')) = 60,
    (SELECT count(*)::text FROM public.busca_clientes_registro WHERE clinica_id = pg_temp.id('c1')));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V2.9 depois do limite, a busca por nome das clientes da clínica continua',
    EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), 'Bruna') WHERE id = pg_temp.id('minha')));
SELECT pg_temp.ok('V2.10 e o telefone exato de uma cliente da clínica também',
    EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), '11977770202') WHERE id = pg_temp.id('minha')));
DO $$ BEGIN
    PERFORM * FROM public.buscar_clientes(pg_temp.id('c1'), 'mariana.v2@auditoria.test');
    PERFORM pg_temp.ok('V2.11 e-mail de fora depois do limite é recusado com mensagem', false);
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.ok('V2.11 e-mail de fora depois do limite é recusado com mensagem',
                       SQLERRM = public.msg('busca_clientes.limite'), SQLERRM);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('V2.12 o limite é por clínica: a Renova continua buscando',
    EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c2'), 'bruna.v2@auditoria.test')
             WHERE id = pg_temp.id('minha') AND nome_completo = 'Bruna C.'));
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── Nome abreviado ─────────────────────────────────────────────────────────
SELECT pg_temp.ok('V2.13 abreviação: um nome só, espaços sobrando e nulo',
    public.fn_nome_abreviado('Mariana') = 'Mariana'
    AND public.fn_nome_abreviado('  ana   paula  souza ') = 'Ana S.'
    AND public.fn_nome_abreviado(NULL) IS NULL,
    public.fn_nome_abreviado('  ana   paula  souza '));

-- Resultado (o erro desfaz tudo)
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
