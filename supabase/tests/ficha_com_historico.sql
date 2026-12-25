-- ============================================================================
-- Auditoria de dezembro, P-09: a ficha guarda cada versão
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/ficha_com_historico.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END;
$$;

DO $$
DECLARE
    c1 UUID; adm UUID; s1 UUID; ag UUID; f1 UUID; f2 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000009d1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT profissional_id INTO adm FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm IS NULL OR s1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
                            raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated', 'p09@seguranca.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo) VALUES (cli, 'Cliente P09', 'p09@seguranca.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, adm, s1, timestamptz '2033-07-01 09:00-03', 100, 'confirmado') RETURNING id INTO ag;
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, agendamento_id, respostas_cliente)
    VALUES (c1, cli, 'facial', ag, '{"alergia": "nenhuma"}') RETURNING id INTO f1;
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, respostas_cliente)
    VALUES (c1, cli, 'facial', '{"alergia": "nenhuma"}') RETURNING id INTO f2;
    INSERT INTO _ctx VALUES ('adm', adm), ('cli', cli), ('ag', ag), ('f1', f1), ('f2', f2);
END $$;

SELECT pg_temp.como('cli');
SELECT pg_temp.ok('A1 antes do atendimento a cliente corrige', NOT public.ficha_fechada(pg_temp.id('f1'))
    AND pg_temp.erro(format('UPDATE public.fichas_anamnese SET respostas_cliente = %L WHERE id = %L', '{"alergia": "látex"}', pg_temp.id('f1'))) IS NULL);
SELECT pg_temp.ok('A2 e a resposta anterior fica guardada, com quem mudou',
    (SELECT count(*) = 1 AND bool_and(respostas_cliente->>'alergia' = 'nenhuma' AND alterado_por = pg_temp.id('cli'))
       FROM public.fichas_anamnese_versoes WHERE ficha_id = pg_temp.id('f1')));
SELECT pg_temp.ok('A3 salvar sem mudar nada não cria versão',
    pg_temp.erro(format('UPDATE public.fichas_anamnese SET respostas_cliente = %L WHERE id = %L', '{"alergia": "látex"}', pg_temp.id('f1'))) IS NULL
    AND (SELECT count(*) FROM public.fichas_anamnese_versoes) = 1);
SELECT pg_temp.ok('A4 ninguém mexe no histórico',
    pg_temp.erro('UPDATE public.fichas_anamnese_versoes SET respostas_cliente = ''{}''') = '42501'
    AND pg_temp.erro('DELETE FROM public.fichas_anamnese_versoes') = '42501');
RESET ROLE;

SELECT set_config('request.jwt.claims', '', true);
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag');

SELECT pg_temp.como('cli');
SELECT pg_temp.ok('B1 depois do atendimento a cliente não altera a ficha dele', public.ficha_fechada(pg_temp.id('f1'))
    AND pg_temp.erro(format('UPDATE public.fichas_anamnese SET respostas_cliente = ''{}'' WHERE id = %L', pg_temp.id('f1'))) = '42501');
SELECT pg_temp.ok('B2 nem a ficha sem atendimento ligado',
    pg_temp.erro(format('UPDATE public.fichas_anamnese SET respostas_cliente = ''{}'' WHERE id = %L', pg_temp.id('f2'))) = '42501');
SELECT pg_temp.ok('B3 mas continua lendo', (SELECT count(*) FROM public.fichas_anamnese) = 2);
RESET ROLE;
SELECT pg_temp.como('adm');
SELECT pg_temp.ok('B4 a equipe corrige',
    pg_temp.erro(format('UPDATE public.fichas_anamnese SET respostas_profissional = %L WHERE id = %L', '{"obs": "teste"}', pg_temp.id('f1'))) IS NULL);
SELECT pg_temp.ok('B5 e isso também vira versão', (SELECT count(*) FROM public.fichas_anamnese_versoes WHERE ficha_id = pg_temp.id('f1') AND alterado_por = pg_temp.id('adm')) = 1);
RESET ROLE;

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
