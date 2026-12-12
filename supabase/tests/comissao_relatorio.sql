-- ============================================================================
-- Fase 2, item 2.6 (Banca 28/11, S12): comissão numa RPC única
-- ----------------------------------------------------------------------------
-- relatorio_comissao_profissional devolve o relatório pronto, com a previsão
-- ("a receber") pela mesma conta dos triggers, inclusive na sessão de pacote.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/comissao_relatorio.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- O seed já tem agendamentos da profissional: o teste compara o relatório
-- antes e depois de criar os próprios dados (diferenças).
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;

CREATE TEMP TABLE _rel (k TEXT PRIMARY KEY, j JSONB);
GRANT SELECT, INSERT ON _rel TO authenticated;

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
-- Relatório de p_prof no período de ontem até daqui a um dia. Devolve o JSON,
-- ou {"erro": SQLSTATE}.
CREATE FUNCTION pg_temp.rel(p_prof TEXT) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE j JSONB;
BEGIN
    EXECUTE format('SELECT public.relatorio_comissao_profissional(%L, %L, %L, %L)',
                   pg_temp.id('c1'), pg_temp.id(p_prof), now() - interval '1 day', now() + interval '1 day')
       INTO j;
    RETURN j;
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('erro', SQLSTATE);
END;
$$;
-- Diferença de um campo numérico entre o depois e o antes.
CREATE FUNCTION pg_temp.dif(p_campo TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT (SELECT (j ->> p_campo)::numeric FROM _rel WHERE k = 'depois')
         - (SELECT (j ->> p_campo)::numeric FROM _rel WHERE k = 'antes');
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID; t1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000026a1';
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

    -- p1 atende com 10% de comissão e não tem caixa.
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 10 WHERE profissional_id = p1 AND clinica_id = c1;
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;
    UPDATE public.servicos SET preco = 200, preco_promocional = NULL WHERE id = s1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.comissao@fase2.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Comissão"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Comissão', 'cliente.comissao@fase2.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    -- Pacote de R$ 1.000 em 10 sessões, ainda não pago.
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote Comissão', 1000, 10, true) RETURNING id INTO t1;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('s1', s1), ('t1', t1), ('cli', cli);
END $$;

-- Relatório antes dos dados novos (visto pela admin).
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _rel SELECT 'antes', pg_temp.rel('p1');
RESET ROLE;
SELECT pg_temp.ok('R0 a admin (tem caixa) vê o relatório da profissional',
                  NOT ((SELECT j FROM _rel WHERE k = 'antes') ? 'erro'),
                  (SELECT j::text FROM _rel WHERE k = 'antes'));

DO $$
DECLARE k UUID;
BEGIN
    -- Pago hoje: R$ 200 a 10% = R$ 20 (gravado pelo trigger).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pago, valor_pago, data_pagamento)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
            timestamptz '2035-06-01 09:00:00-03', 200, 'confirmado', true, 200, now());
    -- Marcado e não pago: R$ 300 a 10% = R$ 30 previstos.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
            timestamptz '2035-06-02 09:00:00-03', 300, 'confirmado');
    -- Sessão de pacote não paga: R$ 1.000 / 10 a 10% = R$ 10 previstos (o
    -- navegador calculava R$ 0, pelo valor_total da sessão).
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais)
    VALUES (pg_temp.id('c1'), pg_temp.id('t1'), pg_temp.id('cli'), 1000, 10) RETURNING id INTO k;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pacote_contratado_id, sessao_numero)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
            timestamptz '2035-06-03 09:00:00-03', 0, 'confirmado', k, 1);
END $$;

SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _rel SELECT 'depois', pg_temp.rel('p1');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- C. Valores
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('C1 a profissional vê o próprio relatório',
                  NOT ((SELECT j FROM _rel WHERE k = 'depois') ? 'erro'),
                  (SELECT j::text FROM _rel WHERE k = 'depois'));
SELECT pg_temp.ok('C2 comissão de atendimentos pagos +20 e +1 atendimento',
                  pg_temp.dif('atendimentos') = 20 AND pg_temp.dif('atendimentos_pagos') = 1,
                  format('atendimentos %s, pagos %s', pg_temp.dif('atendimentos'), pg_temp.dif('atendimentos_pagos')));
SELECT pg_temp.ok('C3 a receber +40: avulso (30) e sessão de pacote (10)',
                  pg_temp.dif('a_receber') = 40 AND pg_temp.dif('a_receber_qtd') = 2,
                  format('a_receber %s, qtd %s', pg_temp.dif('a_receber'), pg_temp.dif('a_receber_qtd')));
SELECT pg_temp.ok('C4 total = atendimentos + produtos',
                  (j ->> 'total')::numeric = (j ->> 'atendimentos')::numeric + (j ->> 'produtos')::numeric
                  AND (j ->> 'pct_atendimentos')::numeric = 10,
                  j::text)
  FROM _rel WHERE k = 'depois';
SELECT pg_temp.ok('C5 por dia e por serviço somam o total de atendimentos',
                  (SELECT COALESCE(SUM((e ->> 'value')::numeric), 0) FROM jsonb_array_elements(j -> 'por_dia') e)
                    = (j ->> 'atendimentos')::numeric
                  AND (SELECT COALESCE(SUM(v::numeric), 0) FROM jsonb_each_text(j -> 'por_servico') x(k, v))
                    = (j ->> 'atendimentos')::numeric,
                  j::text)
  FROM _rel WHERE k = 'depois';

-- ---------------------------------------------------------------------------
-- A. Quem vê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('A1 cliente não vê o relatório da profissional',
                  pg_temp.rel('p1') ->> 'erro' = '42501', pg_temp.rel('p1')::text);
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A2 profissional sem caixa não vê o relatório de outra pessoa',
                  pg_temp.rel('a1') ->> 'erro' = '42501', pg_temp.rel('a1')::text);
RESET ROLE;
SELECT pg_temp.ok('A3 anônimo não chama a função',
                  NOT has_function_privilege('anon',
                      'public.relatorio_comissao_profissional(uuid, uuid, timestamptz, timestamptz)', 'EXECUTE'));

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
