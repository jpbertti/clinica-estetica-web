-- ============================================================================
-- Segurança C06, C13 e C15: resgate pelo caixa e pagamento online coerente
-- ----------------------------------------------------------------------------
-- C06: qualquer membro da clínica, mesmo sem caixa, resgatava pontos de um
--      cliente e dava desconto no agendamento dele (o RPC roda como dono e
--      a guarda do caixa não vale lá dentro).
-- C13: pagamento online confirmado voltava para "confirmado" um agendamento
--      já cancelado, ausente ou concluído.
-- C15: estorno ou chargeback do Asaas marcava só a transação; o agendamento
--      seguia pago, com a entrada no caixa e os pontos de fidelidade.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c06_c13_c15_pagamentos.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, service_role;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, service_role;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, service_role;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
-- Como as Edge Functions (service role, sem usuário).
CREATE FUNCTION pg_temp.como_servico() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SELECT set_config('role', 'service_role', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Chama uma função por nome e devolve o erro (NULL se passou). Por EXECUTE
-- para o arquivo rodar também antes de as funções existirem.
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.resgatar(p_ag UUID DEFAULT NULL) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    PERFORM public.fidelidade_resgatar(pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('r1'), p_ag);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.saldo() RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(pontos), 0)::INT FROM public.fidelidade_transacoes
     WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli');
$$;
-- Entrada líquida no caixa de um agendamento (recebido menos estornado).
CREATE FUNCTION pg_temp.caixa_liquido(p_ag UUID) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(CASE WHEN tipo_conta = 'receber' THEN valor ELSE -valor END), 0)
      FROM public.contas WHERE metadata ->> 'agendamento_id' = p_ag::text;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID; r1 UUID;
    ag_f UUID; ag_canc UUID; ag_ns UUID; ag_ok UUID; ag_est UUID;
    tx_canc UUID; tx_ns UUID; tx_ok UUID; tx_est UUID;
    cli UUID := '00000000-0000-4000-a000-0000000006a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    -- p1 atende, mas não tem caixa.
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c06@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C06"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente C06', 'cliente.c06@seguranca.test', '11955550061', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, pontos_por_atendimento)
    VALUES (c1, true, 1, 0)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 1, pontos_por_atendimento = 0;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, valor, ativo)
    VALUES (c1, 'Crédito C06', 10, 'credito_reais', 50, true) RETURNING id INTO r1;
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem)
    VALUES (c1, cli, 100, 'ajuste', 'manual');

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-04-01 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag_f;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-04-02 09:00:00-03', 200, 'cancelado') RETURNING id INTO ag_canc;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-04-03 09:00:00-03', 200, 'no_show') RETURNING id INTO ag_ns;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-04-04 09:00:00-03', 200, 'pendente') RETURNING id INTO ag_ok;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-04-05 09:00:00-03', 200, 'pendente') RETURNING id INTO ag_est;

    -- Transações como o process-payment grava quando o cartão é aprovado.
    INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, cliente_id, gateway_payment_id,
                                              metodo, tipo, valor, status)
    VALUES (c1, ag_canc, cli, 'pay_c13_canc', 'cartao_credito', 'total', 200, 'confirmado') RETURNING id INTO tx_canc;
    INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, cliente_id, gateway_payment_id,
                                              metodo, tipo, valor, status)
    VALUES (c1, ag_ns, cli, 'pay_c13_ns', 'cartao_credito', 'total', 200, 'confirmado') RETURNING id INTO tx_ns;
    INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, cliente_id, gateway_payment_id,
                                              metodo, tipo, valor, status)
    VALUES (c1, ag_ok, cli, 'pay_c13_ok', 'cartao_credito', 'total', 200, 'confirmado') RETURNING id INTO tx_ok;
    INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, cliente_id, gateway_payment_id,
                                              metodo, tipo, valor, status)
    VALUES (c1, ag_est, cli, 'pay_c15_est', 'cartao_credito', 'total', 200, 'confirmado') RETURNING id INTO tx_est;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('cli', cli), ('r1', r1),
                            ('ag_f', ag_f), ('ag_canc', ag_canc), ('ag_ns', ag_ns), ('ag_ok', ag_ok), ('ag_est', ag_est),
                            ('tx_canc', tx_canc), ('tx_ns', tx_ns), ('tx_ok', tx_ok), ('tx_est', tx_est);
END $$;

-- ---------------------------------------------------------------------------
-- C06: resgate em nome do cliente só por quem tem caixa
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('F1 profissional sem caixa não resgata pontos do cliente',
                  pg_temp.resgatar(pg_temp.id('ag_f')) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.ok('F2 agendamento sem desconto depois da tentativa',
                  valor_total = 200 AND COALESCE(desconto_valor, 0) = 0,
                  format('total=%s desconto=%s', valor_total, desconto_valor))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_f');
SELECT pg_temp.ok('F3 saldo do cliente intacto', pg_temp.saldo() = 100, format('saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('F4 admin (tem caixa) resgata no agendamento do cliente',
                  pg_temp.resgatar(pg_temp.id('ag_f')) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('F5 desconto do resgate aplicado', valor_total = 150 AND desconto_valor = 50,
                  format('total=%s desconto=%s', valor_total, desconto_valor))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_f');

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('F6 cliente resgata os próprios pontos', pg_temp.resgatar() IS NULL);
RESET ROLE;
SELECT pg_temp.ok('F7 saldo final 80', pg_temp.saldo() = 80, format('saldo=%s', pg_temp.saldo()));

-- ---------------------------------------------------------------------------
-- C13: pagamento confirmado não ressuscita agendamento encerrado
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('P1 cliente não chama a confirmação de pagamento direto',
                  pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_ok'))) IS NOT NULL);
RESET ROLE;

SELECT pg_temp.como_servico();
SELECT pg_temp.ok('P2 confirmação roda como as Edge Functions',
                  pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_canc'))) IS NULL,
                  pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_canc'))));
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_ns')));
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_ok')));
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_ok')));
RESET ROLE;

SELECT pg_temp.ok('P3 cancelado continua cancelado e não pago', status = 'cancelado' AND NOT pago,
                  format('status=%s pago=%s', status, pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_canc');
SELECT pg_temp.ok('P4 cancelado pago fica marcado para devolver', reembolso_pendente,
                  format('reembolso=%s', reembolso_pendente))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_canc');
SELECT pg_temp.ok('P5 falta (no_show) continua no_show', status = 'no_show' AND NOT pago,
                  format('status=%s pago=%s', status, pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_ns');
SELECT pg_temp.ok('P6 nada entra no caixa do cancelado', pg_temp.caixa_liquido(pg_temp.id('ag_canc')) = 0,
                  format('caixa=%s', pg_temp.caixa_liquido(pg_temp.id('ag_canc'))));
SELECT pg_temp.ok('P7 pendente pago vira confirmado e pago', status = 'confirmado' AND pago AND valor_pago = 200,
                  format('status=%s pago=%s valor_pago=%s', status, pago, valor_pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_ok');
SELECT pg_temp.ok('P8 confirmação repetida lança no caixa uma vez só',
                  pg_temp.caixa_liquido(pg_temp.id('ag_ok')) = 200,
                  format('caixa=%s', pg_temp.caixa_liquido(pg_temp.id('ag_ok'))));

-- ---------------------------------------------------------------------------
-- C15: estorno desfaz o pagamento do agendamento
-- ---------------------------------------------------------------------------
SELECT pg_temp.como_servico();
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_confirmar(%L)', pg_temp.id('tx_est')));
RESET ROLE;
-- Simula o caminho de hoje caso a função ainda não exista: só a transação.
DO $$
BEGIN
    IF to_regprocedure('public.fn_pagamento_confirmar(uuid)') IS NULL THEN
        UPDATE public.agendamentos SET pago = true, status = 'confirmado', valor_pago = 200,
               forma_pagamento = 'cartao_credito', pagamento_tipo = 'total', data_pagamento = now()
         WHERE id = pg_temp.id('ag_est');
    END IF;
END $$;

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('E1 cliente não chama o estorno direto',
                  pg_temp.chamar(format('SELECT public.fn_pagamento_estornar(%L)', pg_temp.id('tx_est'))) IS NOT NULL);
RESET ROLE;

SELECT pg_temp.como_servico();
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_estornar(%L)', pg_temp.id('tx_est')));
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_estornar(%L)', pg_temp.id('tx_est')));
RESET ROLE;
DO $$
BEGIN
    IF to_regprocedure('public.fn_pagamento_estornar(uuid)') IS NULL THEN
        UPDATE public.pagamentos_transacoes SET status = 'estornado' WHERE id = pg_temp.id('tx_est');
    END IF;
END $$;

SELECT pg_temp.ok('E2 transação estornada', status = 'estornado', format('status=%s', status))
  FROM public.pagamentos_transacoes WHERE id = pg_temp.id('tx_est');
SELECT pg_temp.ok('E3 agendamento volta a não pago e pendente',
                  NOT pago AND COALESCE(valor_pago, 0) = 0 AND status = 'pendente',
                  format('pago=%s valor_pago=%s status=%s', pago, valor_pago, status))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_est');
SELECT pg_temp.ok('E4 caixa líquido zerado (estorno lançado uma vez)',
                  pg_temp.caixa_liquido(pg_temp.id('ag_est')) = 0,
                  format('caixa=%s', pg_temp.caixa_liquido(pg_temp.id('ag_est'))));

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.chamar(format('SELECT public.cliente_cancelar_agendamento(%L)', pg_temp.id('ag_est')));
RESET ROLE;
SELECT pg_temp.ok('E5 cancelar depois do estorno não pede segunda devolução',
                  status = 'cancelado' AND NOT reembolso_pendente,
                  format('status=%s reembolso=%s', status, reembolso_pendente))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_est');

-- Atendimento concluído e pago dá pontos; o estorno tira esses pontos.
-- O dia do atendimento chegou (T-27: antes dele não dá para concluir).
SET LOCAL session_replication_role = replica;
UPDATE public.agendamentos SET data_hora = now() WHERE id = pg_temp.id('ag_ok');
SET LOCAL session_replication_role = origin;
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag_ok');
SELECT pg_temp.ok('E6 atendimento pago e concluído deu pontos',
                  COALESCE(SUM(pontos), 0) > 0, format('pontos=%s', COALESCE(SUM(pontos), 0)))
  FROM public.fidelidade_transacoes WHERE agendamento_id = pg_temp.id('ag_ok') AND tipo = 'ganho';
SELECT pg_temp.como_servico();
SELECT pg_temp.chamar(format('SELECT public.fn_pagamento_estornar(%L)', pg_temp.id('tx_ok')));
RESET ROLE;
SELECT pg_temp.ok('E7 estorno de atendimento concluído tira os pontos',
                  COALESCE(SUM(pontos), 0) = 0, format('pontos=%s', COALESCE(SUM(pontos), 0)))
  FROM public.fidelidade_transacoes WHERE agendamento_id = pg_temp.id('ag_ok') AND origem = 'agendamento';
SELECT pg_temp.ok('E8 concluído segue concluído, mas não pago', status = 'concluido' AND NOT pago,
                  format('status=%s pago=%s', status, pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_ok');

-- ---------------------------------------------------------------------------
-- Resultado (o erro desfaz tudo)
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
