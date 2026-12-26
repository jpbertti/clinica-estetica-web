-- ============================================================================
-- Bloco do dinheiro do teste de uso real: T-09 a T-15 e T-36
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/dinheiro_uso_real.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda como quem estiver logado; devolve a mensagem do erro ou null.
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.receber(p_ag TEXT, p_caixa TEXT, p_valor NUMERIC, p_forma TEXT DEFAULT 'pix',
                                p_cupom TEXT DEFAULT NULL, p_recompensa TEXT DEFAULT NULL, p_concluir BOOLEAN DEFAULT true)
RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format('SELECT public.receber_atendimento(%L, %L, %L::jsonb, %L, %L, %L)',
        pg_temp.id(p_ag), pg_temp.id(p_caixa),
        jsonb_build_object('forma_pagamento', p_forma, 'parcelas', 1, 'valor_original', p_valor,
                           'desconto_valor', 0, 'valor_total', p_valor),
        p_concluir, p_cupom, pg_temp.id(p_recompensa)));
$$;
-- O que o caixa guarda do atendimento (lido pelo dono do banco).
CREATE FUNCTION pg_temp.liquido(p_ag TEXT) RETURNS NUMERIC LANGUAGE sql SECURITY DEFINER AS $$
    SELECT COALESCE(SUM(CASE WHEN tipo_conta = 'pagar' THEN -valor ELSE valor END), 0) FROM public.contas
     WHERE metadata ->> 'agendamento_id' = pg_temp.id(p_ag)::text;
$$;
CREATE FUNCTION pg_temp.pontos(p_ag TEXT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS $$
    SELECT COALESCE(SUM(pontos), 0)::INT FROM public.fidelidade_transacoes
     WHERE agendamento_id = pg_temp.id(p_ag) AND origem = 'agendamento';
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; s1 UUID; s2 UUID; v UUID; i INT; k TEXT;
    cli UUID := '00000000-0000-4000-a000-0000000009a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    IF c1 IS NULL OR c2 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).'; END IF;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('cli', cli),
        ('adm', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1)),
        ('prof', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'profissional' AND ativo ORDER BY 1 LIMIT 1)),
        ('prof2', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c2 AND papel = 'profissional' AND ativo ORDER BY 1 LIMIT 1));
    DELETE FROM auth.mfa_factors WHERE user_id IN (pg_temp.id('adm'), pg_temp.id('prof'));
    UPDATE public.profissional_clinicas
       SET permissoes = '{"vender_produtos": true}'::jsonb, comissao_produtos_percentual = 7, comissao_agendamentos_percentual = 20
     WHERE profissional_id = pg_temp.id('prof') AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.t09@seguranca.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente T09', 'cliente.t09@seguranca.test', '11955550091', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'servidor'), (c2, cli, 'servidor') ON CONFLICT DO NOTHING;

    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id IN (c1, c2) AND status = 'aberto';
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (c1, pg_temp.id('adm'), 0, 'aberto') RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('cx1', v);
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (c2, pg_temp.id('prof2'), 0, 'aberto') RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('cx2', v);

    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, pontos_por_atendimento, inclui_produtos, inclui_pacotes)
    VALUES (c1, true, 1, 0, false, true)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 1, pontos_por_atendimento = 0,
                                           inclui_produtos = false, inclui_pacotes = true;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, tipo, valor, pontos_custo, ativo)
    VALUES (c1, 'Brinde T36', 'brinde', NULL, 50, true) RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('rec', v);
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, descricao)
    VALUES (c1, cli, 60, 'ajuste', 'manual', 'saldo do teste');
    INSERT INTO public.cupons_clinica (clinica_id, codigo, tipo, valor, inicio, max_por_cliente)
    VALUES (c1, 'T36CUPOM', 'reais', 30, public.fn_hoje_sp(), 1);

    -- Atendimentos em dias diferentes, sem as travas de horário.
    SET LOCAL session_replication_role = replica;
    FOR i IN 1..8 LOOP
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
        VALUES (c1, cli, pg_temp.id('prof'), s1, now() - (i || ' days')::interval, now() - interval '30 days', 200, 'confirmado') RETURNING id INTO v;
        INSERT INTO _ctx VALUES ('ag' || i, v);
    END LOOP;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, cli, pg_temp.id('prof2'), s2, now() + interval '1 day', 200, 'confirmado') RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('ag_c2', v);
    SET LOCAL session_replication_role = origin;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote T15', 400, 4, true) RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('tpl', v);
    FOREACH k IN ARRAY ARRAY['pc_pago', 'pc_aberto', 'pc_online', 'pc_sinal', 'pc_misto1', 'pc_misto2'] LOOP
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, profissional_id, valor_pago, sessoes_totais, status)
        VALUES (c1, cli, pg_temp.id('tpl'), pg_temp.id('prof'), 400, 4, 'ativo') RETURNING id INTO v;
        INSERT INTO _ctx VALUES (k, v);
    END LOOP;
    SET LOCAL session_replication_role = replica;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, pacote_contratado_id, sessao_numero)
    VALUES (c1, cli, pg_temp.id('prof'), s1, now() + interval '20 days', 0, 'confirmado', pg_temp.id('pc_pago'), 1) RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('ag_pac', v);
    SET LOCAL session_replication_role = origin;

    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo, ativo, comissao_percentual)
    VALUES (c1, 'Produto T13', 100, 10, 0, true, 0) RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('prod', v);
END $$;

-- ---------- T-11, T-12: receber ----------
DO $$
DECLARE v TEXT; a public.agendamentos;
BEGIN
    PERFORM pg_temp.como('adm');
    v := pg_temp.receber('ag1', 'cx1', 200, 'dinheiro');
    PERFORM pg_temp.ok('A1 o admin recebe e conclui', v IS NULL, v);
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag1');
    PERFORM pg_temp.ok('A2 fica pago, concluído, no caixa e com a comissão do vínculo (20%)',
        a.pago AND a.status = 'concluido' AND a.caixa_id = pg_temp.id('cx1') AND a.forma_pagamento = 'dinheiro'
        AND a.data_pagamento IS NOT NULL AND a.valor_comissao = 40, format('comissao=%s', a.valor_comissao));
    PERFORM pg_temp.ok('A3 entra uma vez no caixa', pg_temp.liquido('ag1') = 200);
    v := pg_temp.receber('ag1', 'cx1', 200, 'pix');
    PERFORM pg_temp.ok('A4 quem chega depois lê que já foi pago', v LIKE 'Este atendimento já foi pago%', v);
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag1');
    PERFORM pg_temp.ok('A5 e nada muda', a.forma_pagamento = 'dinheiro' AND pg_temp.liquido('ag1') = 200);
    v := pg_temp.receber('ag2', 'cx2', 200);
    PERFORM pg_temp.ok('A6 caixa de outra clínica é recusado', v LIKE 'O caixa desta clínica está fechado%', v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = true, caixa_id = %L WHERE id = %L', pg_temp.id('cx2'), pg_temp.id('ag2')));
    PERFORM pg_temp.ok('A7 nem gravando direto na tabela', v LIKE 'O caixa desta clínica está fechado%', v);
    v := pg_temp.receber('ag_c2', 'cx1', 200);
    PERFORM pg_temp.ok('A8 atendimento de outra clínica não é recebido', v IS NOT NULL, v);
END $$;
RESET ROLE;
SELECT pg_temp.ok('A9 o ag2 segue sem pagamento', NOT COALESCE(pago, false) AND pg_temp.liquido('ag2') = 0)
  FROM public.agendamentos WHERE id = pg_temp.id('ag2');

-- ---------- T-10: sem a permissão Caixa ----------
DO $$
DECLARE v TEXT; a public.agendamentos;
BEGIN
    PERFORM pg_temp.como('prof');
    v := pg_temp.receber('ag2', 'cx1', 200);
    PERFORM pg_temp.ok('B1 sem Caixa, receber é recusado com mensagem', v LIKE 'Você não tem a permissão Caixa%', v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = true WHERE id = %L', pg_temp.id('ag2')));
    PERFORM pg_temp.ok('B2 e marcar pago na tabela também', v LIKE 'Você não tem a permissão Caixa%', v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag1')));
    PERFORM pg_temp.ok('B3 e desmarcar', v LIKE 'Você não tem a permissão Caixa%', v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET status = ''concluido'' WHERE id = %L', pg_temp.id('ag2')));
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag2');
    PERFORM pg_temp.ok('B4 mas ela conclui o atendimento, sem pagamento', v IS NULL AND a.status = 'concluido' AND NOT COALESCE(a.pago, false), v);
END $$;
RESET ROLE;

-- ---------- T-09: não pago e alterar pagamento ----------
SELECT pg_temp.ok('C0 o atendimento pago deu 200 pontos', pg_temp.pontos('ag1') = 200, pg_temp.pontos('ag1')::text);
DO $$
DECLARE v TEXT; n INT; f TEXT;
BEGIN
    PERFORM pg_temp.como('adm');
    v := pg_temp.erro(format('UPDATE public.agendamentos SET valor_total = 150, forma_pagamento = ''pix'' WHERE id = %L', pg_temp.id('ag1')));
    SELECT count(*), max(forma_pagamento) INTO n, f FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag1')::text;
    PERFORM pg_temp.ok('C1 mudar valor e forma corrige o mesmo lançamento',
        v IS NULL AND n = 1 AND f = 'pix' AND pg_temp.liquido('ag1') = 150, format('%s n=%s forma=%s valor=%s', v, n, f, pg_temp.liquido('ag1')));
    PERFORM pg_temp.ok('C2 e os pontos', pg_temp.pontos('ag1') = 150, pg_temp.pontos('ag1')::text);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false, caixa_id = NULL, forma_pagamento = NULL, data_pagamento = NULL WHERE id = %L', pg_temp.id('ag1')));
    SELECT count(*) INTO n FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag1')::text;
    PERFORM pg_temp.ok('C3 não pago com o caixa aberto tira o lançamento', v IS NULL AND n = 0, format('%s n=%s', v, n));
    PERFORM pg_temp.ok('C4 e tira os pontos', pg_temp.pontos('ag1') = 0);
    v := pg_temp.receber('ag1', 'cx1', 200);
    PERFORM pg_temp.ok('C5 dá para receber de novo, com os pontos', v IS NULL AND pg_temp.liquido('ag1') = 200 AND pg_temp.pontos('ag1') = 200, v);

    -- Caixa fechado no meio.
    v := pg_temp.receber('ag3', 'cx1', 200);
    UPDATE public.caixas SET status = 'fechado', saldo_final_real = 0 WHERE id = pg_temp.id('cx1');
    v := pg_temp.erro(format('UPDATE public.agendamentos SET valor_total = 100 WHERE id = %L', pg_temp.id('ag3')));
    PERFORM pg_temp.ok('C6 com o caixa fechado, o valor não muda', v LIKE 'O caixa deste pagamento já foi fechado. Para corrigir%', v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag3')));
    PERFORM pg_temp.ok('C7 não pago pede o caixa de hoje aberto', v LIKE 'O caixa deste pagamento já foi fechado. Abra%', v);
END $$;
RESET ROLE;
WITH novo AS (INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
              VALUES (pg_temp.id('c1'), pg_temp.id('adm'), 0, 'aberto') RETURNING id)
INSERT INTO _ctx SELECT 'cx3', id FROM novo;
DO $$
DECLARE v TEXT; n INT;
BEGIN
    PERFORM pg_temp.como('adm');
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false, caixa_id = NULL WHERE id = %L', pg_temp.id('ag3')));
    SELECT count(*) INTO n FROM public.contas
     WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag3')::text AND categoria = 'estorno' AND caixa_id = pg_temp.id('cx3') AND valor = 200;
    PERFORM pg_temp.ok('C8 com o de hoje aberto, sai um estorno nele e o fechado não muda',
        v IS NULL AND n = 1 AND pg_temp.liquido('ag3') = 0, format('%s n=%s', v, n));
    v := pg_temp.receber('ag3', 'cx3', 180);
    PERFORM pg_temp.ok('C9 e dá para receber de novo', v IS NULL AND pg_temp.liquido('ag3') = 180, format('%s %s', v, pg_temp.liquido('ag3')));
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag3')));
    PERFORM pg_temp.ok('C10 e desfazer de novo', v IS NULL AND pg_temp.liquido('ag3') = 0, format('%s %s', v, pg_temp.liquido('ag3')));
    -- De graça não cria lançamento: desfazer não pode estornar o antigo outra vez.
    v := pg_temp.receber('ag3', 'cx3', 0);
    v := COALESCE(v, pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag3'))));
    SELECT count(*) INTO n FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag3')::text AND categoria = 'estorno';
    PERFORM pg_temp.ok('C10b receber de graça e desfazer não estorna de novo',
        v IS NULL AND n = 1 AND pg_temp.liquido('ag3') = 0, format('%s n=%s %s', v, n, pg_temp.liquido('ag3')));
END $$;
RESET ROLE;
-- Sinal pago online: o que entrou online fica.
DO $$
DECLARE v TEXT;
BEGIN
    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos SET pagamento_tipo = 'sinal', valor_pago = 50, valor_pago_online = 50, forma_pagamento = 'pix' WHERE id = pg_temp.id('ag4');
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    PERFORM pg_temp.como('adm');
    v := pg_temp.receber('ag4', 'cx3', 200, 'dinheiro');
    PERFORM pg_temp.ok('C11 com sinal de 50, entram os 150 que faltam', v IS NULL AND pg_temp.liquido('ag4') = 200, format('%s %s', v, pg_temp.liquido('ag4')));
    v := pg_temp.erro(format('UPDATE public.agendamentos SET valor_total = 180 WHERE id = %L', pg_temp.id('ag4')));
    PERFORM pg_temp.ok('C12 mudar o total corrige só a parte da clínica', v IS NULL AND pg_temp.liquido('ag4') = 180, format('%s %s', v, pg_temp.liquido('ag4')));
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag4')));
    PERFORM pg_temp.ok('C13 não pago deixa só o sinal', v IS NULL AND pg_temp.liquido('ag4') = 50, format('%s %s', v, pg_temp.liquido('ag4')));
END $$;
RESET ROLE;

-- ---------- T-36: cupom, pontos e pagamento juntos ----------
DO $$
DECLARE v TEXT; n INT; a public.agendamentos;
BEGIN
    PERFORM pg_temp.como('adm');
    -- A recompensa não existe: o cupom, que vem antes, também não pode ficar gasto.
    INSERT INTO _ctx VALUES ('rec_ruim', gen_random_uuid());
    v := pg_temp.receber('ag5', 'cx3', 200, 'pix', 'T36CUPOM', 'rec_ruim');
    SELECT count(*) INTO n FROM public.cupons_clinica_usos WHERE agendamento_id = pg_temp.id('ag5');
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag5');
    PERFORM pg_temp.ok('D1 se algo falha, o cupom não é gasto e nada é pago',
        v IS NOT NULL AND n = 0 AND NOT COALESCE(a.pago, false) AND a.valor_total = 200, v);
    v := pg_temp.receber('ag5', 'cx3', 200, 'pix', 'T36CUPOM');
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag5');
    PERFORM pg_temp.ok('D2 com o cupom, vale o valor do cupom', v IS NULL AND a.valor_total = 170 AND a.desconto_valor = 30
        AND pg_temp.liquido('ag5') = 170, format('%s total=%s', v, a.valor_total));
    v := pg_temp.receber('ag6', 'cx3', 200, 'pix', NULL, 'rec');
    SELECT count(*) INTO n FROM public.fidelidade_transacoes WHERE agendamento_id = pg_temp.id('ag6') AND tipo = 'resgate';
    PERFORM pg_temp.ok('D3 o brinde sai junto com o pagamento', v IS NULL AND n = 1, v);
END $$;
RESET ROLE;

-- ---------- Pacote: T-11 e T-09 ----------
DO $$
DECLARE v TEXT; a public.agendamentos; n INT;
    sql TEXT := format('SELECT public.receber_pacote(%L, %L, ''{"forma_pagamento":"dinheiro","parcelas":1,"valor_total":400}'')', pg_temp.id('pc_pago'), pg_temp.id('cx3'));
BEGIN
    PERFORM pg_temp.como('prof');
    v := pg_temp.erro(sql);
    PERFORM pg_temp.ok('E1 sem Caixa não recebe pacote', v IS NOT NULL, v);
    PERFORM pg_temp.como('adm');
    v := pg_temp.erro(sql);
    SELECT * INTO a FROM public.agendamentos WHERE id = pg_temp.id('ag_pac');
    PERFORM pg_temp.ok('E2 o pacote é recebido e a sessão herda', v IS NULL AND a.pago, v);
    v := pg_temp.erro(sql);
    SELECT count(*) INTO n FROM public.contas WHERE metadata ->> 'pacote_contratado_id' = pg_temp.id('pc_pago')::text;
    PERFORM pg_temp.ok('E3 a segunda pessoa lê que já foi pago', v LIKE 'Este pacote já foi pago%' AND n = 1, v);
    v := pg_temp.erro(format('UPDATE public.agendamentos SET pago = false WHERE id = %L', pg_temp.id('ag_pac')));
    PERFORM pg_temp.ok('E4 a sessão de pacote pago não vira não paga', v LIKE 'Esta sessão faz parte%', v);
END $$;
RESET ROLE;

-- ---------- T-13: comissão de produtos ----------
DO $$
DECLARE v TEXT; n NUMERIC;
BEGIN
    PERFORM pg_temp.como('adm');
    v := pg_temp.erro(format('INSERT INTO public.vendas_produtos (clinica_id, produto_id, cliente_id, profissional_id, quantidade, valor_total, forma_pagamento, caixa_id) VALUES (%L, %L, %L, %L, 2, 200, ''pix'', %L)',
        pg_temp.id('c1'), pg_temp.id('prod'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('cx3')));
    SELECT valor_comissao_bruta INTO n FROM public.vendas_produtos WHERE produto_id = pg_temp.id('prod');
    PERFORM pg_temp.ok('F1 a venda dá a comissão da profissional (7% de 200)', v IS NULL AND n = 14, format('%s comissao=%s', v, n));
END $$;
RESET ROLE;

-- ---------- T-14: promoção vale o último dia inteiro ----------
SELECT pg_temp.ok('G1 com o fim às 23h59 de São Paulo, vale hoje',
    public.fn_promo_vigente(100, 80, NULL, (public.fn_hoje_sp() + time '23:59:59') AT TIME ZONE 'America/Sao_Paulo') = 80);
SELECT pg_temp.ok('G2 e não vale amanhã',
    public.fn_promo_vigente(100, 80, NULL, (public.fn_hoje_sp() - 1 + time '23:59:59') AT TIME ZONE 'America/Sao_Paulo') = 100);

-- ---------- T-15: devolução do pacote ----------
DO $$
DECLARE v JSONB; e TEXT;
BEGIN
    PERFORM pg_temp.como('cli');
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_pago')));
    PERFORM pg_temp.ok('H1 a cliente não registra a devolução', e IS NOT NULL, e);
    v := public.cliente_cancelar_pacote(pg_temp.id('pc_pago'));
    PERFORM pg_temp.ok('H2 a cliente cancela e lê que tinha pagamento', (v ->> 'ok')::boolean AND (v ->> 'pago')::boolean, v::text);
    v := public.cliente_cancelar_pacote(pg_temp.id('pc_aberto'));
    PERFORM pg_temp.ok('H3 o sem pagamento também cancela', (v ->> 'ok')::boolean AND NOT (v ->> 'pago')::boolean, v::text);
END $$;
RESET ROLE;
SELECT pg_temp.ok('H4 só o pago fica com devolução pendente',
    (SELECT reembolso_pendente FROM public.pacotes_contratados WHERE id = pg_temp.id('pc_pago'))
    AND NOT (SELECT reembolso_pendente FROM public.pacotes_contratados WHERE id = pg_temp.id('pc_aberto')));
SELECT pg_temp.ok('H5 o admin é avisado dos dois, e a devolução aparece no do pago',
    count(*) FILTER (WHERE titulo LIKE 'Pacote pago cancelado%' AND mensagem LIKE 'Cliente T09 cancelou%') = 1
    AND count(*) FILTER (WHERE titulo = 'Pacote cancelado pela cliente') = 1)
  FROM public.notificacoes WHERE user_id = pg_temp.id('adm') AND metadata ->> 'cliente_id' = pg_temp.id('cli')::text;
DO $$
DECLARE e TEXT; n INT; c public.pacotes_contratados;
BEGIN
    PERFORM pg_temp.como('adm');
    e := pg_temp.erro(format('UPDATE public.pacotes_contratados SET reembolso_pendente = false WHERE id = %L', pg_temp.id('pc_pago')));
    SELECT * INTO c FROM public.pacotes_contratados WHERE id = pg_temp.id('pc_pago');
    PERFORM pg_temp.ok('H6 o app não apaga a pendência direto na tabela', c.reembolso_pendente, e);
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_pago')));
    SELECT * INTO c FROM public.pacotes_contratados WHERE id = pg_temp.id('pc_pago');
    SELECT count(*) INTO n FROM public.contas WHERE metadata ->> 'pacote_contratado_id' = c.id::text
       AND categoria = 'estorno' AND tipo_conta = 'pagar' AND valor = 400 AND caixa_id = pg_temp.id('cx3');
    PERFORM pg_temp.ok('H7 registrar a devolução tira 400 do caixa e baixa a pendência',
        e IS NULL AND n = 1 AND NOT c.reembolso_pendente AND c.reembolsado_em IS NOT NULL, e);
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_pago')));
    PERFORM pg_temp.ok('H8 não dá para devolver duas vezes', e LIKE 'Este pacote não tem devolução pendente%', e);
END $$;
RESET ROLE;
-- Pago online: a devolução vem do Asaas.
DO $$
DECLARE v JSONB; e TEXT; c public.pacotes_contratados;
BEGIN
    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.pacotes_contratados SET pago = true, pago_online = true, pago_em = now(), forma_pagamento = 'pix' WHERE id = pg_temp.id('pc_online');
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    PERFORM pg_temp.como('cli');
    v := public.cliente_cancelar_pacote(pg_temp.id('pc_online'));
    PERFORM pg_temp.como('adm');
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_online')));
    PERFORM pg_temp.ok('H9 o pago online volta pelo Asaas, não pelo caixa', e LIKE 'O que falta devolver deste pacote foi pago online%', e);
    RESET ROLE;
    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.pacotes_contratados SET pago = false, pago_online = false, pago_em = NULL WHERE id = pg_temp.id('pc_online');
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    SELECT * INTO c FROM public.pacotes_contratados WHERE id = pg_temp.id('pc_online');
    PERFORM pg_temp.ok('H10 e o estorno do Asaas baixa a pendência', NOT c.reembolso_pendente AND c.reembolsado_em IS NOT NULL);
END $$;
RESET ROLE;
-- Parte online: a pendência só sai quando as duas partes voltaram.
CREATE FUNCTION pg_temp.pacote_entrada(p TEXT, p_valor NUMERIC) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, categoria, status_pagamento, data_vencimento, metadata)
    VALUES (pg_temp.id('c1'), 'Pacote', p_valor, 'receber', 'pacote', 'pago', public.fn_hoje_sp(),
            jsonb_build_object('pacote_contratado_id', pg_temp.id(p)));
$$;
CREATE FUNCTION pg_temp.asaas_devolve(p TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.pacotes_contratados SET pago = false, valor_pago_online = 0 WHERE id = pg_temp.id(p);
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, categoria, status_pagamento, data_vencimento, metadata)
    VALUES (pg_temp.id('c1'), 'Estorno online', 100, 'pagar', 'estorno', 'pago', public.fn_hoje_sp(),
            jsonb_build_object('pacote_contratado_id', pg_temp.id(p)));
END $$;
CREATE FUNCTION pg_temp.situacao(p TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
    SELECT (CASE WHEN pc.reembolso_pendente THEN 'pendente' ELSE 'em dia' END) || ' ' ||
           (SELECT SUM(CASE WHEN tipo_conta = 'pagar' THEN -valor ELSE valor END)::int FROM public.contas
             WHERE metadata ->> 'pacote_contratado_id' = pc.id::text)
      FROM public.pacotes_contratados pc WHERE pc.id = pg_temp.id(p);
$$;
DO $$
DECLARE k TEXT; e TEXT; v JSONB;
BEGIN
    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.pacotes_contratados SET valor_pago_online = 100 WHERE id IN (pg_temp.id('pc_sinal'), pg_temp.id('pc_misto1'), pg_temp.id('pc_misto2'));
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    FOREACH k IN ARRAY ARRAY['pc_sinal', 'pc_misto1', 'pc_misto2'] LOOP PERFORM pg_temp.pacote_entrada(k, 100); END LOOP;
    -- Os 300 que faltam entram pelo caminho normal.
    PERFORM pg_temp.como('adm');
    FOREACH k IN ARRAY ARRAY['pc_misto1', 'pc_misto2'] LOOP
        PERFORM public.receber_pacote(pg_temp.id(k), pg_temp.id('cx3'), '{"forma_pagamento": "dinheiro", "parcelas": 1}'::jsonb);
        PERFORM pg_temp.ok('H11a entram 300 no caixa', pg_temp.situacao(k) = 'em dia 400', pg_temp.situacao(k));
    END LOOP;
    PERFORM pg_temp.como('cli');
    FOREACH k IN ARRAY ARRAY['pc_sinal', 'pc_misto1', 'pc_misto2'] LOOP
        v := public.cliente_cancelar_pacote(pg_temp.id(k));
    END LOOP;

    PERFORM pg_temp.como('adm');
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_sinal')));
    PERFORM pg_temp.ok('H11 só com sinal online, o caixa não baixa a pendência',
        e LIKE 'O que falta devolver%' AND pg_temp.situacao('pc_sinal') = 'pendente 100', format('%s %s', e, pg_temp.situacao('pc_sinal')));
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_misto1')));
    PERFORM pg_temp.ok('H12 devolvido o do caixa, segue pendente o online',
        e IS NULL AND pg_temp.situacao('pc_misto1') = 'pendente 100', format('%s %s', e, pg_temp.situacao('pc_misto1')));
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_misto1')));
    PERFORM pg_temp.ok('H13 e o do caixa não sai duas vezes',
        e LIKE 'O que falta devolver%' AND pg_temp.situacao('pc_misto1') = 'pendente 100', e);
    RESET ROLE;
    PERFORM pg_temp.asaas_devolve('pc_sinal');
    PERFORM pg_temp.asaas_devolve('pc_misto1');
    PERFORM pg_temp.asaas_devolve('pc_misto2');
    PERFORM pg_temp.ok('H14 o estorno do Asaas baixa quando não falta mais nada',
        pg_temp.situacao('pc_sinal') = 'em dia 0' AND pg_temp.situacao('pc_misto1') = 'em dia 0',
        pg_temp.situacao('pc_sinal') || ', ' || pg_temp.situacao('pc_misto1'));
    PERFORM pg_temp.ok('H15 e não baixa enquanto falta a parte do caixa',
        pg_temp.situacao('pc_misto2') = 'pendente 300', pg_temp.situacao('pc_misto2'));
    PERFORM pg_temp.como('adm');
    e := pg_temp.erro(format('SELECT public.registrar_reembolso_pacote(%L)', pg_temp.id('pc_misto2')));
    PERFORM pg_temp.ok('H16 que sai no registro da clínica',
        e IS NULL AND pg_temp.situacao('pc_misto2') = 'em dia 0', format('%s %s', e, pg_temp.situacao('pc_misto2')));
END $$;
RESET ROLE;
SELECT pg_temp.ok('I1 sem login ninguém chama', NOT has_function_privilege('anon', f, 'EXECUTE'))
  FROM unnest(ARRAY['public.receber_atendimento(uuid,uuid,jsonb,boolean,text,uuid)',
                    'public.receber_pacote(uuid,uuid,jsonb,uuid,boolean,uuid)',
                    'public.registrar_reembolso_pacote(uuid)']) f;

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
