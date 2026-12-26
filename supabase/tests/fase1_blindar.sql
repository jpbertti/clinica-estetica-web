-- ============================================================================
-- Testes da Fase 1 (travas de dinheiro e privilégio)
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/fase1_blindar.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz todos os dados de teste. O teste
-- passou quando a mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (scripts/dev/seed_demo.sql) — usa a clínica
-- bella-estetica, um profissional e o admin dela.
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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; s1 UUID; p1 UUID; a1 UUID; t1 UUID; k2 UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000000a1';
    u2 UUID := '00000000-0000-4000-a000-0000000000a2';
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days');
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR s1 IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (clínica bella-estetica incompleta).';
    END IF;

    UPDATE public.servicos SET preco = 200, preco_promocional = NULL WHERE id = s1;
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'teste.cliente1@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Teste 1"}'),
           ('00000000-0000-0000-0000-000000000000', u2, 'authenticated', 'authenticated',
            'teste.cliente2@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Teste 2"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Cliente Teste 1', 'teste.cliente1@fase1.test', 'cliente'),
           (u2, 'Cliente Teste 2', 'teste.cliente2@fase1.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote Teste', 1000, 10, true) RETURNING id INTO t1;
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, pago, pago_em)
    VALUES (c1, t1, u2, 1000, 10, true, now()) RETURNING id INTO k2;

    INSERT INTO _ctx VALUES ('c1', c1), ('s1', s1), ('p1', p1), ('a1', a1), ('u1', u1), ('u2', u2), ('t1', t1), ('k2', k2);

    -- Agendamentos do cliente 1 (em horários que não se sobrepõem)
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u1, p1, s1, dia + interval '5 days 10 hours', 200, 'confirmado') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_longe', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u1, p1, s1, dia + interval '6 days 10 hours', 200, 'pendente') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_reagendar', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u1, p1, s1, date_trunc('hour', now()) + interval '3 hours', 200, 'confirmado') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_perto', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, pago, valor_pago, data_pagamento)
        VALUES (c1, u1, p1, s1, dia + interval '7 days 10 hours', 200, 'confirmado', true, 200, now()) RETURNING id)
    INSERT INTO _ctx SELECT 'ag_pago', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u1, p1, s1, dia + interval '8 days 10 hours', 200, 'confirmado') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_equipe', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u1, p1, s1, dia + interval '9 days 10 hours', 200, 'pendente') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_fid', id FROM x;
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        VALUES (c1, u2, p1, s1, dia + interval '10 days 10 hours', 200, 'pendente') RETURNING id)
    INSERT INTO _ctx SELECT 'ag_u2', id FROM x;

    -- Fidelidade: programa ativo, recompensa de R$ 50 por 10 pontos, cliente com 20
    INSERT INTO public.fidelidade_config (clinica_id, ativo) VALUES (c1, true)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true;
    WITH x AS (INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, tipo, valor, pontos_custo, ativo)
        VALUES (c1, 'R$ 50 de crédito', 'credito_reais', 50, 10, true) RETURNING id)
    INSERT INTO _ctx SELECT 'rec', id FROM x;
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, descricao)
    VALUES (c1, u1, 20, 'ajuste', 'manual', 'teste');
END $$;

-- ---------------------------------------------------------------------------
-- A. perfis.tipo
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    UPDATE public.perfis SET tipo = 'super_admin', nome_completo = 'Nome Novo' WHERE id = auth.uid();
END $$;
RESET ROLE;
SELECT pg_temp.ok('A1 cliente não vira super_admin', tipo = 'cliente', tipo) FROM public.perfis WHERE id = pg_temp.id('u1');
SELECT pg_temp.ok('A2 cliente ainda edita o próprio nome', nome_completo = 'Nome Novo', nome_completo) FROM public.perfis WHERE id = pg_temp.id('u1');

SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    UPDATE public.perfis SET tipo = 'super_admin' WHERE id = pg_temp.id('u1');
    UPDATE public.perfis SET tipo = 'super_admin' WHERE id = auth.uid();
END $$;
RESET ROLE;
SELECT pg_temp.ok('A3 admin da clínica não promove cliente', tipo = 'cliente', tipo) FROM public.perfis WHERE id = pg_temp.id('u1');
SELECT pg_temp.ok('A4 admin não vira super_admin', tipo = 'admin', tipo) FROM public.perfis WHERE id = pg_temp.id('a1');

SELECT pg_temp.como(pg_temp.id('p1'));
DO $$ BEGIN
    UPDATE public.perfis SET comissao_agendamentos_percentual = 99 WHERE id = auth.uid();
END $$;
RESET ROLE;
SELECT pg_temp.ok('A5 profissional não muda a própria comissão',
                  COALESCE(comissao_agendamentos_percentual, 0) <> 99, comissao_agendamentos_percentual::text)
  FROM public.perfis WHERE id = pg_temp.id('p1');

-- Vínculo com clínica sincroniza o tipo (substitui o update que o front fazia)
INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
VALUES (pg_temp.id('u2'), pg_temp.id('c1'), 'profissional', true);
SELECT pg_temp.ok('A6 vínculo de profissional atualiza perfis.tipo', tipo = 'profissional', tipo)
  FROM public.perfis WHERE id = pg_temp.id('u2');
DELETE FROM public.profissional_clinicas WHERE profissional_id = pg_temp.id('u2');
UPDATE public.perfis SET tipo = 'cliente' WHERE id = pg_temp.id('u2');

-- ---------------------------------------------------------------------------
-- B/C. agendamentos
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    UPDATE public.agendamentos SET pago = true, valor_pago = 200, valor_total = 1, status = 'concluido'
     WHERE id = pg_temp.id('ag_longe');
END $$;
RESET ROLE;
SELECT pg_temp.ok('B1 cliente não marca o próprio agendamento como pago',
                  NOT pago AND valor_total = 200 AND status = 'confirmado', format('pago=%s total=%s status=%s', pago, valor_total, status))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_longe');

SELECT pg_temp.como(pg_temp.id('u1'));
DO $$
DECLARE v_id UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pago, valor_pago, desconto_valor)
    VALUES (pg_temp.id('c1'), auth.uid(), pg_temp.id('p1'), pg_temp.id('s1'),
            ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days')) + interval '11 days 10 hours',
            1, 'confirmado', true, 999, 50)
    RETURNING id INTO v_id;
    INSERT INTO _res (teste, ok, detalhe)
    SELECT 'C1 INSERT do cliente: preço do servidor, pendente e não pago',
           valor_total = 200 AND status = 'pendente' AND NOT pago AND valor_pago = 0 AND COALESCE(desconto_valor, 0) = 0,
           format('total=%s status=%s pago=%s valor_pago=%s', valor_total, status, pago, valor_pago)
      FROM public.agendamentos WHERE id = v_id;
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _res (teste, ok, detalhe) VALUES ('C1 INSERT do cliente: preço do servidor, pendente e não pago', false, SQLERRM);
END $$;

DO $$
DECLARE v_erro TEXT;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, pacote_contratado_id)
        VALUES (pg_temp.id('c1'), auth.uid(), pg_temp.id('p1'), pg_temp.id('s1'),
                ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days')) + interval '12 days 10 hours',
                pg_temp.id('k2'));
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('C2 cliente não usa o pacote pago de outra pessoa',
        v_erro = 'Pacote inválido para este agendamento.', v_erro);
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- D. pacotes_contratados
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$
DECLARE v_id UUID;
BEGIN
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, pago, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('t1'), auth.uid(), 1, 999, true, 'ativo')
    RETURNING id INTO v_id;
    INSERT INTO _ctx VALUES ('k1', v_id);
    INSERT INTO _res (teste, ok, detalhe)
    SELECT 'D1 contrato do cliente usa valor e sessões do modelo, não pago',
           valor_pago = 1000 AND sessoes_totais = 10 AND NOT pago,
           format('valor=%s sessoes=%s pago=%s', valor_pago, sessoes_totais, pago)
      FROM public.pacotes_contratados WHERE id = v_id;
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _res (teste, ok, detalhe) VALUES ('D1 contrato do cliente usa valor e sessões do modelo, não pago', false, SQLERRM);
END $$;
DO $$ BEGIN
    UPDATE public.pacotes_contratados SET pago = true, sessoes_totais = 999 WHERE cliente_id = auth.uid();
END $$;
RESET ROLE;
SELECT pg_temp.ok('D2 cliente não edita o próprio contrato', NOT pago AND sessoes_totais = 10,
                  format('pago=%s sessoes=%s', pago, sessoes_totais))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k1');

-- ---------------------------------------------------------------------------
-- Cancelar / reagendar (RPCs com prazo de 24h)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$
DECLARE r JSONB; v_erro TEXT;
BEGIN
    r := public.cliente_cancelar_agendamento(pg_temp.id('ag_longe'));
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R1 cliente cancela com antecedência',
        r->>'status' = 'cancelado' AND (r->>'reembolso_pendente')::boolean = false, r::text);

    BEGIN
        PERFORM public.cliente_cancelar_agendamento(pg_temp.id('ag_perto'));
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R2 cancelar dentro do prazo é recusado', v_erro = 'prazo_expirado', v_erro);

    v_erro := NULL;
    BEGIN
        PERFORM public.cliente_cancelar_agendamento(pg_temp.id('ag_u2'));
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R3 cliente não cancela agendamento de outro', v_erro = public.msg('faltas.agendamento_nao_encontrado'), v_erro);

    r := public.cliente_cancelar_agendamento(pg_temp.id('ag_pago'));
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R4 cancelar algo pago marca reembolso pendente',
        (r->>'reembolso_pendente')::boolean, r::text);

    r := public.cliente_reagendar_agendamento(pg_temp.id('ag_reagendar'),
        ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days')) + interval '13 days 15 hours');
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R5 cliente reagenda com antecedência', r->>'status' = 'pendente', r::text);

    v_erro := NULL;
    BEGIN
        PERFORM public.cliente_reagendar_agendamento(pg_temp.id('ag_reagendar'), now() - interval '1 day');
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R6 reagendar para o passado é recusado', v_erro = 'data_invalida', v_erro);

    v_erro := NULL;
    BEGIN
        PERFORM public.cliente_reagendar_agendamento(pg_temp.id('ag_reagendar'),
            ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days')) + interval '8 days 10 hours');
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R7 reagendar em horário ocupado é recusado', v_erro LIKE 'Horário indisponível%', v_erro);

    v_erro := NULL;
    BEGIN
        PERFORM public.cliente_reagendar_agendamento(pg_temp.id('ag_reagendar'),
            (SELECT data_hora FROM public.agendamentos WHERE id = pg_temp.id('ag_reagendar')));
    EXCEPTION WHEN OTHERS THEN v_erro := SQLERRM;
    END;
    INSERT INTO _res (teste, ok, detalhe) VALUES ('R8 reagendar para o mesmo dia e horário é recusado', v_erro = 'mesmo_horario', v_erro);
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Equipe: profissional sem "caixa" x admin
-- ---------------------------------------------------------------------------
-- O dia do atendimento chegou (T-27: antes dele não dá para concluir).
SET LOCAL session_replication_role = replica;
UPDATE public.agendamentos SET data_hora = now() WHERE id = pg_temp.id('ag_equipe');
SET LOCAL session_replication_role = origin;
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$ BEGIN
    BEGIN
        UPDATE public.agendamentos SET status = 'concluido', pago = true, valor_pago = 200, data_pagamento = now()
         WHERE id = pg_temp.id('ag_equipe');
        INSERT INTO _res (teste, ok) VALUES ('E0 profissional sem caixa marcando pago é recusada com mensagem', false);
    EXCEPTION WHEN check_violation THEN
        INSERT INTO _res (teste, ok, detalhe) VALUES ('E0 profissional sem caixa marcando pago é recusada com mensagem',
                                                      SQLERRM LIKE '%permissão Caixa%', SQLERRM);
    END;
    UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag_equipe');
END $$;
RESET ROLE;
SELECT pg_temp.ok('E1 profissional sem caixa conclui, mas não marca pago',
                  status = 'concluido' AND NOT pago AND valor_pago = 0, format('status=%s pago=%s', status, pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_equipe');

SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    UPDATE public.agendamentos SET pago = true, valor_pago = 200, data_pagamento = now(), forma_pagamento = 'dinheiro'
     WHERE id = pg_temp.id('ag_equipe');
END $$;
RESET ROLE;
SELECT pg_temp.ok('E2 admin registra pagamento presencial', pago AND valor_pago = 200, format('pago=%s', pago))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_equipe');

-- ---------------------------------------------------------------------------
-- Fidelidade: desconto calculado no servidor
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    PERFORM public.fidelidade_resgatar(pg_temp.id('c1'), auth.uid(), pg_temp.id('rec'), pg_temp.id('ag_fid'));
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _res (teste, ok, detalhe) VALUES ('F1 resgate aplica o desconto no agendamento', false, SQLERRM);
END $$;
RESET ROLE;
SELECT pg_temp.ok('F1 resgate aplica o desconto no agendamento',
                  valor_total = 150 AND desconto_valor = 50 AND valor_original = 200,
                  format('total=%s desconto=%s original=%s', valor_total, desconto_valor, valor_original))
  FROM public.agendamentos WHERE id = pg_temp.id('ag_fid');

-- ---------------------------------------------------------------------------
-- Resumo (o erro desfaz a transação inteira)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_total INT; v_falhas INT; v_txt TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(CASE WHEN ok THEN '  ok    ' ELSE '  FALHA ' END || teste
                      || CASE WHEN NOT ok AND detalhe IS NOT NULL THEN ' -> ' || detalhe ELSE '' END,
                      E'\n' ORDER BY n)
      INTO v_txt FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_txt;
END $$;
