-- ============================================================================
-- Observações da clínica sobre a cliente (07/12/2026)
-- ----------------------------------------------------------------------------
-- A observação fica em clinica_cliente_notas, uma por clínica. Só a equipe da
-- clínica lê e grava (salvar_observacoes_cliente). A própria cliente e a
-- equipe de outra clínica não leem. O cadastro manual grava a observação ali,
-- não no perfil.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/observacoes_cliente.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda o SQL e devolve a mensagem do erro (NULL quando deu certo).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
-- Quantas notas da cliente quem está logado enxerga.
CREATE FUNCTION pg_temp.vistas(p_cliente UUID) RETURNS BIGINT LANGUAGE sql AS $$
    SELECT count(*) FROM public.clinica_cliente_notas WHERE cliente_id = p_cliente;
$$;
CREATE FUNCTION pg_temp.salvar(p_clinica UUID, p_cliente UUID, p_texto TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.chamar(format('SELECT public.salvar_observacoes_cliente(%L, %L, %L)',
                                 p_clinica, p_cliente, p_texto));
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; a1 UUID; v1 UUID;
    fora UUID := '00000000-0000-4000-a000-0000000071b1';  -- cliente só da renova
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR a1 IS NULL OR v1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', fora, 'authenticated', 'authenticated',
            'fora.obs@obs.test', '', now(), now(), now(), '{}', '{"full_name":"Fora Obs"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (fora, 'Fora Obs', 'fora.obs@obs.test', '11955557101', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c2, fora, 'cadastro_clinica');

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('a1', a1), ('v1', v1), ('fora', fora);
END $$;

-- ---------------------------------------------------------------------------
-- C. Cadastro manual grava a observação na clínica, não no perfil
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    INSERT INTO _ctx VALUES ('cli', public.cadastrar_cliente_clinica(
        pg_temp.id('c1'), 'nova.obs@obs.test', 'Senha@2026x', 'Nova Obs', '11955557102', NULL,
        '  Alergia a ácido  '));
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.ok('C0 cadastro roda', false, SQLERRM);
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('C1 observação gravada na clínica que cadastrou (aparada)',
    EXISTS (SELECT 1 FROM public.clinica_cliente_notas
             WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli')
               AND observacoes = 'Alergia a ácido'));
SELECT pg_temp.ok('C2 perfil fica sem a observação',
    (SELECT observacoes_internas FROM public.perfis WHERE id = pg_temp.id('cli')) IS NULL);

-- ---------------------------------------------------------------------------
-- L. Quem lê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('L1 profissional da clínica lê', pg_temp.vistas(pg_temp.id('cli')) = 1);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('L2 a própria cliente não lê', pg_temp.vistas(pg_temp.id('cli')) = 0);
SELECT pg_temp.ok('L3 nem pelo perfil (perfis_dados_internos)',
    NOT EXISTS (SELECT 1 FROM public.perfis_dados_internos(ARRAY[pg_temp.id('cli')])
                 WHERE observacoes_internas IS NOT NULL));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('v1'));
SELECT pg_temp.ok('L4 equipe de outra clínica não lê', pg_temp.vistas(pg_temp.id('cli')) = 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- G. Quem grava
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('G1 profissional da clínica edita', pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('cli'), 'Pele oleosa') IS NULL);
SELECT pg_temp.ok('G2 gravação direta na tabela é recusada',
    pg_temp.chamar(format('INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes) VALUES (%L, %L, %L)',
                          pg_temp.id('c1'), pg_temp.id('fora'), 'x')) IS NOT NULL);
SELECT pg_temp.ok('G3 cliente que não é da clínica é recusada',
    pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('fora'), 'x') IS NOT NULL);
SELECT pg_temp.ok('G4 texto acima de 5000 caracteres é recusado',
    pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('cli'), repeat('a', 5001)) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('G5 edição grava texto e autor',
    EXISTS (SELECT 1 FROM public.clinica_cliente_notas
             WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli')
               AND observacoes = 'Pele oleosa' AND atualizado_por = pg_temp.id('p1')));

SELECT pg_temp.como(pg_temp.id('v1'));
SELECT pg_temp.ok('G6 equipe de outra clínica não grava',
    pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('cli'), 'invadido') IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('G7 a própria cliente não grava',
    pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('cli'), 'eu mesma') IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('G8 texto vazio apaga a observação', pg_temp.salvar(pg_temp.id('c1'), pg_temp.id('cli'), '   ') IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('G9 não sobra linha depois de apagar',
    NOT EXISTS (SELECT 1 FROM public.clinica_cliente_notas
                 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli')));

-- ---------------------------------------------------------------------------
-- Resultado
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n)
      INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
