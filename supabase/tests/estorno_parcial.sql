-- ============================================================================
-- Auditoria de dezembro, P-12: estorno parcial e contestação
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/estorno_parcial.sql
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
               VALUES (pg_temp.id('c1'), pg_temp.id(p_ag), pg_temp.id(p_pc), pg_temp.id('cli'), 'pay_p12_' || p,
                       p_metodo, p_tipo, p_valor, p_status) RETURNING id)
    INSERT INTO _ctx SELECT p, id FROM x;
$$;

DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; pk UUID; pc UUID;
    cli UUID := '00000000-0000-4000-a000-0000000012d1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT x.profissional_id INTO p1 FROM public.profissional_clinicas x
     WHERE x.clinica_id = c1 AND x.papel = 'profissional' AND x.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.p12@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente P12"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente P12', 'cliente.p12@seguranca.test', '11955550121', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('s1', s1), ('cli', cli);
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo) VALUES (c1, 'Pacote P12', 500, 5, true) RETURNING id INTO pk;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago, sessoes_totais, status)
    VALUES (c1, cli, pk, 500, 5, 'ativo') RETURNING id INTO pc;
    INSERT INTO _ctx VALUES ('pc', pc);
END $$;

-- A. Atendimento de 200: volta 50, o aviso repete, depois volta mais 30 e por fim tudo.
SELECT pg_temp.novo_ag('a', 1);
SELECT pg_temp.nova_tx('ta', 'a', NULL, 'pix', 'total', 200, 'pendente');
SELECT public.fn_pagamento_confirmar(pg_temp.id('ta'));
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('ta'), 50);
SELECT pg_temp.ok('A1 a parte devolvida sai do caixa e do valor pago', pg_temp.caixa('a') = 150 AND (pg_temp.ag('a')).valor_pago = 150, pg_temp.caixa('a')::text);
SELECT pg_temp.ok('A2 o atendimento continua pago e confirmado', (pg_temp.ag('a')).pago AND (pg_temp.ag('a')).status = 'confirmado');
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('ta'), 50);
SELECT pg_temp.ok('A3 aviso repetido não lança de novo', pg_temp.caixa('a') = 150);
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('ta'), 80);
SELECT pg_temp.ok('A4 segunda parte: só a diferença', pg_temp.caixa('a') = 120, pg_temp.caixa('a')::text);
SELECT pg_temp.ok('A5 a clínica soube das duas', (SELECT count(DISTINCT metadata ->> 'chave') FROM public.notificacoes
    WHERE tipo = 'pagamento_atencao' AND metadata ->> 'transacaoId' = pg_temp.id('ta')::text) = 2);
SELECT public.fn_pagamento_estornar(pg_temp.id('ta'));
SELECT pg_temp.ok('A6 depois o resto: o caixa zera, sem ficar negativo', pg_temp.caixa('a') = 0 AND NOT (pg_temp.ag('a')).pago, pg_temp.caixa('a')::text);

-- B. Pagamento em dobro: a parte devolvida abate o que estava por devolver.
SELECT pg_temp.novo_ag('b', 2);
SELECT pg_temp.nova_tx('b1', 'b', NULL, 'pix', 'total', 200, 'falhou');
SELECT pg_temp.nova_tx('b2', 'b', NULL, 'cartao_credito', 'total', 200, 'pendente');
SELECT public.fn_pagamento_confirmar(pg_temp.id('b2'));
SELECT public.fn_pagamento_confirmar(pg_temp.id('b1'));
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('b1'), 120);
SELECT pg_temp.ok('B1 o pagamento que valeu não muda', pg_temp.caixa('b') = 200 AND (pg_temp.ag('b')).pago, pg_temp.caixa('b')::text);
SELECT pg_temp.ok('B2 ainda faltam 80', ((pg_temp.tx('b1')).aplicacao ->> 'devolver')::numeric = 80 AND (pg_temp.ag('b')).reembolso_pendente);

-- C. Pacote.
SELECT pg_temp.nova_tx('tc', NULL, 'pc', 'pix', 'total', 500, 'pendente');
SELECT public.fn_pagamento_confirmar(pg_temp.id('tc'));
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('tc'), 100);
SELECT pg_temp.ok('C1 pacote: 100 saem do caixa e ele segue pago', pg_temp.caixa('pc') = 400
    AND (SELECT pago FROM public.pacotes_contratados WHERE id = pg_temp.id('pc')), pg_temp.caixa('pc')::text);

-- D. Cancelado com devolução parcial.
SELECT pg_temp.novo_ag('d', 3);
SELECT pg_temp.nova_tx('td', 'd', NULL, 'pix', 'total', 200, 'pendente');
SELECT public.fn_pagamento_confirmar(pg_temp.id('td'));
UPDATE public.agendamentos SET status = 'cancelado', reembolso_pendente = true WHERE id = pg_temp.id('d');
SELECT public.fn_pagamento_estornar_parte(pg_temp.id('td'), 150);
SELECT pg_temp.ok('D1 devolveu a parte: sai da lista de reembolsos', NOT (pg_temp.ag('d')).reembolso_pendente);

-- E. Pendente não estorna; avisos não se repetem; ninguém chama pela API.
SELECT pg_temp.novo_ag('e', 4);
SELECT pg_temp.nova_tx('te', 'e', NULL, 'pix', 'total', 200, 'pendente');
SELECT pg_temp.ok('E1 transação que não entrou não estorna', NOT public.fn_pagamento_estornar_parte(pg_temp.id('te'), 50));
SELECT public.fn_pagamento_avisar_clinica(pg_temp.id('te'), 'contestacao');
SELECT public.fn_pagamento_avisar_clinica(pg_temp.id('te'), 'contestacao');
SELECT pg_temp.ok('E2 contestação avisa cada admin uma vez', (SELECT count(*) = count(DISTINCT user_id) AND count(*) > 0 FROM public.notificacoes
    WHERE metadata ->> 'transacaoId' = pg_temp.id('te')::text));
SELECT pg_temp.ok('E3 só o servidor chama', NOT has_function_privilege('authenticated', 'public.fn_pagamento_estornar_parte(uuid, numeric)', 'execute')
    AND NOT has_function_privilege('authenticated', 'public.fn_pagamento_avisar_clinica(uuid, text, numeric)', 'execute'));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
