-- ============================================================================
-- Item 14.3, PR A: link de pagamento avulso
-- ----------------------------------------------------------------------------
-- Criar (permissão, formas, validade, cliente, agendamento, produto, item
-- livre, total), a trava do conteúdo, a leitura pelo token sem login, a
-- confirmação (agendamento pago online, produto a entregar, receita do item
-- livre, valor a devolver), a entrega do produto, o estorno, o cancelamento e
-- o vencimento.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/link_pagamento.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, b BOOLEAN, t TEXT, j JSONB);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.anonimo() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
-- As mensagens esperadas, lidas pelo dono (o papel authenticated não lê a tabela).
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'link.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
-- Criar como o usuário atual, com o padrão do teste (Pix e cartão até 3x).
CREATE FUNCTION pg_temp.criar(p_cliente UUID, p_nome TEXT, p_itens JSONB, p_prof UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE sql AS $$
    SELECT public.criar_cobranca_avulsa(pg_temp.id('c1'), p_cliente, p_nome, NULL, p_prof, p_itens,
                                        true, true, 3, NULL, 'Obrigada!');
$$;
GRANT EXECUTE ON FUNCTION pg_temp.criar(UUID, TEXT, JSONB, UUID) TO authenticated, anon;
-- Transação do Asaas para o link (como a pagar-cobranca vai gravar).
CREATE FUNCTION pg_temp.tx(p_nome TEXT, p_cob UUID, p_valor NUMERIC, p_metodo TEXT DEFAULT 'pix')
RETURNS VOID LANGUAGE sql AS $$
    WITH t AS (
        INSERT INTO public.pagamentos_transacoes (clinica_id, cobranca_avulsa_id, gateway_payment_id,
                                                  metodo, tipo, valor, status)
        VALUES (pg_temp.id('c1'), p_cob, 'pay_link_' || p_nome, p_metodo, 'total', p_valor, 'pendente')
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM t;
$$;
CREATE FUNCTION pg_temp.item(p_cob UUID, p_tipo TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT id FROM public.cobranca_avulsa_itens WHERE cobranca_id = p_cob AND tipo = p_tipo ORDER BY ordem LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.item(UUID, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.lancado(p_categoria TEXT, p_chave TEXT, p_valor UUID) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(sum(valor), 0) FROM public.contas
     WHERE categoria = p_categoria AND metadata ->> p_chave = p_valor::text;
$$;
CREATE FUNCTION pg_temp.ag(p_id UUID) RETURNS public.agendamentos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.agendamentos WHERE id = p_id;
$$;
CREATE FUNCTION pg_temp.cob(p_id UUID) RETURNS public.cobrancas_avulsas LANGUAGE sql STABLE AS $$
    SELECT * FROM public.cobrancas_avulsas WHERE id = p_id;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; sA UUID; prod UUID; outra UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000143c1';
    cli2 UUID := '00000000-0000-4000-a000-0000000143c2';
    i INT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO outra FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL OR sA IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.link.pagamento@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Lia Link Teste"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.link.pagamento@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Bia Outra Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Lia Link Teste', 'cliente.link.pagamento@exemplo.com', '11955551431', 'cliente'),
           (cli2, 'Bia Outra Teste', 'cliente2.link.pagamento@exemplo.com', '11955551432', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo,
                                   telefone = EXCLUDED.telefone;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, cli2, 'proprio') ON CONFLICT DO NOTHING;

    ALTER TABLE public.produtos DISABLE TRIGGER trg_feature_produtos;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo, ativo)
    VALUES (c1, 'Sérum Teste Link', 60, 10, 0, true) RETURNING id INTO prod;
    ALTER TABLE public.produtos ENABLE TRIGGER trg_feature_produtos;

    -- A comissão de produto é a do vínculo da profissional (T-13).
    UPDATE public.profissional_clinicas SET permissoes = '{"vender_produtos": true}'::jsonb, comissao_produtos_percentual = 10
     WHERE clinica_id = c1 AND profissional_id = p1;

    PERFORM public.pagamento_salvar_segredos(c1, 'sandbox', 'chave-asaas-teste', 'token-webhook-teste', 'wh_teste');
    UPDATE public.pagamentos_config SET ativo = true, aceita_pix = true, aceita_cartao = true WHERE clinica_id = c1;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('sA', sA), ('cli', cli), ('cli2', cli2),
                            ('prod', prod), ('outra', outra);

    -- Agendamentos da cliente (R$ 150 cada), em dias e horas diferentes.
    --   ag1, ag2, ag3, ag4: pendentes; ag_pago: pago na clínica; ag_cli2: da outra cliente.
    FOR i IN 1..6 LOOP
        WITH a AS (
            INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                             status, valor_total)
            VALUES (c1, CASE WHEN i = 6 THEN cli2 ELSE cli END, p1, sA,
                    date_trunc('day', now()) + make_interval(days => 20 + i, hours => 13),
                    'pendente', 150)
            RETURNING id)
        INSERT INTO _ctx
        SELECT (ARRAY['ag1', 'ag2', 'ag3', 'ag4', 'ag_pago', 'ag_cli2'])[i], a.id FROM a;
    END LOOP;
    UPDATE public.agendamentos SET pago = true, valor_pago = 150, forma_pagamento = 'dinheiro'
     WHERE id = (SELECT v FROM _ctx WHERE k = 'ag_pago');
END $$;

-- ---------------------------------------------------------------------------
-- A. Criar
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A1 profissional sem a permissão Financeiro não cria link',
    pg_temp.erro($q$SELECT pg_temp.criar(NULL, 'Ana Avulsa', '[{"tipo":"livre","nome":"Taxa","valor_unitario":50}]')$q$)
      = pg_temp.texto('link.sem_permissao'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A2 sem item, não cria',
    pg_temp.erro($q$SELECT pg_temp.criar(NULL, 'Ana Avulsa', '[]')$q$) = pg_temp.texto('link.sem_itens'));
SELECT pg_temp.ok('A3 pessoa avulsa precisa de nome',
    pg_temp.erro($q$SELECT pg_temp.criar(NULL, 'A', '[{"tipo":"livre","nome":"Taxa","valor_unitario":50}]')$q$)
      = pg_temp.texto('link.nome_invalido'));
SELECT pg_temp.ok('A4 validade de 31 dias não vale',
    pg_temp.erro(format($q$SELECT public.criar_cobranca_avulsa(%L, NULL, 'Ana Avulsa', NULL, NULL,
        '[{"tipo":"livre","nome":"Taxa","valor_unitario":50}]', true, true, 1, public.fn_hoje_sp() + 31, NULL)$q$,
        pg_temp.id('c1'))) = pg_temp.texto('link.validade_invalida'));
SELECT pg_temp.ok('A5 sem Pix e sem cartão não vale',
    pg_temp.erro(format($q$SELECT public.criar_cobranca_avulsa(%L, NULL, 'Ana Avulsa', NULL, NULL,
        '[{"tipo":"livre","nome":"Taxa","valor_unitario":50}]', false, false, 1, NULL, NULL)$q$,
        pg_temp.id('c1'))) = pg_temp.texto('link.forma_invalida'));
SELECT pg_temp.ok('A6 total abaixo de R$ 5 não vale',
    pg_temp.erro($q$SELECT pg_temp.criar(NULL, 'Ana Avulsa', '[{"tipo":"livre","nome":"Taxa","valor_unitario":4.99}]')$q$)
      = pg_temp.texto('link.total_minimo'));
SELECT pg_temp.ok('A7 agendamento sem cliente cadastrada não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar(NULL, 'Ana Avulsa', '[{"tipo":"agendamento","id":"%s"}]')$q$,
        pg_temp.id('ag1'))) = pg_temp.texto('link.agendamento_sem_cliente'));
SELECT pg_temp.ok('A8 agendamento de outra cliente não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar(%L, NULL, '[{"tipo":"agendamento","id":"%s"}]')$q$,
        pg_temp.id('cli'), pg_temp.id('ag_cli2'))) = pg_temp.texto('link.agendamento_invalido'));
SELECT pg_temp.ok('A9 agendamento já pago não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar(%L, NULL, '[{"tipo":"agendamento","id":"%s"}]')$q$,
        pg_temp.id('cli'), pg_temp.id('ag_pago'))) = pg_temp.texto('link.agendamento_invalido'));
SELECT pg_temp.ok('A10 cliente de fora da clínica não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar(%L, NULL, '[{"tipo":"livre","nome":"Taxa","valor_unitario":50}]')$q$,
        pg_temp.id('a1'))) = pg_temp.texto('link.cliente_invalida'));

-- l1: cliente cadastrada, ag1 (150) + 2 sérum (60 cada, do catálogo) + taxa livre 30 = 300, profissional p1.
INSERT INTO _ctx SELECT 'l1', (pg_temp.criar(pg_temp.id('cli'), NULL,
    jsonb_build_array(jsonb_build_object('tipo', 'agendamento', 'id', pg_temp.id('ag1')),
                      jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 2),
                      jsonb_build_object('tipo', 'livre', 'nome', 'Taxa de remarcação', 'valor_unitario', 30)),
    pg_temp.id('p1')) ->> 'id')::uuid;
SELECT pg_temp.ok('A11 o link soma 300 no banco e pega nome e telefone do perfil',
    (SELECT total = 300 AND nome = 'Lia Link Teste' AND telefone = '11955551431' AND status = 'aberta'
            AND validade = public.fn_hoje_sp() + 7 AND parcelas_max = 3
       FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l1')));
SELECT pg_temp.ok('A12 os itens: agendamento pelo que falta, produto pelo preço do catálogo',
    (SELECT count(*) = 3
            AND bool_and(CASE tipo WHEN 'agendamento' THEN valor_total = 150 AND agendamento_id = pg_temp.id('ag1')
                                   WHEN 'produto' THEN valor_unitario = 60 AND quantidade = 2 AND valor_total = 120
                                   ELSE valor_total = 30 AND nome = 'Taxa de remarcação' END)
       FROM public.cobranca_avulsa_itens WHERE cobranca_id = pg_temp.id('l1')));
SELECT pg_temp.ok('A13 o mesmo agendamento não entra em outro link aberto',
    pg_temp.erro(format($q$SELECT pg_temp.criar(%L, NULL, '[{"tipo":"agendamento","id":"%s"}]')$q$,
        pg_temp.id('cli'), pg_temp.id('ag1'))) = pg_temp.texto('link.agendamento_repetido'));

-- l2: pessoa avulsa, item livre de 80, só Pix.
INSERT INTO _ctx SELECT 'l2', (public.criar_cobranca_avulsa(pg_temp.id('c1'), NULL, 'Carla  Sem Cadastro',
    '(11) 98888-7777', NULL, '[{"tipo":"livre","nome":"Avaliação","valor_unitario":80}]', true, false, 6,
    NULL, NULL) ->> 'id')::uuid;
SELECT pg_temp.ok('A14 pessoa avulsa: nome limpo, telefone só com dígitos, só Pix e à vista',
    (SELECT nome = 'Carla Sem Cadastro' AND telefone = '11988887777' AND cliente_id IS NULL
            AND aceita_pix AND NOT aceita_cartao AND parcelas_max = 1
       FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l2')));

-- ---------------------------------------------------------------------------
-- B. Escrita só pelas funções, conteúdo travado
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('B1 o app não grava direto no link',
    pg_temp.erro(format($q$UPDATE public.cobrancas_avulsas SET total = 1 WHERE id = %L$q$, pg_temp.id('l1'))) IS NOT NULL);
SELECT pg_temp.ok('B2 o app não apaga item',
    pg_temp.erro(format($q$DELETE FROM public.cobranca_avulsa_itens WHERE cobranca_id = %L$q$, pg_temp.id('l1'))) IS NOT NULL);
SELECT pg_temp.ok('B3 o admin lê o link',
    EXISTS (SELECT 1 FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l1')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B4 a profissional responsável lê o link dela, e não o de outra',
    EXISTS (SELECT 1 FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l1'))
    AND NOT EXISTS (SELECT 1 FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l2')));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('B5 a cliente não lê a tabela',
    NOT EXISTS (SELECT 1 FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l1')));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('B6 nem o dono muda o valor depois de criado',
    pg_temp.erro(format($q$UPDATE public.cobrancas_avulsas SET total = 1 WHERE id = %L$q$, pg_temp.id('l1')))
      = pg_temp.texto('link.alterado'));
SELECT pg_temp.ok('B7 nem o dono muda o valor do item',
    pg_temp.erro(format($q$UPDATE public.cobranca_avulsa_itens SET valor_total = 1 WHERE id = %L$q$,
        pg_temp.item(pg_temp.id('l1'), 'livre'))) = pg_temp.texto('link.alterado'));

-- ---------------------------------------------------------------------------
-- C. Pelo link, sem login
-- ---------------------------------------------------------------------------
INSERT INTO _ctx SELECT 'tok1', token FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l1');
SELECT pg_temp.anonimo();
INSERT INTO _ret (k, j) SELECT 'pub', public.cobranca_por_token(pg_temp.id('tok1'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C1 o link mostra o total, os 3 itens, o primeiro nome e as formas',
    (SELECT (j ->> 'total')::numeric = 300 AND jsonb_array_length(j -> 'itens') = 3
            AND j ->> 'primeiro_nome' = 'Lia' AND j ->> 'status' = 'aberta'
            AND (j ->> 'aceita_pix')::boolean AND (j ->> 'parcelas_max')::int = 3
       FROM _ret WHERE k = 'pub'));
SELECT pg_temp.ok('C2 o link não mostra telefone, ids nem a cliente',
    (SELECT NOT (j ? 'telefone') AND NOT (j ? 'cliente_id') AND NOT (j ? 'id') AND NOT (j -> 'itens' -> 0 ? 'agendamento_id')
       FROM _ret WHERE k = 'pub'));
SELECT pg_temp.ok('C3 token que não existe não devolve nada',
    public.cobranca_por_token(gen_random_uuid()) IS NULL);

-- ---------------------------------------------------------------------------
-- D. Confirmação
-- ---------------------------------------------------------------------------
SELECT pg_temp.tx('t1', pg_temp.id('l1'), 300);
INSERT INTO _ret (k, b) SELECT 'conf1', public.fn_pagamento_confirmar(pg_temp.id('t1'));
SELECT pg_temp.ok('D1 confirmar devolve true e o link fica pago com a transação',
    (SELECT b FROM _ret WHERE k = 'conf1')
    AND (pg_temp.cob(pg_temp.id('l1'))).status = 'paga'
    AND (pg_temp.cob(pg_temp.id('l1'))).transacao_id = pg_temp.id('t1'));
SELECT pg_temp.ok('D2 o agendamento fica pago online e confirmado',
    (SELECT pago AND valor_pago = 150 AND valor_pago_online = 150 AND status = 'confirmado'
            AND forma_pagamento = 'pix'
       FROM pg_temp.ag(pg_temp.id('ag1'))));
SELECT pg_temp.ok('D3 a receita do atendimento entra uma vez (150)',
    pg_temp.lancado('procedimento', 'agendamento_id', pg_temp.id('ag1')) = 150);
SELECT pg_temp.ok('D4 os produtos entram como venda (120) e o item livre como Link de pagamento (30)',
    pg_temp.lancado('venda_produto', 'cobranca_avulsa_id', pg_temp.id('l1')) = 120
    AND pg_temp.lancado('link_pagamento', 'cobranca_avulsa_id', pg_temp.id('l1')) = 30);
SELECT pg_temp.ok('D5 todos os itens ficam pagos e nada a devolver',
    (SELECT bool_and(valor_pago = valor_total) FROM public.cobranca_avulsa_itens WHERE cobranca_id = pg_temp.id('l1'))
    AND (SELECT (aplicacao ->> 'devolver')::numeric = 0 FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t1')));
SELECT pg_temp.ok('D6 o admin recebe a notificação do link pago',
    EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('a1') AND tipo = 'link_pagamento'
                                                AND metadata ->> 'cobrancaId' = pg_temp.id('l1')::text));
INSERT INTO _ret (k, b) SELECT 'conf1b', public.fn_pagamento_confirmar(pg_temp.id('t1'));
SELECT pg_temp.ok('D7 confirmar de novo não lança outra vez',
    (SELECT b FROM _ret WHERE k = 'conf1b')
    AND pg_temp.lancado('link_pagamento', 'cobranca_avulsa_id', pg_temp.id('l1')) = 30
    AND pg_temp.lancado('procedimento', 'agendamento_id', pg_temp.id('ag1')) = 150);

SELECT pg_temp.tx('t1_dobro', pg_temp.id('l1'), 300, 'cartao_credito');
INSERT INTO _ret (k, b) SELECT 'conf_dobro', public.fn_pagamento_confirmar(pg_temp.id('t1_dobro'));
SELECT pg_temp.ok('D8 segundo pagamento do mesmo link fica todo para devolver',
    NOT (SELECT b FROM _ret WHERE k = 'conf_dobro')
    AND (SELECT (aplicacao ->> 'devolver')::numeric = 300 AND mensagem LIKE '%já estava pago%'
           FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t1_dobro'))
    AND pg_temp.lancado('link_pagamento', 'cobranca_avulsa_id', pg_temp.id('l1')) = 30);

-- l3: ag2 + ag3 (300). ag2 é pago na clínica antes do Pix: só ag3 é aplicado.
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'l3', (pg_temp.criar(pg_temp.id('cli'), NULL,
    jsonb_build_array(jsonb_build_object('tipo', 'agendamento', 'id', pg_temp.id('ag2')),
                      jsonb_build_object('tipo', 'agendamento', 'id', pg_temp.id('ag3')))) ->> 'id')::uuid;
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.agendamentos SET pago = true, valor_pago = 150, forma_pagamento = 'dinheiro'
 WHERE id = pg_temp.id('ag2');
SELECT pg_temp.tx('t3', pg_temp.id('l3'), 300);
INSERT INTO _ret (k, b) SELECT 'conf3', public.fn_pagamento_confirmar(pg_temp.id('t3'));
SELECT pg_temp.ok('D9 agendamento pago na clínica antes: a parte dele fica para devolver, o outro é pago',
    (SELECT b FROM _ret WHERE k = 'conf3')
    AND (SELECT (aplicacao ->> 'devolver')::numeric = 150 AND mensagem LIKE '%Valor a devolver: R$ 150,00%'
           FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t3'))
    AND (pg_temp.ag(pg_temp.id('ag3'))).pago
    AND (pg_temp.ag(pg_temp.id('ag2'))).valor_pago_online IS DISTINCT FROM 150
    AND (SELECT valor_pago = 0 FROM public.cobranca_avulsa_itens
          WHERE cobranca_id = pg_temp.id('l3') AND agendamento_id = pg_temp.id('ag2')));

-- l4: cancelado antes do pagamento chegar.
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'l4', (pg_temp.criar(NULL, 'Dora Cancelada',
    '[{"tipo":"livre","nome":"Taxa","valor_unitario":40}]') ->> 'id')::uuid;
SELECT public.cancelar_cobranca_avulsa(pg_temp.id('l4'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D10 cancelar deixa o link cancelado, com quem e quando',
    (SELECT status = 'cancelada' AND cancelado_por = pg_temp.id('a1') AND cancelado_em IS NOT NULL
       FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l4')));
SELECT pg_temp.tx('t4', pg_temp.id('l4'), 40);
INSERT INTO _ret (k, b) SELECT 'conf4', public.fn_pagamento_confirmar(pg_temp.id('t4'));
SELECT pg_temp.ok('D11 pagamento de link cancelado fica todo para devolver e não lança receita',
    NOT (SELECT b FROM _ret WHERE k = 'conf4')
    AND (pg_temp.cob(pg_temp.id('l4'))).status = 'cancelada'
    AND pg_temp.lancado('link_pagamento', 'cobranca_avulsa_id', pg_temp.id('l4')) = 0);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D12 link pago não se cancela',
    pg_temp.erro(format($q$SELECT public.cancelar_cobranca_avulsa(%L)$q$, pg_temp.id('l1')))
      = pg_temp.texto('link.nao_cancela'));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('D13 a profissional sem Financeiro não cancela',
    pg_temp.erro(format($q$SELECT public.cancelar_cobranca_avulsa(%L)$q$, pg_temp.id('l2')))
      = pg_temp.texto('link.sem_permissao'));

-- ---------------------------------------------------------------------------
-- E. Entrega do produto
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'l5', (pg_temp.criar(NULL, 'Eva Sem Pagar',
    jsonb_build_array(jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod')))) ->> 'id')::uuid;
SELECT pg_temp.ok('E1 produto de link não pago não é entregue',
    pg_temp.erro(format($q$SELECT public.entregar_produto_cobranca(%L)$q$, pg_temp.item(pg_temp.id('l5'), 'produto')))
      = pg_temp.texto('link.entrega_indisponivel'));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('E2 quem não é da equipe não entrega',
    pg_temp.erro(format($q$SELECT public.entregar_produto_cobranca(%L)$q$, pg_temp.item(pg_temp.id('l1'), 'produto')))
      = pg_temp.texto('link.nao_encontrado'));
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'venda1', public.entregar_produto_cobranca(pg_temp.item(pg_temp.id('l1'), 'produto'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('E3 a entrega cria a venda sem caixa, já paga, com a comissão da responsável (10% de 120)',
    (SELECT caixa_id IS NULL AND valor_pago_antes = 120 AND valor_total = 120 AND quantidade = 2
            AND profissional_id = pg_temp.id('p1') AND valor_comissao_bruta = 12 AND cliente_id = pg_temp.id('cli')
       FROM public.vendas_produtos WHERE id = pg_temp.id('venda1')));
SELECT pg_temp.ok('E4 o estoque baixa 2 e a venda não lança receita de novo',
    (SELECT estoque_atual = 8 FROM public.produtos WHERE id = pg_temp.id('prod'))
    AND pg_temp.lancado('venda_produto', 'venda_id', pg_temp.id('venda1')) = 0);
SELECT pg_temp.ok('E5 o item fica entregue',
    (SELECT entregue_em IS NOT NULL AND entregue_por = pg_temp.id('p1') AND venda_id = pg_temp.id('venda1')
       FROM public.cobranca_avulsa_itens WHERE id = pg_temp.item(pg_temp.id('l1'), 'produto')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E6 não entrega duas vezes',
    pg_temp.erro(format($q$SELECT public.entregar_produto_cobranca(%L)$q$, pg_temp.item(pg_temp.id('l1'), 'produto')))
      = pg_temp.texto('link.ja_entregue'));
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- F. Estorno
-- ---------------------------------------------------------------------------
INSERT INTO _ret (k, b) SELECT 'est1', public.fn_pagamento_estornar(pg_temp.id('t1'));
SELECT pg_temp.ok('F1 o estorno deixa o link estornado',
    (SELECT b FROM _ret WHERE k = 'est1') AND (pg_temp.cob(pg_temp.id('l1'))).status = 'estornada');
SELECT pg_temp.ok('F2 o agendamento volta a não pago e pendente, com a saída de 150',
    (SELECT NOT pago AND COALESCE(valor_pago, 0) = 0 AND COALESCE(valor_pago_online, 0) = 0 AND status = 'pendente'
       FROM pg_temp.ag(pg_temp.id('ag1')))
    AND pg_temp.lancado('estorno', 'agendamento_id', pg_temp.id('ag1')) = 150);
SELECT pg_temp.ok('F3 saídas dos produtos (120) e do item livre (30)',
    (SELECT COALESCE(sum(valor), 0) FROM public.contas
      WHERE categoria = 'estorno' AND metadata ->> 'transacao_id' = pg_temp.id('t1')::text) = 300);
SELECT pg_temp.ok('F4 produto já entregue: a transação avisa para cobrar na clínica',
    (SELECT mensagem LIKE '%Cobrar R$ 120,00 na clínica%' FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t1')));
INSERT INTO _ret (k, b) SELECT 'est1b', public.fn_pagamento_estornar(pg_temp.id('t1'));
SELECT pg_temp.ok('F5 estornar de novo não lança outra saída',
    NOT (SELECT b FROM _ret WHERE k = 'est1b')
    AND (SELECT COALESCE(sum(valor), 0) FROM public.contas
          WHERE categoria = 'estorno' AND metadata ->> 'transacao_id' = pg_temp.id('t1')::text) = 300);
INSERT INTO _ret (k, b) SELECT 'est_dobro', public.fn_pagamento_estornar(pg_temp.id('t1_dobro'));
SELECT pg_temp.ok('F6 estornar o pagamento que era todo para devolver não lança saída',
    NOT EXISTS (SELECT 1 FROM public.contas
                 WHERE categoria = 'estorno' AND metadata ->> 'transacao_id' = pg_temp.id('t1_dobro')::text));

-- ---------------------------------------------------------------------------
-- G. Vencimento
-- ---------------------------------------------------------------------------
-- l6 vence: a validade é posta no passado só para o teste (gatilho desligado).
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'l6', (pg_temp.criar(NULL, 'Gil Vencida',
    '[{"tipo":"livre","nome":"Taxa","valor_unitario":20}]') ->> 'id')::uuid;
RESET ROLE;
SELECT pg_temp.dono();
ALTER TABLE public.cobrancas_avulsas DISABLE TRIGGER trg_cobrancas_avulsas_trava;
UPDATE public.cobrancas_avulsas SET validade = public.fn_hoje_sp() - 1 WHERE id = pg_temp.id('l6');
ALTER TABLE public.cobrancas_avulsas ENABLE TRIGGER trg_cobrancas_avulsas_trava;
INSERT INTO _ctx SELECT 'tok6', token FROM public.cobrancas_avulsas WHERE id = pg_temp.id('l6');
SELECT pg_temp.ok('G1 o link mostra vencida antes do cron',
    public.cobranca_por_token(pg_temp.id('tok6')) ->> 'status' = 'vencida');
SELECT public.fn_vencer_cobrancas_avulsas();
SELECT pg_temp.ok('G2 o cron marca vencida e não mexe no link aberto e válido',
    (pg_temp.cob(pg_temp.id('l6'))).status = 'vencida'
    AND (pg_temp.cob(pg_temp.id('l2'))).status = 'aberta');
SELECT pg_temp.tx('t6', pg_temp.id('l6'), 20);
INSERT INTO _ret (k, b) SELECT 'conf6', public.fn_pagamento_confirmar(pg_temp.id('t6'));
SELECT pg_temp.ok('G3 o Pix pago depois de vencer ainda vale (o dinheiro entrou)',
    (SELECT b FROM _ret WHERE k = 'conf6') AND (pg_temp.cob(pg_temp.id('l6'))).status = 'paga'
    AND pg_temp.lancado('link_pagamento', 'cobranca_avulsa_id', pg_temp.id('l6')) = 20);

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
