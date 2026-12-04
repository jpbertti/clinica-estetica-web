-- ============================================================================
-- Fase 1, item 1.5 (Avaliação geral, H3): troca de plano com proração
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/dinheiro_fase1_troca_plano.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- As trocas são gravadas como postgres: é o mesmo caminho do service_role nas
-- Edge Functions subscription-manage e asaas-platform-webhook.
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
-- Executa e devolve o código do erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;
CREATE FUNCTION pg_temp.plano_atual() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT plano_id FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('c1');
$$;

DO $$
DECLARE c1 UUID; c2 UUID; a1 UUID; ar UUID; pb UUID; pp UUID; cup UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO ar FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR ar IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).';
    END IF;

    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Básico', 100) RETURNING id INTO pb;
    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Pro', 200) RETURNING id INTO pp;
    -- Cupom que só vale no plano básico (some ao trocar para o Pro).
    INSERT INTO public.cupons (codigo, tipo, valor, planos_ids)
    VALUES ('TESTE-TROCA-' || substr(gen_random_uuid()::text, 1, 8), 'percentual', 10, ARRAY[pb])
    RETURNING id INTO cup;

    INSERT INTO public.assinaturas_clinicas (clinica_id, plano_id, status, ciclo, proximo_vencimento,
                                             cupom_id, cupom_codigo, cupom_tipo, cupom_valor)
    VALUES (c1, pb, 'ativa', 'mensal', now() + interval '15 days', cup, 'TESTE', 'percentual', 10)
    ON CONFLICT (clinica_id) DO UPDATE
       SET plano_id = EXCLUDED.plano_id, status = 'ativa', ciclo = 'mensal',
           proximo_vencimento = EXCLUDED.proximo_vencimento,
           cupom_id = cup, cupom_codigo = 'TESTE', cupom_tipo = 'percentual', cupom_valor = 10;
    DELETE FROM public.assinaturas_trocas WHERE clinica_id IN (c1, c2);

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('ar', ar), ('pb', pb), ('pp', pp);
END $$;

-- ---------------------------------------------------------------------------
-- A. Upgrade: o plano só muda quando a diferença é paga
-- ---------------------------------------------------------------------------
WITH x AS (
    INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id_de, ciclo_de, plano_id, ciclo,
                                           valor_ciclo, diferenca, gateway_payment_id)
    VALUES (pg_temp.id('c1'), 'upgrade', pg_temp.id('pb'), 'mensal', pg_temp.id('pp'), 'mensal',
            200, 50, 'pay_teste_upgrade')
    RETURNING id
)
INSERT INTO _ctx SELECT 'up', id FROM x;

SELECT pg_temp.ok('A1 com a diferença pendente, o plano continua o mesmo',
                  pg_temp.plano_atual() = pg_temp.id('pb'));
SELECT pg_temp.ok('A2 só uma troca aguardando por clínica (violação de único)',
                  pg_temp.chamar(format(
                    'INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id, ciclo, valor_ciclo, vale_em) VALUES (%L, %L, %L, %L, 100, now())',
                    pg_temp.id('c1'), 'agendada', pg_temp.id('pb'), 'anual')) = '23505');
SELECT pg_temp.ok('A3 pagamento de outra cobrança não aplica o upgrade',
                  public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_outro', NULL) IS NULL
                  AND pg_temp.plano_atual() = pg_temp.id('pb'));
SELECT pg_temp.ok('A4 a diferença paga aplica o upgrade',
                  (public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_teste_upgrade', NULL) ->> 'tipo') = 'upgrade');
SELECT pg_temp.ok('A5 a clínica está no plano novo e a troca ficou aplicada',
                  pg_temp.plano_atual() = pg_temp.id('pp')
                  AND (SELECT status FROM public.assinaturas_trocas WHERE id = pg_temp.id('up')) = 'aplicada');
SELECT pg_temp.ok('A6 o cupom restrito ao plano antigo deixou de valer',
                  (SELECT cupom_id IS NULL AND cupom_codigo IS NULL FROM public.assinaturas_clinicas
                    WHERE clinica_id = pg_temp.id('c1')));
SELECT pg_temp.ok('A7 aviso repetido do mesmo pagamento não aplica de novo',
                  public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_teste_upgrade', NULL) IS NULL);

-- ---------------------------------------------------------------------------
-- B. Agendada: vale a partir do período seguinte
-- ---------------------------------------------------------------------------
WITH x AS (
    INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id_de, ciclo_de, plano_id, ciclo,
                                           valor_ciclo, vale_em)
    VALUES (pg_temp.id('c1'), 'agendada', pg_temp.id('pp'), 'mensal', pg_temp.id('pb'), 'anual',
            1200, now() + interval '15 days')
    RETURNING id
)
INSERT INTO _ctx SELECT 'ag', id FROM x;

SELECT pg_temp.ok('B1 pagamento do período atual não aplica a troca agendada',
                  public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_periodo_atual', current_date) IS NULL
                  AND pg_temp.plano_atual() = pg_temp.id('pp'));
SELECT pg_temp.ok('B2 pagamento do período em que ela vale aplica a troca',
                  (public.fn_troca_plano_no_pagamento(pg_temp.id('c1'), 'pay_proximo',
                     (now() + interval '15 days')::date) ->> 'tipo') = 'agendada');
SELECT pg_temp.ok('B3 plano e ciclo novos na assinatura',
                  (SELECT plano_id = pg_temp.id('pb') AND ciclo = 'anual' FROM public.assinaturas_clinicas
                    WHERE clinica_id = pg_temp.id('c1')));

-- Uma troca para a outra clínica, para conferir quem vê o quê.
INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id, ciclo, valor_ciclo, vale_em)
VALUES (pg_temp.id('c2'), 'agendada', pg_temp.id('pb'), 'mensal', 100, now() + interval '5 days');

-- ---------------------------------------------------------------------------
-- C. Acesso pelo app
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C1 admin vê as trocas da própria clínica',
                  (SELECT count(*) FROM public.assinaturas_trocas WHERE clinica_id = pg_temp.id('c1')) = 2);
SELECT pg_temp.ok('C2 admin não vê as trocas de outra clínica',
                  (SELECT count(*) FROM public.assinaturas_trocas WHERE clinica_id = pg_temp.id('c2')) = 0);
SELECT pg_temp.ok('C3 app não grava troca (só a Edge Function)',
                  pg_temp.chamar(format(
                    'INSERT INTO public.assinaturas_trocas (clinica_id, tipo, plano_id, ciclo, valor_ciclo, vale_em) VALUES (%L, %L, %L, %L, 1, now())',
                    pg_temp.id('c1'), 'agendada', pg_temp.id('pp'), 'mensal')) = '42501');
SELECT pg_temp.ok('C4 app não aplica troca por conta própria',
                  pg_temp.chamar(format(
                    'SELECT public.fn_troca_plano_no_pagamento(%L, %L, NULL)',
                    pg_temp.id('c1'), 'pay_teste_upgrade')) = '42501');
SELECT pg_temp.ok('C5 app não efetiva plano por conta própria',
                  pg_temp.chamar(format(
                    'SELECT public.fn_troca_plano_efetivar(%L, %L, %L)',
                    pg_temp.id('c1'), pg_temp.id('pp'), 'mensal')) = '42501');
RESET ROLE;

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
