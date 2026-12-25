-- ============================================================================
-- Auditoria de dezembro, P-05: pagamento em dobro da cliente
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/pagamento_em_dobro.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.ag(p TEXT) RETURNS public.agendamentos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.agendamentos WHERE id = pg_temp.id(p);
$$;
CREATE FUNCTION pg_temp.tx(p TEXT) RETURNS public.pagamentos_transacoes LANGUAGE sql STABLE AS $$
    SELECT * FROM public.pagamentos_transacoes WHERE id = pg_temp.id(p);
$$;
-- Entrada líquida no caixa (recebido menos estornado).
CREATE FUNCTION pg_temp.caixa(p TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(CASE WHEN tipo_conta = 'receber' THEN valor ELSE -valor END), 0)
      FROM public.contas
     WHERE metadata ->> 'agendamento_id' = pg_temp.id(p)::text OR metadata ->> 'pacote_contratado_id' = pg_temp.id(p)::text;
$$;
CREATE FUNCTION pg_temp.avisos(p TEXT) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    SELECT count(DISTINCT metadata ->> 'transacaoId') FROM public.notificacoes
     WHERE tipo = 'reembolso_pendente' AND metadata ->> 'transacaoId' = pg_temp.id(p)::text;
$$;
CREATE FUNCTION pg_temp.novo_ag(p TEXT, p_dia INT) RETURNS VOID LANGUAGE sql AS $$
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
               VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
                       timestamptz '2033-05-01 09:00:00-03' + make_interval(days => p_dia), 200, 'pendente') RETURNING id)
    INSERT INTO _ctx SELECT p, id FROM x;
$$;
CREATE FUNCTION pg_temp.nova_tx(p TEXT, p_ag TEXT, p_pc TEXT, p_metodo TEXT, p_tipo TEXT, p_valor NUMERIC, p_status TEXT)
RETURNS VOID LANGUAGE sql AS $$
    WITH x AS (INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, pacote_contratado_id, cliente_id,
                                                         gateway_payment_id, metodo, tipo, valor, status)
               VALUES (pg_temp.id('c1'), pg_temp.id(p_ag), pg_temp.id(p_pc), pg_temp.id('cli'), 'pay_p05_' || p,
                       p_metodo, p_tipo, p_valor, p_status) RETURNING id)
    INSERT INTO _ctx SELECT p, id FROM x;
$$;

DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; pk UUID; pc UUID;
    cli UUID := '00000000-0000-4000-a000-0000000005d1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT x.profissional_id INTO p1 FROM public.profissional_clinicas x
     WHERE x.clinica_id = c1 AND x.papel = 'profissional' AND x.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.p05@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente P05"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente P05', 'cliente.p05@seguranca.test', '11955550051', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('s1', s1), ('cli', cli);
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo) VALUES (c1, 'Pacote P05', 500, 5, true) RETURNING id INTO pk;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago, sessoes_totais, status)
    VALUES (c1, cli, pk, 500, 5, 'ativo') RETURNING id INTO pc;
    INSERT INTO _ctx VALUES ('pc', pc);
END $$;

-- A. Pix trocado por cartão e os dois pagos; devolve o segundo.
SELECT pg_temp.novo_ag('a', 1);
SELECT pg_temp.nova_tx('a_pix', 'a', NULL, 'pix', 'total', 200, 'falhou');
SELECT pg_temp.nova_tx('a_cartao', 'a', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT pg_temp.ok('A1 o primeiro pagamento vale', public.fn_pagamento_confirmar(pg_temp.id('a_cartao')));
SELECT pg_temp.ok('A2 sem nada a devolver', NOT (pg_temp.ag('a')).reembolso_pendente AND pg_temp.avisos('a_cartao') = 0);
SELECT pg_temp.ok('A3 o segundo não é aplicado', NOT public.fn_pagamento_confirmar(pg_temp.id('a_pix')));
SELECT pg_temp.ok('A4 marca o valor a devolver e avisa os admins',
    (pg_temp.ag('a')).reembolso_pendente AND (pg_temp.tx('a_pix')).aplicacao = '{"ok": false, "devolver": 200}'::jsonb
    AND pg_temp.avisos('a_pix') = 1);
SELECT pg_temp.ok('A5 o caixa tem um pagamento só', pg_temp.caixa('a') = 200, pg_temp.caixa('a')::text);
SELECT pg_temp.ok('A6 aviso repetido do primeiro continua valendo', public.fn_pagamento_confirmar(pg_temp.id('a_cartao')));
SELECT pg_temp.ok('A7 aviso repetido do segundo não avisa de novo',
    NOT public.fn_pagamento_confirmar(pg_temp.id('a_pix'))
    AND (SELECT count(*) = count(DISTINCT user_id) FROM public.notificacoes WHERE metadata ->> 'transacaoId' = pg_temp.id('a_pix')::text));
SELECT public.fn_pagamento_estornar(pg_temp.id('a_pix'));
SELECT pg_temp.ok('A8 devolvido o segundo, o atendimento continua pago e confirmado',
    (SELECT x.pago AND x.status = 'confirmado' AND x.valor_pago = 200 AND NOT x.reembolso_pendente FROM pg_temp.ag('a') x)
    AND pg_temp.caixa('a') = 200);

-- B. Os dois pagos; a clínica devolve justamente o que valia.
SELECT pg_temp.novo_ag('b', 2);
SELECT pg_temp.nova_tx('b1', 'b', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT pg_temp.nova_tx('b2', 'b', NULL, 'pix', 'total', 200, 'falhou');
SELECT public.fn_pagamento_confirmar(pg_temp.id('b1'));
SELECT public.fn_pagamento_confirmar(pg_temp.id('b2'));
SELECT public.fn_pagamento_estornar(pg_temp.id('b1'));
SELECT pg_temp.ok('B1 o outro passa a ser o pagamento',
    (SELECT x.pago AND x.valor_pago = 200 AND NOT x.reembolso_pendente FROM pg_temp.ag('b') x)
    AND (pg_temp.tx('b2')).aplicacao = '{"ok": true, "devolver": 0}'::jsonb AND (pg_temp.tx('b2')).mensagem IS NULL
    AND pg_temp.caixa('b') = 200);
SELECT public.fn_pagamento_estornar(pg_temp.id('b2'));
SELECT pg_temp.ok('B2 devolvidos os dois, o atendimento volta a não pago',
    (SELECT NOT x.pago AND x.status = 'pendente' AND x.valor_pago = 0 AND NOT x.reembolso_pendente FROM pg_temp.ag('b') x)
    AND pg_temp.caixa('b') = 0, pg_temp.caixa('b')::text);

-- C. Sinal pago e depois o valor cheio.
SELECT pg_temp.novo_ag('c', 3);
SELECT pg_temp.nova_tx('c1s', 'c', NULL, 'pix', 'sinal', 100, 'pendente');
SELECT pg_temp.nova_tx('c2t', 'c', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT pg_temp.ok('C1 o sinal vale', public.fn_pagamento_confirmar(pg_temp.id('c1s')));
SELECT pg_temp.ok('C2 o valor cheio também vale', public.fn_pagamento_confirmar(pg_temp.id('c2t')));
SELECT pg_temp.ok('C2b o que passou do total é para devolver',
    (SELECT x.pago AND x.valor_pago = 200 AND x.reembolso_pendente FROM pg_temp.ag('c') x)
    AND ((pg_temp.tx('c2t')).aplicacao ->> 'devolver')::numeric = 100);
SELECT public.fn_pagamento_estornar(pg_temp.id('c1s'));
SELECT pg_temp.ok('C3 devolvido o sinal: pago por inteiro, nada a devolver, caixa certo',
    (SELECT x.pago AND x.valor_pago = 200 AND NOT x.reembolso_pendente FROM pg_temp.ag('c') x) AND pg_temp.caixa('c') = 200,
    pg_temp.caixa('c')::text);
SELECT pg_temp.novo_ag('d', 4);
SELECT pg_temp.nova_tx('d1s', 'd', NULL, 'pix', 'sinal', 100, 'pendente');
SELECT pg_temp.nova_tx('d2t', 'd', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT public.fn_pagamento_confirmar(pg_temp.id('d1s'));
SELECT public.fn_pagamento_confirmar(pg_temp.id('d2t'));
SELECT public.fn_pagamento_estornar(pg_temp.id('d2t'));
SELECT pg_temp.ok('C4 devolvido o valor cheio: o sinal continua valendo',
    (SELECT NOT x.pago AND x.valor_pago = 100 AND NOT x.reembolso_pendente FROM pg_temp.ag('d') x) AND pg_temp.caixa('d') = 100,
    pg_temp.caixa('d')::text);

-- E. Cancelado com dois pagamentos: só deixa de dever depois das duas devoluções.
SELECT pg_temp.novo_ag('e', 5);
SELECT pg_temp.nova_tx('e1', 'e', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT pg_temp.nova_tx('e2', 'e', NULL, 'pix', 'total', 200, 'falhou');
SELECT public.fn_pagamento_confirmar(pg_temp.id('e1'));
SELECT public.fn_pagamento_confirmar(pg_temp.id('e2'));
UPDATE public.agendamentos SET status = 'cancelado', reembolso_pendente = true WHERE id = pg_temp.id('e');
SELECT public.fn_pagamento_estornar(pg_temp.id('e2'));
SELECT pg_temp.ok('E1 falta devolver o que valia', (pg_temp.ag('e')).reembolso_pendente);
SELECT public.fn_pagamento_estornar(pg_temp.id('e1'));
SELECT pg_temp.ok('E2 devolvidos os dois, nada pendente', NOT (pg_temp.ag('e')).reembolso_pendente AND pg_temp.caixa('e') = 0);

-- P. Pacote pago em dobro.
SELECT pg_temp.nova_tx('p1t', NULL, 'pc', 'cartao_credito', 'total', 500, 'pendente');
SELECT pg_temp.nova_tx('p2t', NULL, 'pc', 'pix', 'total', 500, 'falhou');
SELECT pg_temp.ok('P1 o primeiro vale', public.fn_pagamento_confirmar(pg_temp.id('p1t')));
SELECT pg_temp.ok('P1b o segundo não é aplicado', NOT public.fn_pagamento_confirmar(pg_temp.id('p2t')));
SELECT pg_temp.ok('P1c e fica para devolver, com aviso', pg_temp.avisos('p2t') = 1);
SELECT public.fn_pagamento_estornar(pg_temp.id('p2t'));
SELECT pg_temp.ok('P2 devolvido o segundo, o pacote continua pago',
    (SELECT pago AND pago_online FROM public.pacotes_contratados WHERE id = pg_temp.id('pc')) AND pg_temp.caixa('pc') = 500,
    pg_temp.caixa('pc')::text);
SELECT public.fn_pagamento_estornar(pg_temp.id('p1t'));
SELECT pg_temp.ok('P3 devolvido o que valia, o pacote volta a não pago',
    (SELECT NOT pago FROM public.pacotes_contratados WHERE id = pg_temp.id('pc')) AND pg_temp.caixa('pc') = 0);

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
