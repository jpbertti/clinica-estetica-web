-- ============================================================================
-- Fase 3, item 3.2: ganhar pontos de fidelidade no atendimento
-- ----------------------------------------------------------------------------
-- fn_fidelidade_ganho_agendamento (trigger) dá os pontos quando o atendimento
-- fica concluído e pago: piso(valor x pontos por real) + pontos por
-- atendimento, uma vez só, com aviso para a cliente.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/fidelidade_ganho.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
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
-- Pontos ganhos por um atendimento (soma das transações de ganho).
CREATE FUNCTION pg_temp.pts(p_ag TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT format('%s ponto(s) em %s lançamento(s)', COALESCE(sum(pontos), 0), count(*))
      FROM public.fidelidade_transacoes
     WHERE tipo = 'ganho' AND origem = 'agendamento' AND agendamento_id = pg_temp.id(p_ag);
$$;
-- Novo atendimento de cli na clínica c, com o valor dado.
CREATE FUNCTION pg_temp.atendimento(p_k TEXT, p_clinica TEXT, p_srv TEXT, p_prof TEXT,
                                    p_quando TIMESTAMPTZ, p_valor NUMERIC,
                                    p_status TEXT DEFAULT 'confirmado', p_pago BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pago, valor_pago, data_pagamento)
    VALUES (pg_temp.id(p_clinica), pg_temp.id('cli'), pg_temp.id(p_prof), pg_temp.id(p_srv), p_quando,
            p_valor, p_status, p_pago, CASE WHEN p_pago THEN p_valor ELSE 0 END,
            CASE WHEN p_pago THEN now() END)
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_k, v);
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; s1 UUID; s2 UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000032f1';
    cli2 UUID := '00000000-0000-4000-a000-0000000032f2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.pontos@fase3.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Pontos"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'outra.pontos@fase3.test', '', now(), now(), now(), '{}', '{"full_name":"Outra Cliente"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Pontos', 'cliente.pontos@fase3.test', 'cliente'),
           (cli2, 'Outra Cliente', 'outra.pontos@fase3.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    -- bella: 1 ponto por real + 10 por atendimento. renova: programa desligado.
    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, pontos_por_atendimento)
    VALUES (c1, true, 1, 10)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 1, pontos_por_atendimento = 10;
    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, pontos_por_atendimento)
    VALUES (c2, false, 5, 100)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = false, pontos_por_real = 5, pontos_por_atendimento = 100;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('s1', s1), ('s2', s2),
                            ('cli', cli), ('cli2', cli2);
END $$;

-- ---------------------------------------------------------------------------
-- G. Quando ganha
-- ---------------------------------------------------------------------------
SELECT pg_temp.atendimento('ag', 'c1', 's1', 'p1', timestamptz '2036-05-01 09:00:00-03', 150.75);
SELECT pg_temp.ok('G1 marcado e não pago: nenhum ponto', pg_temp.pts('ag') LIKE '0 ponto(s)%', pg_temp.pts('ag'));

UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('G2 concluído sem pagar: nenhum ponto', pg_temp.pts('ag') LIKE '0 ponto(s)%', pg_temp.pts('ag'));

UPDATE public.agendamentos SET pago = true, valor_pago = 150.75, data_pagamento = now() WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('G3 concluído e pago: piso(150,75 x 1) + 10 = 160 pontos',
                  pg_temp.pts('ag') = '160 ponto(s) em 1 lançamento(s)', pg_temp.pts('ag'));

SELECT pg_temp.ok('G4 a cliente recebe o aviso dos pontos',
                  count(*) = 1, count(*)::text)
  FROM public.notificacoes
 WHERE user_id = pg_temp.id('cli') AND tipo = 'fidelidade'
   AND (metadata -> 'i18n' -> 'params' ->> 'pontos')::int = 160;

-- Mexer de novo no atendimento não dá pontos de novo.
UPDATE public.agendamentos SET observacoes = 'retorno em 30 dias' WHERE id = pg_temp.id('ag');
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ag');
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('G5 editar ou concluir de novo não repete os pontos',
                  pg_temp.pts('ag') = '160 ponto(s) em 1 lançamento(s)', pg_temp.pts('ag'));

-- Lançado já concluído e pago (atendimento passado lançado pelo caixa).
SELECT pg_temp.atendimento('ag_direto', 'c1', 's1', 'p1', timestamptz '2036-05-02 09:00:00-03', 99,
                           'concluido', true);
SELECT pg_temp.ok('G6 lançado já concluído e pago: 99 + 10 = 109 pontos',
                  pg_temp.pts('ag_direto') = '109 ponto(s) em 1 lançamento(s)', pg_temp.pts('ag_direto'));

-- Pago e cancelado: não ganha.
SELECT pg_temp.atendimento('ag_cancelado', 'c1', 's1', 'p1', timestamptz '2036-05-03 09:00:00-03', 200,
                           'cancelado', true);
SELECT pg_temp.ok('G7 cancelado não dá pontos', pg_temp.pts('ag_cancelado') LIKE '0 ponto(s)%',
                  pg_temp.pts('ag_cancelado'));

-- ---------------------------------------------------------------------------
-- P. Programa da clínica
-- ---------------------------------------------------------------------------
SELECT pg_temp.atendimento('ag_renova', 'c2', 's2', 'p2', timestamptz '2036-05-04 09:00:00-03', 500,
                           'concluido', true);
SELECT pg_temp.ok('P1 clínica com o programa desligado: nenhum ponto',
                  pg_temp.pts('ag_renova') LIKE '0 ponto(s)%', pg_temp.pts('ag_renova'));

UPDATE public.fidelidade_config SET pontos_por_real = 0.5, pontos_por_atendimento = 0
 WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.atendimento('ag_meio', 'c1', 's1', 'p1', timestamptz '2036-05-05 09:00:00-03', 99,
                           'concluido', true);
SELECT pg_temp.ok('P2 meio ponto por real: piso(99 x 0,5) = 49 pontos',
                  pg_temp.pts('ag_meio') = '49 ponto(s) em 1 lançamento(s)', pg_temp.pts('ag_meio'));

UPDATE public.fidelidade_config SET pontos_por_real = 0, pontos_por_atendimento = 0
 WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.atendimento('ag_zero', 'c1', 's1', 'p1', timestamptz '2036-05-06 09:00:00-03', 99,
                           'concluido', true);
SELECT pg_temp.ok('P3 regra que dá 0 ponto não cria lançamento vazio',
                  pg_temp.pts('ag_zero') = '0 ponto(s) em 0 lançamento(s)', pg_temp.pts('ag_zero'));

SELECT pg_temp.ok('P4 saldo na bella = 160 + 109 + 49 = 318',
                  saldo = 318, saldo::text)
  FROM public.v_fidelidade_saldos
 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli');

-- ---------------------------------------------------------------------------
-- L. Quem lê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('L1 a cliente vê os próprios pontos', count(*) = 3, count(*)::text)
  FROM public.fidelidade_transacoes WHERE cliente_id = pg_temp.id('cli');
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('L2 outra cliente não vê os pontos dela', count(*) = 0, count(*)::text)
  FROM public.fidelidade_transacoes WHERE cliente_id = pg_temp.id('cli');
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('cli'));
DO $$
DECLARE v_erro TEXT;
BEGIN
    BEGIN
        INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, descricao)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli'), 100000, 'ganho', 'manual', 'tentativa');
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    PERFORM pg_temp.ok('L3 a cliente não lança pontos para si', v_erro IS NOT NULL,
                       COALESCE(v_erro, 'passou'));
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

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
