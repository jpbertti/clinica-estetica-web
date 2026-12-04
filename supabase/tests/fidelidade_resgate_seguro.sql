-- ============================================================================
-- Fase 2, itens 2.1 e 2.5: resgate de pontos seguro
-- ----------------------------------------------------------------------------
-- 2.1: repetir o resgate no mesmo agendamento não gasta pontos de novo; a
--      cobrança que falha desfaz o resgate (pontos de volta, desconto fora).
-- 2.5: produto grátis e brinde não mexem no valor do agendamento; serviço
--      grátis só zera o próprio serviço.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/fidelidade_resgate_seguro.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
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
-- Executa e devolve a mensagem do erro (NULL quando passou). Por EXECUTE para
-- o arquivo rodar também antes de as funções existirem.
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.resgatar(p_rec TEXT, p_ag TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.chamar(format('SELECT public.fidelidade_resgatar(%L, %L, %L, %L)',
                                 pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id(p_rec), pg_temp.id(p_ag)));
$$;
-- Devolve 'true'/'false' quando passou, ou 'erro: ...'.
CREATE FUNCTION pg_temp.desfazer(p_ag TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v BOOLEAN;
BEGIN
    EXECUTE format('SELECT public.fidelidade_desfazer_resgate(%L)', pg_temp.id(p_ag)) INTO v;
    RETURN v::text;
EXCEPTION WHEN OTHERS THEN
    RETURN 'erro: ' || SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.saldo() RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(pontos), 0)::INT FROM public.fidelidade_transacoes
     WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli');
$$;
CREATE FUNCTION pg_temp.valor(p_ag TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT format('total=%s desconto=%s', valor_total::numeric(10,2), COALESCE(desconto_valor, 0)::numeric(10,2))
      FROM public.agendamentos WHERE id = pg_temp.id(p_ag);
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID; s2 UUID;
    r_cred UUID; r_prod UUID; r_serv UUID; r_outro UUID;
    ag1 UUID; ag2 UUID; ag3 UUID; ag_pago UUID;
    cli UUID := '00000000-0000-4000-a000-0000000021a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    UPDATE public.servicos SET preco = 200, preco_promocional = NULL WHERE id IN (s1, s2);
    -- p1 atende, mas não tem caixa.
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.resgate@fase2.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Resgate"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Resgate', 'cliente.resgate@fase2.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    -- Sem pontos ganhos por pagamento, para o saldo só mudar pelos resgates.
    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, pontos_por_atendimento)
    VALUES (c1, true, 0, 0)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 0, pontos_por_atendimento = 0;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, valor, ativo)
    VALUES (c1, 'Crédito R$ 50', 10, 'credito_reais', 50, true) RETURNING id INTO r_cred;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, ativo)
    VALUES (c1, 'Produto grátis', 10, 'produto_gratis', true) RETURNING id INTO r_prod;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, servico_id, ativo)
    VALUES (c1, 'Serviço grátis', 10, 'servico_gratis', s1, true) RETURNING id INTO r_serv;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, servico_id, ativo)
    VALUES (c1, 'Outro serviço grátis', 10, 'servico_gratis', s2, true) RETURNING id INTO r_outro;

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2034-05-01 09:00:00-03', 200, 'pendente') RETURNING id INTO ag1;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2034-05-02 09:00:00-03', 200, 'pendente') RETURNING id INTO ag2;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2034-05-03 09:00:00-03', 200, 'pendente') RETURNING id INTO ag3;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total,
                                     valor_original, desconto_valor, desconto_tipo, status, pago, valor_pago, data_pagamento)
    VALUES (c1, cli, p1, s1, timestamptz '2034-05-04 09:00:00-03', 150, 200, 50, 'reais', 'confirmado', true, 150, now())
    RETURNING id INTO ag_pago;

    -- 110 pontos, 10 já resgatados no agendamento pago: saldo 100.
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, descricao)
    VALUES (c1, cli, 110, 'ajuste', 'manual', 'teste');
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id)
    VALUES (c1, cli, -10, 'resgate', 'resgate', ag_pago, r_cred);

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('cli', cli),
                            ('r_cred', r_cred), ('r_prod', r_prod), ('r_serv', r_serv), ('r_outro', r_outro),
                            ('ag1', ag1), ('ag2', ag2), ('ag3', ag3), ('ag_pago', ag_pago);
END $$;

SELECT pg_temp.ok('S0 saldo inicial 100', pg_temp.saldo() = 100, format('saldo=%s', pg_temp.saldo()));

-- ---------------------------------------------------------------------------
-- R. Resgate repetido no mesmo agendamento (2.1)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R1 cliente resgata o crédito no agendamento', r IS NULL, r)
  FROM (SELECT pg_temp.resgatar('r_cred', 'ag1') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('R2 desconto aplicado e 10 pontos gastos',
                  pg_temp.valor('ag1') = 'total=150.00 desconto=50.00' AND pg_temp.saldo() = 90,
                  pg_temp.valor('ag1') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R3 a nova tentativa do mesmo resgate passa', r IS NULL, r)
  FROM (SELECT pg_temp.resgatar('r_cred', 'ag1') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('R4 a nova tentativa não gasta pontos nem desconta de novo',
                  pg_temp.valor('ag1') = 'total=150.00 desconto=50.00' AND pg_temp.saldo() = 90,
                  pg_temp.valor('ag1') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R5 outra recompensa no mesmo agendamento é recusada',
                  pg_temp.resgatar('r_prod', 'ag1') IS NOT NULL);
RESET ROLE;
SELECT pg_temp.ok('R6 saldo continua 90', pg_temp.saldo() = 90, format('saldo=%s', pg_temp.saldo()));

-- ---------------------------------------------------------------------------
-- D. Desfazer quando a cobrança falha (2.1)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('D1 profissional sem caixa não desfaz o resgate do cliente', r LIKE 'erro:%', r)
  FROM (SELECT pg_temp.desfazer('ag1') AS r) x;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('D2 cliente desfaz o próprio resgate', r = 'true', r)
  FROM (SELECT pg_temp.desfazer('ag1') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('D3 valor volta ao cheio e os pontos voltam',
                  pg_temp.valor('ag1') = 'total=200.00 desconto=0.00' AND pg_temp.saldo() = 100,
                  pg_temp.valor('ag1') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('D4 desfazer de novo não devolve pontos a mais',
                  pg_temp.desfazer('ag1') = 'false' AND pg_temp.saldo() = 100,
                  format('saldo=%s', pg_temp.saldo()));
SELECT pg_temp.ok('D5 depois de desfeito, o resgate pode ser feito de novo', r IS NULL, r)
  FROM (SELECT pg_temp.resgatar('r_cred', 'ag1') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('D6 desconto de volta e 10 pontos gastos',
                  pg_temp.valor('ag1') = 'total=150.00 desconto=50.00' AND pg_temp.saldo() = 90,
                  pg_temp.valor('ag1') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D7 agendamento já pago: o resgate não é desfeito', r LIKE 'erro:%' AND pg_temp.saldo() = 90, r)
  FROM (SELECT pg_temp.desfazer('ag_pago') AS r) x;
SELECT pg_temp.ok('D8 o app não chama a função interna do resgate ativo',
                  pg_temp.chamar(format('SELECT public.fn_resgate_ativo_no_agendamento(%L)', pg_temp.id('ag1'))) IS NOT NULL);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- P. Produto grátis e serviço grátis (2.5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P1 caixa resgata produto grátis no agendamento', r IS NULL, r)
  FROM (SELECT pg_temp.resgatar('r_prod', 'ag2') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('P2 produto grátis não zera o valor do serviço',
                  pg_temp.valor('ag2') = 'total=200.00 desconto=0.00' AND pg_temp.saldo() = 80,
                  pg_temp.valor('ag2') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P3 serviço grátis de outro serviço é recusado',
                  pg_temp.resgatar('r_outro', 'ag3') IS NOT NULL);
RESET ROLE;
SELECT pg_temp.ok('P4 valor e saldo intactos depois da recusa',
                  pg_temp.valor('ag3') = 'total=200.00 desconto=0.00' AND pg_temp.saldo() = 80,
                  pg_temp.valor('ag3') || format(' saldo=%s', pg_temp.saldo()));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P5 serviço grátis do próprio serviço é aceito', r IS NULL, r)
  FROM (SELECT pg_temp.resgatar('r_serv', 'ag3') AS r) x;
RESET ROLE;
SELECT pg_temp.ok('P6 serviço grátis zera o valor do serviço',
                  pg_temp.valor('ag3') = 'total=0.00 desconto=200.00' AND pg_temp.saldo() = 70,
                  pg_temp.valor('ag3') || format(' saldo=%s', pg_temp.saldo()));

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
