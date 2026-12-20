-- ============================================================================
-- Testes: admin cancela pacote sem pagamento registrado
-- (supabase/migrations/20270104000000_admin_cancela_pacote.sql).
-- - Admin da clínica cancela o contrato ativo sem pagamento: o contrato e as
--   sessões abertas viram canceladas; sessão concluída fica como está.
-- - Com pagamento registrado (pago, pago online, caixa, transação confirmada
--   ou sessão paga): recusa.
-- - Profissional, cliente e admin de outra clínica: não encontram o contrato.
-- - Contrato já cancelado: recusa.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/admin_cancela_pacote.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Contrato ativo da cliente, criado como dono (sem gatilhos de cliente).
CREATE FUNCTION pg_temp.contrato(p_nome TEXT) RETURNS VOID LANGUAGE sql AS $$
    WITH k AS (
        INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, status)
        VALUES (pg_temp.id('c1'), pg_temp.id('tpl'), pg_temp.id('cli'), 600, 3, 'ativo')
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM k;
$$;
-- Sessão do contrato, N dias à frente, na hora p_hora (UTC).
CREATE FUNCTION pg_temp.sessao(p_nome TEXT, p_contrato UUID, p_numero INT, p_status TEXT, p_dias INT, p_hora INT DEFAULT 13)
RETURNS VOID LANGUAGE sql AS $$
    WITH a AS (
        -- criado_em antes do horário: a sessão antiga passa no chk_data_hora_futura.
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status,
                                         valor_total, pacote_contratado_id, sessao_numero, criado_em)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('s1'),
                date_trunc('day', now()) + make_interval(days => p_dias, hours => p_hora),
                p_status, 0, p_contrato, p_numero,
                date_trunc('day', now()) + make_interval(days => LEAST(p_dias, 0) - 1))
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM a;
$$;
CREATE FUNCTION pg_temp.cancelar(p_contrato UUID) RETURNS JSONB LANGUAGE sql AS $$
    SELECT public.admin_cancelar_pacote(p_contrato);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.cancelar(UUID) TO authenticated, anon;

DO $$
DECLARE
    c1 UUID; c2 UUID; adm1 UUID; adm2 UUID; prof UUID; s1 UUID; tpl UUID;
    cli UUID := '00000000-0000-4000-a000-0000000007c1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.clinica_id, pc.profissional_id INTO c2, adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo
       AND pc.profissional_id NOT IN (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR s1 IS NULL OR adm2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.cancela@pacote.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Cancela"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Cancela', 'cliente.cancela@pacote.test', '11955550072', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote para cancelar', 600, 3, true) RETURNING id INTO tpl;

    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof), ('s1', s1),
                            ('cli', cli), ('tpl', tpl);
END $$;

-- Sem pagamento, com uma sessão concluída e duas abertas.
SELECT pg_temp.contrato('k1');
SELECT pg_temp.sessao('k1s1', pg_temp.id('k1'), 1, 'concluido', -10);
SELECT pg_temp.sessao('k1s2', pg_temp.id('k1'), 2, 'confirmado', 5);
SELECT pg_temp.sessao('k1s3', pg_temp.id('k1'), 3, 'pendente', 10);
-- Os que têm pagamento registrado, um por forma. Como o servidor de pagamento grava.
SELECT set_config('app.pagamento_gateway', 'on', true);
SELECT pg_temp.contrato('kpago');
UPDATE public.pacotes_contratados SET pago = true WHERE id = pg_temp.id('kpago');
SELECT pg_temp.contrato('konline');
UPDATE public.pacotes_contratados SET pago_online = true WHERE id = pg_temp.id('konline');
SELECT pg_temp.contrato('ktx');
INSERT INTO public.pagamentos_transacoes (clinica_id, pacote_contratado_id, cliente_id, gateway_payment_id,
                                          metodo, tipo, valor, status)
VALUES (pg_temp.id('c1'), pg_temp.id('ktx'), pg_temp.id('cli'), 'pay_ktx', 'pix', 'total', 600, 'confirmado');
SELECT pg_temp.contrato('ksessao');
SELECT pg_temp.sessao('kss1', pg_temp.id('ksessao'), 1, 'confirmado', 5, 15);
UPDATE public.agendamentos SET pago = true, valor_pago = 200, forma_pagamento = 'dinheiro' WHERE id = pg_temp.id('kss1');
SELECT set_config('app.pagamento_gateway', '', true);
SELECT pg_temp.contrato('koutros');

-- ── Quem não pode ──────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('C1 profissional não cancela',
    (SELECT pg_temp.cancelar(pg_temp.id('koutros')) ->> 'erro') = 'nao_encontrado');
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('C2 cliente não usa a RPC do admin',
    (SELECT pg_temp.cancelar(pg_temp.id('koutros')) ->> 'erro') = 'nao_encontrado');
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('C3 admin de outra clínica não cancela',
    (SELECT pg_temp.cancelar(pg_temp.id('koutros')) ->> 'erro') = 'nao_encontrado');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C3b o contrato segue ativo',
    (SELECT status = 'ativo' FROM public.pacotes_contratados WHERE id = pg_temp.id('koutros')));

-- ── Admin da clínica ───────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('C4 admin cancela o pacote sem pagamento',
    (SELECT (pg_temp.cancelar(pg_temp.id('k1')) ->> 'ok')::boolean));
SELECT pg_temp.ok('C5 com pago: recusa',
    (SELECT pg_temp.cancelar(pg_temp.id('kpago')) ->> 'erro') = 'pagamento_registrado');
SELECT pg_temp.ok('C6 pago online: recusa',
    (SELECT pg_temp.cancelar(pg_temp.id('konline')) ->> 'erro') = 'pagamento_registrado');
SELECT pg_temp.ok('C7 transação confirmada: recusa',
    (SELECT pg_temp.cancelar(pg_temp.id('ktx')) ->> 'erro') = 'pagamento_registrado');
SELECT pg_temp.ok('C8 sessão paga: recusa',
    (SELECT pg_temp.cancelar(pg_temp.id('ksessao')) ->> 'erro') = 'pagamento_registrado');
SELECT pg_temp.ok('C9 já cancelado: recusa',
    (SELECT pg_temp.cancelar(pg_temp.id('k1')) ->> 'erro') = 'status_invalido');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('C10 contrato cancelado',
    (SELECT status = 'cancelado' FROM public.pacotes_contratados WHERE id = pg_temp.id('k1')));
SELECT pg_temp.ok('C11 sessões abertas canceladas; a concluída fica',
    (SELECT bool_and(CASE WHEN id = pg_temp.id('k1s1') THEN status = 'concluido' ELSE status = 'cancelado' END)
       FROM public.agendamentos WHERE pacote_contratado_id = pg_temp.id('k1')));
SELECT pg_temp.ok('C12 os recusados seguem ativos',
    (SELECT bool_and(status = 'ativo') FROM public.pacotes_contratados
      WHERE id IN (pg_temp.id('kpago'), pg_temp.id('konline'), pg_temp.id('ktx'), pg_temp.id('ksessao'))));
SELECT pg_temp.ok('C13 anon não executa a RPC',
    NOT has_function_privilege('anon', 'public.admin_cancelar_pacote(uuid)', 'EXECUTE'));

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
