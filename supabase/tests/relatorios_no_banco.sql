-- ============================================================================
-- Testes: painel e relatórios somados no banco (auditoria, P-01)
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/relatorios_no_banco.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;
SET LOCAL timezone = 'America/Sao_Paulo';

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
-- Depois do RESET ROLE: limpa o JWT.
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda o SQL e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;

DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; serv UUID; cli UUID := gen_random_uuid(); cli2 UUID := gen_random_uuid(); prod UUID; cx UUID;
    -- Um mês sem nada do seed.
    d TIMESTAMPTZ := TIMESTAMPTZ '2031-03-10 14:00-03';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO serv FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda) VALUES (c1, 'Sérum de teste', 25) RETURNING id INTO prod;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR adm2 IS NULL OR serv IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '',
           now(), now(), now(), '{}', '{}'
      FROM (VALUES (cli, 'relatorio.um@exemplo.com'), (cli2, 'relatorio.dois@exemplo.com')) u(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Um', 'relatorio.um@exemplo.com', 'cliente'), (cli2, 'Cliente Dois', 'relatorio.dois@exemplo.com', 'cliente')
    ON CONFLICT (id) DO NOTHING;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);
    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof), ('serv', serv), ('prod', prod);

    -- Só as contas interessam aqui: sem os gatilhos de agenda, venda e aviso.
    ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
    ALTER TABLE public.vendas_produtos DISABLE TRIGGER USER;
    ALTER TABLE public.contas DISABLE TRIGGER USER;
    DELETE FROM public.avaliacoes WHERE clinica_id = c1;
    DELETE FROM public.lembretes_log WHERE clinica_id = c1;
    DELETE FROM public.agendamentos WHERE clinica_id = c1;
    DELETE FROM public.vendas_produtos WHERE clinica_id = c1;
    INSERT INTO public.caixas (clinica_id, usuario_id, status, fechado_em) VALUES (c1, adm1, 'fechado', now()) RETURNING id INTO cx;

    -- 1.500 atendimentos de R$ 100 pagos no caixa, 40% de comissão, às 14h.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, pago, valor_total,
                                     valor_comissao, data_pagamento, forma_pagamento, caixa_id, criado_em)
    SELECT c1, cli, prof, serv, d + (i % 10) * interval '1 day', 'concluido', true, 100, 40, d + (i % 10) * interval '1 day',
           'dinheiro', cx, d - interval '60 days'
      FROM generate_series(1, 1500) i;
    -- Os casos que mudam a conta.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, pago, valor_total,
                                     valor_pago, valor_comissao, desconto_valor, data_pagamento, forma_pagamento, convenio_nome, caixa_id, criado_em)
    VALUES
        -- sinal pelo app e o resto no caixa
        (c1, cli2, adm1, serv, d, 'concluido', true, 200, 60, 100, 20, d, 'pix', NULL, cx, d),
        -- só o sinal, ainda sem quitar
        (c1, cli2, adm1, serv, d, 'confirmado', false, 300, 90, 120, 10, d, 'pix', NULL, NULL, d),
        -- convênio, pago pelo app
        (c1, cli2, adm1, serv, d, 'confirmado', true, 80, 0, 0, 0, d, 'convenio', 'Unimed', NULL, d),
        -- pago e cancelado: entra no faturamento, e a devolução aparece em estornos
        (c1, cli2, adm1, serv, d, 'cancelado', true, 999, 0, 99, 0, d, 'pix', NULL, NULL, d),
        -- não contam no faturamento
        (c1, cli2, adm1, serv, d, 'no_show', false, 999, 0, 0, 0, NULL, NULL, NULL, NULL, d),
        -- 22h30 em São Paulo já é o dia seguinte em UTC
        (c1, cli2, adm1, serv, d + interval '8 hours 30 minutes', 'ausente', false, 1, 0, 0, 0, NULL, NULL, NULL, NULL, d);
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, usuario_id, profissional_id, quantidade, valor_unitario, valor_total,
                                        valor_comissao_bruta, forma_pagamento, criado_em)
    SELECT c1, prod, cx, adm1, prof, 2, 25, 50, 5, 'pix', d FROM generate_series(1, 1200);
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, caixa_id)
    SELECT c1, 'Venda', 50, 'receber', 'pago', 'venda_produto', d::date, d, cx FROM generate_series(1, 1200);
    -- O que os gatilhos lançam para os atendimentos: o sinal fora do caixa e o resto nele.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento,
                               caixa_id, forma_pagamento, metadata)
    SELECT c1, 'Sinal', a.valor_pago, 'receber', 'pago', 'procedimento', d::date, a.data_pagamento, NULL, a.forma_pagamento,
           jsonb_build_object('agendamento_id', a.id, 'fase', 'sinal')
      FROM public.agendamentos a WHERE a.clinica_id = c1 AND a.valor_pago > 0
    UNION ALL
    SELECT c1, 'Atendimento', a.valor_total - COALESCE(a.valor_pago, 0), 'receber', 'pago', 'procedimento', d::date, a.data_pagamento,
           a.caixa_id, a.forma_pagamento, jsonb_build_object('agendamento_id', a.id, 'fase', 'final')
      FROM public.agendamentos a WHERE a.clinica_id = c1 AND a.pago;
    -- O cancelado foi devolvido.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento)
    VALUES (c1, 'Devolução', 999, 'pagar', 'pago', 'estorno', d::date, d);
END $$;

CREATE FUNCTION pg_temp.ini() RETURNS TIMESTAMPTZ LANGUAGE sql AS $$ SELECT TIMESTAMPTZ '2031-03-01 00:00-03' $$;
CREATE FUNCTION pg_temp.fim() RETURNS TIMESTAMPTZ LANGUAGE sql AS $$ SELECT TIMESTAMPTZ '2031-03-31 23:59:59-03' $$;

SELECT pg_temp.como(pg_temp.id('adm1'));

-- ── Painel ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok('P1 soma todos os atendimentos, sem parar em 1.000',
                  (r ->> 'procedimentos')::numeric = 151369 AND (r ->> 'produtos')::numeric = 60000 AND (r ->> 'estornos')::numeric = 999, r::text)
  FROM public.painel_resumo(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('P2 conta atendimentos, status e clientes',
                  r @> '{"atendimentos": 1506, "concluidos": 1501, "confirmados": 2, "cancelados": 1, "faltas": 2, "clientes": 2}', r::text)
  FROM public.painel_resumo(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('P3 período sem movimento dá zero e cinco notas zeradas',
                  r @> '{"procedimentos": 0, "produtos": 0, "atendimentos": 0, "notas": [0,0,0,0,0], "lembretes_enviados": 0}', r::text)
  FROM public.painel_resumo(pg_temp.id('c1'), '2032-01-01', '2032-01-31') r;

-- ── Financeiro ──────────────────────────────────────────────────────────────
SELECT pg_temp.ok('F1 receita é tudo o que entrou, com o sinal e os produtos; a devolução vem à parte',
                  (r ->> 'receita')::numeric = 211369 AND (r ->> 'atendimentos')::int = 1504 AND (r ->> 'estornos')::numeric = 999
                  AND r -> 'por_tipo' = '{"servicos": 151369, "produtos": 60000, "pacotes": 0, "outras": 0}', r::text)
  FROM public.relatorio_financeiro_clinica(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('F2 online é sinal e pago pelo app; o resto é presencial',
                  (r ->> 'online')::numeric = 60 + 90 + 80 + 999 AND (r ->> 'presencial')::numeric = 150000 + 140 + 60000, r::text)
  FROM public.relatorio_financeiro_clinica(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('F3 comissão e desconto só do quitado',
                  (r ->> 'comissao')::numeric = 60100 AND (r ->> 'descontos')::numeric = 20, r::text)
  FROM public.relatorio_financeiro_clinica(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('F4 por forma, convênio e dia',
                  (r -> 'por_forma' ->> 'dinheiro')::numeric = 150000 AND (r -> 'por_forma' ->> 'pix')::numeric = 1289
                  AND (r -> 'por_convenio' ->> 'Unimed')::numeric = 80 AND jsonb_array_length(r -> 'por_dia') = 10
                  AND r -> 'por_dia' -> 0 ->> 'date' = '2031-03-10', r::text)
  FROM public.relatorio_financeiro_clinica(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;

-- ── Operacional e pico ──────────────────────────────────────────────────────
SELECT pg_temp.ok('O1 totais e o dia no fuso de quem olha',
                  r @> '{"total": 1506, "concluidos": 1501, "cancelados": 1, "ausentes": 2}'
                  AND (r -> 'por_dia' -> 0) = '{"date": "2031-03-10", "value": 156}', r::text)
  FROM public.relatorio_operacional(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('O2 pico às 14h, sem o cancelado, e 22h separada',
                  (SELECT (h ->> 'count')::int = 1504 AND (h ->> 'revenue')::numeric = 150200
                     FROM jsonb_array_elements(r -> 'por_hora') h WHERE (h ->> 'hour')::int = 14)
                  AND EXISTS (SELECT 1 FROM jsonb_array_elements(r -> 'por_hora') h WHERE (h ->> 'hour')::int = 22), r::text)
  FROM public.relatorio_operacional(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('O3 em UTC a falta das 22h30 cai no dia seguinte',
                  (r -> 'por_dia' -> 0 ->> 'value')::int = 155, r::text)
  FROM public.relatorio_operacional(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim(), NULL, 'UTC') r;

-- ── Clientes, vendas e comissão ─────────────────────────────────────────────
SELECT pg_temp.ok('C1 total, novos pelo primeiro agendamento e recorrentes',
                  r @> '{"total": 2, "novos": 1, "recorrentes": 1, "novos_por_dia": [{"date": "2031-03-10", "value": 1}]}', r::text)
  FROM public.relatorio_clientes(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('V1 vendas por serviço', (r -> 0 ->> 'qtd')::int = 1502 AND (r -> 0 ->> 'receita')::numeric = 150280, r::text)
  FROM public.relatorio_vendas_servicos(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('V2 vendas por produto somam as unidades',
                  (r -> 0 ->> 'qtd')::int = 2400 AND (r -> 0 ->> 'receita')::numeric = 60000 AND (r -> 0 ->> 'comissao')::numeric = 6000, r::text)
  FROM public.relatorio_vendas_produtos(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('L1 comissão em uma linha por profissional e faixa de %',
                  jsonb_array_length(r) = 3
                  AND EXISTS (SELECT 1 FROM jsonb_array_elements(r) l
                               WHERE l ->> 'profissional_id' = pg_temp.id('prof')::text AND (l ->> 'percentual')::numeric = 40
                                 AND (l ->> 'qtd')::int = 1500 AND (l ->> 'comissao')::numeric = 60000
                                 AND l ->> 'inicio' = '2031-03-10' AND l ->> 'fim' = '2031-03-19'), r::text)
  FROM public.relatorio_linhas_comissao(pg_temp.id('c1'), 'atendimentos', pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('L2 comissão de produtos conta unidades',
                  (r -> 0 ->> 'qtd')::int = 2400 AND (r -> 0 ->> 'percentual')::numeric = 10, r::text)
  FROM public.relatorio_linhas_comissao(pg_temp.id('c1'), 'produtos', pg_temp.ini(), pg_temp.fim()) r;

-- ── Quem vê ─────────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('S1 profissional vê o próprio: a receita é a comissão',
                  (r ->> 'receita')::numeric = 60000 AND (r ->> 'bruto')::numeric = 150000 AND (r ->> 'atendimentos')::int = 1500, r::text)
  FROM public.relatorio_financeiro_profissional(pg_temp.id('c1'), pg_temp.id('prof'), pg_temp.ini(), pg_temp.fim()) r;
SELECT pg_temp.ok('S2 no pico dele a receita é a comissão',
                  (SELECT sum((h ->> 'revenue')::numeric) = 60000 FROM jsonb_array_elements(r -> 'por_hora') h), r::text)
  FROM public.relatorio_operacional(pg_temp.id('c1'), pg_temp.ini(), pg_temp.fim(), pg_temp.id('prof')) r;
CREATE FUNCTION pg_temp.barrado(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT pg_temp.ok(p_quem || ' não vê ' || split_part(q, '(', 1), r LIKE 'Você não tem permissão%', r)
      FROM (SELECT q, pg_temp.erro(format('SELECT public.' || q, pg_temp.id('c1'), pg_temp.id('adm1'))) r
              FROM unnest(ARRAY[
                  'painel_resumo(%1$L, now(), now())',
                  'relatorio_financeiro_clinica(%1$L, now(), now())',
                  'relatorio_financeiro_profissional(%1$L, %2$L, now(), now())',
                  'relatorio_operacional(%1$L, now(), now())',
                  'relatorio_operacional(%1$L, now(), now(), %2$L)',
                  'relatorio_clientes(%1$L, now(), now())',
                  'relatorio_vendas_servicos(%1$L, now(), now())',
                  'relatorio_vendas_produtos(%1$L, now(), now())',
                  $q$relatorio_linhas_comissao(%1$L, 'produtos', now(), now())$q$]) q) x;
$$;
SELECT pg_temp.barrado('S3 profissional');
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.barrado('S4 admin de outra clínica');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Resultado (o erro desfaz tudo) ──────────────────────────────────────────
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
