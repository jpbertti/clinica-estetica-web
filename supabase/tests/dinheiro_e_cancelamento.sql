-- ============================================================================
-- Testes: taxas de cartão e Pix (T-33), faturamento único (T-34), margem com o
-- recebido (T-35), devolução do cancelado (T-38, T-39) e desfazer sangria (T-67).
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/dinheiro_e_cancelamento.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO PUBLIC;

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda como a pessoa logada no app e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.como(p_quem TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v_erro TEXT;
BEGIN
    PERFORM set_config('request.jwt.claims',
        jsonb_build_object('sub', pg_temp.id(p_quem), 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_erro := SQLERRM;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v_erro;
END;
$$;
CREATE FUNCTION pg_temp.ag(p_k TEXT) RETURNS public.agendamentos LANGUAGE sql AS $$
    SELECT a FROM public.agendamentos a WHERE a.id = pg_temp.id(p_k);
$$;
CREATE FUNCTION pg_temp.receber(p_ag TEXT, p_valor NUMERIC, p_forma TEXT, p_parcelas INT DEFAULT 1) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como('adm', format('SELECT public.receber_atendimento(%L, %L, %L::jsonb)', pg_temp.id(p_ag), pg_temp.id('cx'),
        jsonb_build_object('valor_original', p_valor, 'valor_total', p_valor, 'desconto_valor', 0,
                           'forma_pagamento', p_forma, 'parcelas', p_parcelas)));
$$;
CREATE FUNCTION pg_temp.taxa(p_ag TEXT) RETURNS NUMERIC LANGUAGE sql AS $$
    SELECT sum(taxa_pagamento) FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id(p_ag)::text;
$$;
CREATE FUNCTION pg_temp.cancelar(p_quem TEXT, p_ag TEXT, p_devolver BOOLEAN) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_quem, format('SELECT public.cancelar_pela_equipe(%L, %L)', pg_temp.id(p_ag), p_devolver));
$$;
CREATE FUNCTION pg_temp.devolver(p_quem TEXT, p_ag TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_quem, format('SELECT public.registrar_reembolso_agendamento(%L)', pg_temp.id(p_ag)));
$$;
CREATE FUNCTION pg_temp.status(p_ag TEXT, p_status TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L WHERE id = %L', p_status, pg_temp.id(p_ag)));
$$;
-- O que uma conta de relatório devolve para o admin.
CREATE TEMP TABLE _j (k TEXT PRIMARY KEY, v JSONB);
GRANT ALL ON _j TO PUBLIC;
CREATE FUNCTION pg_temp.ler(p_k TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como('adm', format('INSERT INTO _j SELECT %L, x FROM (%s) q(x)', p_k, p_sql));
$$;

DO $$
DECLARE v UUID; i INT; v_cli UUID := gen_random_uuid();
BEGIN
    INSERT INTO _ctx SELECT 'c1', id FROM public.clinicas WHERE slug = 'bella-estetica';
    INSERT INTO _ctx SELECT 'c2', id FROM public.clinicas WHERE slug <> 'bella-estetica' ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 'adm', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c1') AND papel = 'admin' AND ativo ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 'adm2', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c2') AND papel = 'admin' AND ativo ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 'prof', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c1') AND papel = 'profissional' AND ativo ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 's1', id FROM public.servicos WHERE clinica_id = pg_temp.id('c1') AND ativo ORDER BY nome LIMIT 1;
    IF (SELECT count(*) FROM _ctx) <> 6 THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (pg_temp.id('adm'), pg_temp.id('adm2'), pg_temp.id('prof'));
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = pg_temp.id('prof') AND clinica_id = pg_temp.id('c1');

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', v_cli, 'authenticated', 'authenticated', 'cli@dinheiro.test', '',
            now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (v_cli, 'Cliente Dinheiro', 'cli@dinheiro.test', '11955550061', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (pg_temp.id('c1'), v_cli, 'servidor') ON CONFLICT DO NOTHING;
    INSERT INTO _ctx VALUES ('cli', v_cli);

    UPDATE public.configuracoes_clinica
       SET taxa_pix = 1, taxa_debito = 2, taxa_credito = 3.5, taxa_credito_parcelado = 5
     WHERE clinica_id = pg_temp.id('c1');
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id = pg_temp.id('c1') AND status = 'aberto';
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('adm'), 0, 'aberto') RETURNING id INTO v;
    INSERT INTO _ctx VALUES ('cx', v);

    -- Sem as travas de horário. O seed sai de cena: as contas do período são só as daqui.
    SET LOCAL session_replication_role = replica;
    DELETE FROM public.contas WHERE clinica_id = pg_temp.id('c1');
    DELETE FROM public.agendamentos WHERE clinica_id = pg_temp.id('c1');
    FOR i IN 1..12 LOOP
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
        VALUES (pg_temp.id('c1'), v_cli, pg_temp.id('prof'), pg_temp.id('s1'), now() - (i || ' hours')::interval,
                now() - interval '30 days', 200, 'confirmado') RETURNING id INTO v;
        INSERT INTO _ctx VALUES ('ag' || i, v);
    END LOOP;
    SET LOCAL session_replication_role = origin;
END $$;

-- ---------- T-33: taxas ----------
SELECT pg_temp.ok('T1 pix, débito, crédito à vista e parcelado gravam a taxa da clínica',
    pg_temp.receber('ag1', 200, 'pix') IS NULL AND pg_temp.receber('ag2', 200, 'cartao_debito') IS NULL
    AND pg_temp.receber('ag3', 200, 'cartao_credito') IS NULL AND pg_temp.receber('ag4', 200, 'cartao_credito', 3) IS NULL
    AND pg_temp.receber('ag5', 200, 'dinheiro') IS NULL);
SELECT pg_temp.ok('T2 1%, 2%, 3,5%, 5% e nada no dinheiro',
    pg_temp.taxa('ag1') = 2 AND pg_temp.taxa('ag2') = 4 AND pg_temp.taxa('ag3') = 7
    AND pg_temp.taxa('ag4') = 10 AND pg_temp.taxa('ag5') = 0,
    concat_ws(' ', pg_temp.taxa('ag1'), pg_temp.taxa('ag2'), pg_temp.taxa('ag3'), pg_temp.taxa('ag4'), pg_temp.taxa('ag5')));
UPDATE public.configuracoes_clinica SET taxa_pix = 9 WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.ok('T3 mudar a taxa não muda o que já entrou', pg_temp.taxa('ag1') = 2);
UPDATE public.configuracoes_clinica SET taxa_pix = 1 WHERE clinica_id = pg_temp.id('c1');
INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, forma_pagamento, metadata, taxa_pagamento)
VALUES (pg_temp.id('c1'), 'Link de pagamento', 50, 'receber', 'pago', 'link_pagamento', public.fn_hoje_sp(), now(), 'pix',
        jsonb_build_object('transacao_id', gen_random_uuid()), 33);
SELECT pg_temp.ok('T4 o que entra pelo Asaas fica sem a taxa da maquininha, mesmo que venha uma',
    (SELECT taxa_pagamento = 0 FROM public.contas WHERE clinica_id = pg_temp.id('c1') AND categoria = 'link_pagamento'));
SELECT pg_temp.ler('res', format('SELECT jsonb_object_agg(chave, mes) FROM public.financeiro_resultado(%L, %L)', pg_temp.id('c1'), public.fn_hoje_sp()));
SELECT pg_temp.ok('T5 o Resultado do mês traz a soma das taxas', (SELECT (v ->> 'taxas_pagamento')::numeric = 23 FROM _j WHERE k = 'res'),
    (SELECT v ->> 'taxas_pagamento' FROM _j WHERE k = 'res'));

-- ---------- T-34: um só faturamento ----------
SELECT pg_temp.ler('painel', format('SELECT public.painel_resumo(%L, %L, %L)', pg_temp.id('c1'), now() - interval '1 day', now() + interval '1 day'));
SELECT pg_temp.ler('fin', format('SELECT public.relatorio_financeiro_clinica(%L, %L, %L)', pg_temp.id('c1'), now() - interval '1 day', now() + interval '1 day'));
SELECT pg_temp.ok('F1 Painel, Relatórios e Resultado dão o mesmo total, com o link de valor livre',
    (SELECT (v ->> 'receita')::numeric FROM _j WHERE k = 'fin') = 1050
    AND (SELECT (v ->> 'procedimentos')::numeric + (v ->> 'produtos')::numeric + (v ->> 'pacotes')::numeric + (v ->> 'outras')::numeric
           FROM _j WHERE k = 'painel') = 1050
    AND (SELECT (v ->> 'receita_servicos')::numeric + (v ->> 'receita_pacotes')::numeric + (v ->> 'receita_produtos')::numeric
                + (v ->> 'receita_outras')::numeric FROM _j WHERE k = 'res') = 1050,
    (SELECT string_agg(v::text, ' ') FROM _j));

-- ---------- T-35: margem ----------
UPDATE public.agendamentos SET status = 'concluido' WHERE id IN (pg_temp.id('ag1'), pg_temp.id('ag2'), pg_temp.id('ag6'));
SELECT pg_temp.ler('margem', format('SELECT to_jsonb(m) FROM public.margem_procedimentos(%L, %L, %L) m', pg_temp.id('c1'),
    public.fn_hoje_sp() - 2, public.fn_hoje_sp()));
SELECT pg_temp.ok('M1 receita de R$ 600 com R$ 400 recebidos',
    (SELECT (v ->> 'receita')::numeric = 600 AND (v ->> 'recebido')::numeric = 400 FROM _j WHERE k = 'margem'),
    (SELECT v::text FROM _j WHERE k = 'margem'));

-- ---------- T-38: cancelar e devolver ----------
SELECT pg_temp.ok('C1 quem é de outra clínica não cancela, nem a cliente por aqui',
    pg_temp.cancelar('adm2', 'ag3', true) = public.msg('faltas.agendamento_nao_encontrado')
    AND pg_temp.cancelar('cli', 'ag3', true) = public.msg('faltas.agendamento_nao_encontrado')
    AND (pg_temp.ag('ag3')).status = 'confirmado');
SELECT pg_temp.ok('C2 a profissional cancela um pago e pede a devolução', pg_temp.cancelar('prof', 'ag3', true) IS NULL);
SELECT pg_temp.ok('C3 fica cancelado, com a devolução pendente',
    (pg_temp.ag('ag3')).status = 'cancelado' AND (pg_temp.ag('ag3')).reembolso_pendente);
SELECT pg_temp.ok('C4 cancelar de novo recusa', pg_temp.cancelar('adm', 'ag3', true) = public.msg('agendamento.ja_cancelado'));
SELECT pg_temp.ok('C5 sem devolver, ou sem pagamento: nada fica pendente',
    pg_temp.cancelar('adm', 'ag4', false) IS NULL AND pg_temp.cancelar('adm', 'ag7', true) IS NULL);
SELECT pg_temp.ok('C6 conferido', (pg_temp.ag('ag4')).status = 'cancelado' AND NOT (pg_temp.ag('ag4')).reembolso_pendente
    AND (pg_temp.ag('ag7')).status = 'cancelado' AND NOT (pg_temp.ag('ag7')).reembolso_pendente);
SELECT pg_temp.ok('C7 sem a permissão Caixa não registra a devolução', pg_temp.devolver('prof', 'ag3') = public.msg('pagamento.sem_permissao'));
SELECT pg_temp.ok('C8 sem nada a devolver, recusa', pg_temp.devolver('adm', 'ag4') = public.msg('agendamento.sem_devolucao')
    AND pg_temp.devolver('adm', 'ag1') = public.msg('agendamento.sem_devolucao'));
SELECT pg_temp.ok('C9 o admin registra a devolução', pg_temp.devolver('adm', 'ag3') IS NULL);
SELECT pg_temp.ok('C10 sai R$ 200 do caixa aberto, a pendência some e a cliente é avisada',
    (SELECT count(*) = 1 AND sum(valor) = 200 AND bool_and(caixa_id = pg_temp.id('cx') AND forma_pagamento = 'cartao_credito')
       FROM public.contas WHERE categoria = 'estorno' AND metadata ->> 'agendamento_id' = pg_temp.id('ag3')::text)
    AND NOT (pg_temp.ag('ag3')).reembolso_pendente AND (pg_temp.ag('ag3')).reembolsado_em IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cli') AND mensagem LIKE '%R$ 200,00%'));
SELECT pg_temp.ok('C11 duas vezes não devolve em dobro', pg_temp.devolver('adm', 'ag3') = public.msg('agendamento.sem_devolucao'));

-- Com taxa de cancelamento, só a parte a devolver.
SELECT pg_temp.receber('ag8', 200, 'dinheiro');
SELECT pg_temp.cancelar('adm', 'ag8', true);
INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora, taxa_valor, taxa_abatida, devolver, taxa_status)
VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('ag8'), 'cancelamento_tardio', now(), 60, 60, 140, 'quitada');
SELECT pg_temp.devolver('adm', 'ag8');
SELECT pg_temp.ok('C12 com taxa de R$ 60, devolve R$ 140',
    (SELECT sum(valor) = 140 FROM public.contas WHERE categoria = 'estorno' AND metadata ->> 'agendamento_id' = pg_temp.id('ag8')::text)
    AND NOT (pg_temp.ag('ag8')).reembolso_pendente);

-- Parte online (R$ 50) e parte no balcão (R$ 150).
SELECT set_config('app.pagamento_gateway', 'on', true);
UPDATE public.agendamentos SET pagamento_tipo = 'sinal', valor_pago = 50, valor_pago_online = 50, forma_pagamento = 'pix', data_pagamento = now()
 WHERE id = pg_temp.id('ag9');
SELECT set_config('app.pagamento_gateway', 'off', true);
SELECT pg_temp.ok('C13 o sinal online entra sem taxa', pg_temp.taxa('ag9') = 0);
SELECT pg_temp.receber('ag9', 200, 'dinheiro');
SELECT pg_temp.cancelar('adm', 'ag9', true);
SELECT pg_temp.ok('C14 devolve o que entrou no balcão', pg_temp.devolver('adm', 'ag9') IS NULL);
SELECT pg_temp.ok('C15 R$ 150 saem do caixa e a parte online continua pendente',
    (SELECT sum(valor) = 150 FROM public.contas WHERE categoria = 'estorno' AND metadata ->> 'agendamento_id' = pg_temp.id('ag9')::text)
    AND (pg_temp.ag('ag9')).reembolso_pendente,
    (SELECT string_agg(titulo || ' ' || valor, ', ') FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag9')::text));
SELECT pg_temp.ok('C16 o resto é pelo Asaas', pg_temp.devolver('adm', 'ag9') = public.msg('agendamento.devolucao_online'));

-- ---------- T-39: cancelado que volta ----------
SELECT pg_temp.ok('V1 devolvido não volta a valer', pg_temp.status('ag3', 'confirmado') = public.msg('agendamento.ja_devolvido')
    AND (pg_temp.ag('ag3')).status = 'cancelado');
SELECT pg_temp.receber('ag10', 200, 'dinheiro');
SELECT pg_temp.cancelar('adm', 'ag10', true);
SELECT pg_temp.ok('V2 com a devolução ainda pendente, pode voltar', pg_temp.status('ag10', 'confirmado') IS NULL);
SELECT pg_temp.ok('V3 continua pago e não há mais o que devolver',
    (pg_temp.ag('ag10')).status = 'confirmado' AND (pg_temp.ag('ag10')).pago AND NOT (pg_temp.ag('ag10')).reembolso_pendente);
SELECT pg_temp.como('adm', format('UPDATE public.agendamentos SET reembolsado_em = now() WHERE id = %L', pg_temp.id('ag10')));
SELECT pg_temp.ok('V4 o app não escreve a data da devolução', (pg_temp.ag('ag10')).reembolsado_em IS NULL);

-- ---------- T-67: sangria ----------
INSERT INTO _ctx VALUES ('sangria', gen_random_uuid());
SELECT pg_temp.ok('S1 a sangria entra pelo app', pg_temp.como('adm', format(
    'INSERT INTO public.contas (id, clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, caixa_id, criado_por, forma_pagamento)
     VALUES (%L, %L, ''Sangria: teste'', 500, ''pagar'', ''pago'', ''sangria'', now(), now(), %L, %L, ''dinheiro'')',
    pg_temp.id('sangria'), pg_temp.id('c1'), pg_temp.id('cx'), pg_temp.id('adm'))) IS NULL);
CREATE FUNCTION pg_temp.desfazer(p_quem TEXT, p_conta UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_quem, format('SELECT public.desfazer_sangria(%L)', p_conta));
$$;
SELECT pg_temp.ok('S2 só quem tem o Caixa, e só sangria',
    pg_temp.desfazer('prof', pg_temp.id('sangria')) = public.msg('caixa.sangria_nao_encontrada')
    AND pg_temp.desfazer('adm2', pg_temp.id('sangria')) = public.msg('caixa.sangria_nao_encontrada')
    AND pg_temp.desfazer('adm', (SELECT id FROM public.contas WHERE metadata ->> 'agendamento_id' = pg_temp.id('ag1')::text))
        = public.msg('caixa.sangria_nao_encontrada'));
SELECT pg_temp.ok('S3 desfaz com o caixa aberto', pg_temp.desfazer('adm', pg_temp.id('sangria')) IS NULL);
SELECT pg_temp.ok('S4 some do caixa e fica no histórico',
    NOT EXISTS (SELECT 1 FROM public.contas WHERE id = pg_temp.id('sangria'))
    AND EXISTS (SELECT 1 FROM public.financeiro_auditoria WHERE registro_id = pg_temp.id('sangria') AND acao = 'excluir'
                 AND usuario_id = pg_temp.id('adm') AND caixa_id = pg_temp.id('cx')));

-- Caixa fechado: a sangria fica, e o pagamento desfeito leva a taxa junto.
INSERT INTO public.contas (id, clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, caixa_id)
VALUES (pg_temp.id('sangria'), pg_temp.id('c1'), 'Sangria: teste', 10, 'pagar', 'pago', 'sangria', public.fn_hoje_sp(), now(), pg_temp.id('cx'));
UPDATE public.caixas SET status = 'fechado', fechado_em = now(), saldo_final_real = 0 WHERE id = pg_temp.id('cx');
SELECT pg_temp.ok('S5 com o caixa fechado, não desfaz', pg_temp.desfazer('adm', pg_temp.id('sangria')) = public.msg('caixa.fechado'));
SELECT pg_temp.cancelar('adm', 'ag5', true);
SELECT pg_temp.ok('C17 devolver pede um caixa aberto', pg_temp.devolver('adm', 'ag5') = public.msg('pagamento.caixa_fechado')
    AND (pg_temp.ag('ag5')).reembolso_pendente);
INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (pg_temp.id('c1'), pg_temp.id('adm'), 0, 'aberto');
SELECT pg_temp.como('adm', format('UPDATE public.agendamentos SET pago = false, caixa_id = NULL WHERE id = %L', pg_temp.id('ag2')));
SELECT pg_temp.ok('T6 pagamento desfeito depois do caixa fechado: a taxa volta',
    pg_temp.taxa('ag2') = 0 AND EXISTS (SELECT 1 FROM public.contas WHERE categoria = 'estorno' AND taxa_pagamento = -4
                                          AND metadata ->> 'agendamento_id' = pg_temp.id('ag2')::text));

-- Resultado (o erro desfaz tudo)
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
