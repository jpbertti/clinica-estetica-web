-- ============================================================================
-- Auditoria de dezembro, P-03 e P-04: contratação só vale com o pagamento
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/contratacao_so_com_pagamento.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok) VALUES (p_teste, COALESCE(p_ok, false));
$$;
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;
CREATE FUNCTION pg_temp.ass() RETURNS public.assinaturas_clinicas LANGUAGE sql STABLE AS $$
    SELECT * FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('c1');
$$;
-- O mesmo upsert que as Edge Functions fazem pela API.
CREATE FUNCTION pg_temp.fatura(p_id TEXT, p_status TEXT, p_pago TIMESTAMPTZ, p_conta BOOLEAN) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO public.assinaturas_faturas (clinica_id, gateway_payment_id, valor, status, pago_em, conta_periodo)
    VALUES (pg_temp.id('c1'), p_id, 100, p_status, p_pago, p_conta)
    ON CONFLICT (gateway_payment_id) DO UPDATE SET status = EXCLUDED.status;
$$;

DO $$
DECLARE c1 UUID; a1 UUID; pb UUID; pp UUID; cup UUID; tr UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).'; END IF;
    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Básico', 100) RETURNING id INTO pb;
    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Pro', 200) RETURNING id INTO pp;
    INSERT INTO public.cupons (codigo, tipo, valor) VALUES ('TESTE-' || substr(gen_random_uuid()::text, 1, 8), 'percentual', 10) RETURNING id INTO cup;
    DELETE FROM public.assinaturas_trocas WHERE clinica_id = c1;
    DELETE FROM public.assinaturas_faturas WHERE clinica_id = c1;
    INSERT INTO public.assinaturas_clinicas (clinica_id, plano_id, status, ciclo) VALUES (c1, pb, 'ativa', 'mensal')
    ON CONFLICT (clinica_id) DO NOTHING;
    UPDATE public.assinaturas_clinicas
       SET plano_id = pb, status = 'inadimplente', ciclo = 'mensal', proximo_vencimento = now() - interval '3 days',
           bloqueio_em = now() + interval '4 days', gateway_subscription_id = 'sub_velha', card_last4 = '1111',
           cupom_id = NULL, cupom_codigo = NULL, cupom_tipo = NULL, cupom_valor = NULL
     WHERE clinica_id = c1;
    UPDATE public.clinicas SET ativo = false WHERE id = c1;
    INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id_de, ciclo_de, plano_id, ciclo, valor_ciclo,
                                           gateway_subscription_id, gateway_payment_id, gateway_customer_id, forma_pagamento, cupom)
    VALUES (c1, 'contratacao', pb, 'mensal', pp, 'anual', 2400, 'sub_nova', 'pay_nova', 'cus_1', 'pix',
            jsonb_build_object('id', cup, 'codigo', 'TESTE', 'tipo', 'percentual', 'valor', 10, 'restantes', 2))
    RETURNING id INTO tr;
    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('pb', pb), ('pp', pp), ('tr', tr), ('cup', cup);
END $$;

SELECT pg_temp.ok('A1 aguardando pagamento, a assinatura continua a mesma',
    (SELECT a.plano_id = pg_temp.id('pb') AND a.status = 'inadimplente' AND a.gateway_subscription_id = 'sub_velha' FROM pg_temp.ass() a));
SELECT pg_temp.ok('A2 contratação sem o vínculo do Asaas é recusada',
    pg_temp.chamar(format('UPDATE public.assinaturas_trocas SET gateway_subscription_id = NULL WHERE id = %L', pg_temp.id('tr'))) = '23514');
SELECT pg_temp.ok('A3 o caminho das trocas não aplica contratação',
    public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_nova', current_date + 400) IS NULL);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A4 o app não aplica a contratação por conta própria',
    pg_temp.chamar(format('SELECT public.fn_contratacao_no_pagamento(%L, current_date, 0)', pg_temp.id('tr'))) = '42501');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

CREATE TEMP TABLE _r AS SELECT public.fn_contratacao_no_pagamento(pg_temp.id('tr'), DATE '2027-01-31', 2160) AS r;
SELECT pg_temp.ok('B1 paga: devolve a recorrência anterior para ser encerrada',
    (SELECT r ->> 'gateway_anterior' = 'sub_velha' AND r ->> 'status_anterior' = 'inadimplente' AND r ->> 'proximo_vencimento' = '2028-01-31' FROM _r));
SELECT pg_temp.ok('B2 plano, ciclo, forma, vencimento e vínculo novos de uma vez',
    (SELECT a.plano_id = pg_temp.id('pp') AND a.ciclo = 'anual' AND a.status = 'ativa' AND a.forma_pagamento = 'pix'
        AND a.gateway_subscription_id = 'sub_nova' AND a.bloqueio_em IS NULL AND a.card_last4 IS NULL
        AND a.proximo_vencimento = TIMESTAMPTZ '2028-01-31 00:00+00' FROM pg_temp.ass() a));
SELECT pg_temp.ok('B3 cupom da contratação copiado com as cobranças restantes',
    (SELECT a.cupom_id = pg_temp.id('cup') AND a.cupom_cobrancas_restantes = 2 FROM pg_temp.ass() a));
SELECT pg_temp.ok('B4 a clínica volta a ter acesso', (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('c1')));
SELECT pg_temp.ok('B5 aviso repetido não aplica de novo', public.fn_contratacao_no_pagamento(pg_temp.id('tr'), DATE '2027-01-31', 1) IS NULL);

SELECT pg_temp.fatura('pay_nova', 'pago', now() - interval '1 day', true);
SELECT pg_temp.fatura('pay_velho', 'pago', now(), false);
SELECT pg_temp.ok('C1 a fatura é gravada pelo mesmo upsert das Edge Functions',
    (SELECT count(*) FROM public.assinaturas_faturas WHERE clinica_id = pg_temp.id('c1')) = 2);
SELECT pg_temp.fatura('pay_velho', 'estornado', now(), false);
SELECT pg_temp.ok('C2 estorno de cobrança antiga não corta o acesso',
    (SELECT a.status = 'ativa' FROM pg_temp.ass() a) AND (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('c1')));
SELECT pg_temp.fatura('pay_velho2', 'pago', now(), false);
SELECT pg_temp.fatura('pay_nova', 'estornado', now(), true);
SELECT pg_temp.ok('C3 estorno do período atual corta, mesmo com cobrança antiga paga depois',
    (SELECT a.status = 'inadimplente' FROM pg_temp.ass() a) AND NOT (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('c1')));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
