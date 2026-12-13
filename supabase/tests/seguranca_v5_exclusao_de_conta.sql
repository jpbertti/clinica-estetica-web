-- ============================================================================
-- Auditoria 12/12, V5: "Excluir minha conta" apaga os dados pessoais
-- ----------------------------------------------------------------------------
-- Depois de excluir: nome "Cliente removida"; telefone, CPF e foto apagados
-- (também nos metadados do login); o telefone fica livre para outra conta; a
-- clínica vê a cliente removida sem contato; o histórico (atendimentos) fica.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_v5_exclusao_de_conta.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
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
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000000f6';
    nova UUID := '00000000-0000-4000-a000-0000000000f7';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, phone,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'sai.v5@auditoria.test', '', '5511966660501', now(), now(), now(), '{}',
            '{"nome_completo": "Joana Sai da Silva", "telefone": "11966660501", "cpf": "52998224725"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, cpf, avatar_url, tipo)
    VALUES (cli, 'Joana Sai da Silva', 'sai.v5@auditoria.test', '11966660501', '52998224725',
            'https://exemplo.test/perfis/foto.jpg', 'cliente')
    ON CONFLICT (id) DO UPDATE SET nome_completo = EXCLUDED.nome_completo, telefone = EXCLUDED.telefone,
                                   cpf = EXCLUDED.cpf, avatar_url = EXCLUDED.avatar_url;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;
    -- Um atendimento passado (fica) e um futuro (é cancelado).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, criado_em)
    VALUES (c1, cli, p1, s1, now() - interval '30 days', 'concluido', now() - interval '31 days');
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
    VALUES (c1, cli, p1, s1, timestamptz '2034-05-02 09:00-03', 'confirmado');
    INSERT INTO public.lista_espera (clinica_id, cliente_id) VALUES (c1, cli);

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('cli', cli), ('nova', nova);
END $$;

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT public.excluir_meus_dados();
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.ok('X1 nome vira "Cliente removida"', nome_completo = 'Cliente removida', nome_completo)
  FROM public.perfis WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X2 telefone, CPF e foto apagados',
    telefone IS NULL AND cpf IS NULL AND avatar_url IS NULL,
    format('tel=%s cpf=%s foto=%s', telefone, cpf, avatar_url))
  FROM public.perfis WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X3 conta desligada e e-mail liberado',
    NOT ativo AND email LIKE 'encerrada+%@conta-encerrada.local', email)
  FROM public.perfis WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X4 login sem nome, telefone nem CPF nos metadados',
    phone IS NULL AND NOT (raw_user_meta_data ?| ARRAY['nome_completo', 'telefone', 'cpf'])
    AND email LIKE 'encerrada+%',
    format('phone=%s meta=%s', phone, raw_user_meta_data))
  FROM auth.users WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X5 agendamento futuro cancelado; o passado fica',
    (SELECT status FROM public.agendamentos WHERE cliente_id = pg_temp.id('cli') AND data_hora > now()) = 'cancelado'
    AND (SELECT status FROM public.agendamentos WHERE cliente_id = pg_temp.id('cli') AND data_hora < now()) = 'concluido');
SELECT pg_temp.ok('X6 lista de espera cancelada',
    NOT EXISTS (SELECT 1 FROM public.lista_espera WHERE cliente_id = pg_temp.id('cli') AND status = 'aguardando'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('X7 a clínica vê "Cliente removida" sem contato',
    l.nome_completo = 'Cliente removida' AND l.telefone IS NULL AND NOT l.email LIKE 'sai.v5%',
    format('nome=%s tel=%s email=%s', l.nome_completo, l.telefone, l.email))
  FROM public.listar_clientes_clinica(pg_temp.id('c1')) l WHERE l.id = pg_temp.id('cli');
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.ok('X8 o telefone fica livre para outra conta',
    NOT public.fn_telefone_em_uso('(11) 96666-0501', pg_temp.id('nova')));
SELECT pg_temp.ok('X9 o pedido de exclusão fica registrado',
    EXISTS (SELECT 1 FROM public.consentimentos
             WHERE user_id = pg_temp.id('cli') AND documento = 'exclusao_conta'));

-- Conta da equipe não usa a autoexclusão.
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    PERFORM public.excluir_meus_dados();
    PERFORM pg_temp.ok('X10 admin não usa a autoexclusão', false);
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.ok('X10 admin não usa a autoexclusão',
                       SQLERRM = public.msg('conta.exclusao_so_cliente'), SQLERRM);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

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
