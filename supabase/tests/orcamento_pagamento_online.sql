-- ============================================================================
-- Etapa 6, item 11.2, PR C1: pagamento online do orçamento
-- ----------------------------------------------------------------------------
-- O sinal ou o total pagos online: o contrato nasce na confirmação, o valor
-- abate primeiro o plano e depois os produtos, o produto pago entra no
-- financeiro na hora e sai na entrega sem cobrar de novo, o restante do
-- plano é recebido na clínica, o excesso e o orçamento cancelado ficam para
-- devolver, e o estorno desfaz o que foi aplicado.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/orcamento_pagamento_online.sql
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

-- Retornos de função guardados para conferir na instrução seguinte.
CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, b BOOLEAN, t TEXT);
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
CREATE FUNCTION pg_temp.token(p_orc UUID) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT token FROM public.orcamentos WHERE id = p_orc;
$$;
CREATE FUNCTION pg_temp.produto_item(p_orc UUID) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT id FROM public.orcamento_itens WHERE orcamento_id = p_orc AND tipo = 'produto' ORDER BY ordem LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.produto_item(UUID) TO authenticated, anon;
-- Transação do Asaas para o orçamento (como o process-payment grava).
CREATE FUNCTION pg_temp.tx(p_nome TEXT, p_orc UUID, p_tipo TEXT, p_valor NUMERIC,
                           p_metodo TEXT DEFAULT 'pix') RETURNS VOID LANGUAGE sql AS $$
    WITH t AS (
        INSERT INTO public.pagamentos_transacoes (clinica_id, orcamento_id, cliente_id, gateway_payment_id,
                                                  metodo, tipo, valor, status)
        VALUES (pg_temp.id('c1'), p_orc, pg_temp.id('cli'), 'pay_orc_' || p_nome, p_metodo, p_tipo, p_valor, 'pendente')
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM t;
$$;
-- Contrato do orçamento.
CREATE FUNCTION pg_temp.contrato(p_orc UUID) RETURNS public.pacotes_contratados LANGUAGE sql STABLE AS $$
    SELECT pc.* FROM public.pacotes_contratados pc
      JOIN public.orcamentos o ON o.pacote_contratado_id = pc.id
     WHERE o.id = p_orc;
$$;
-- Soma no financeiro (estorno conta negativo), por chave do metadata.
CREATE FUNCTION pg_temp.lancado(p_categoria TEXT, p_chave TEXT, p_valor UUID) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(sum(valor), 0) FROM public.contas
     WHERE categoria = p_categoria AND metadata ->> p_chave = p_valor::text;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; sA UUID; prod UUID;
    cli UUID := '00000000-0000-4000-a000-0000000113c1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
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
            'cliente.orcamento.online@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Rita Online Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Rita Online Teste', 'cliente.orcamento.online@exemplo.com', '11955551131', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio') ON CONFLICT DO NOTHING;

    ALTER TABLE public.produtos DISABLE TRIGGER trg_feature_produtos;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo, ativo)
    VALUES (c1, 'Hidratante Teste Online', 100, 10, 0, true) RETURNING id INTO prod;
    ALTER TABLE public.produtos ENABLE TRIGGER trg_feature_produtos;

    UPDATE public.profissional_clinicas SET permissoes = '{"vender_produtos": true}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p1;

    PERFORM public.pagamento_salvar_segredos(c1, 'sandbox', 'chave-asaas-teste', 'token-webhook-teste', 'wh_teste');
    UPDATE public.pagamentos_config SET ativo = true, aceita_pix = true, aceita_cartao = true WHERE clinica_id = c1;

    -- Começa com o caixa fechado.
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id = c1 AND status = 'aberto';

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('sA', sA), ('cli', cli), ('prod', prod);
END $$;

-- Orçamentos de p1 (sem desconto): 2 sessões do serviço A a R$ 200 e 1
-- hidratante a R$ 100, total 500.
--   o_sinal:  sinal de 30% (150), paga o sinal online;
--   o_total:  sem sinal, paga tudo online;
--   o_parte:  1 sessão a 100 e 1 hidratante a 100, sinal de 75% (150): o
--             sinal quita o plano e paga metade do produto;
--   o_clin:   aprovado para pagar na clínica;
--   o_canc:   aprovado online e cancelado antes do pagamento;
--   o_off:    responder online com a clínica sem pagamento online.
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx
SELECT k, public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL,
    jsonb_build_array(
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 2, 'valor_unitario', 200),
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 1, 'valor_unitario', 100)),
    NULL, 0, NULL, s, NULL, NULL)
  FROM (VALUES ('o_sinal', 30), ('o_total', NULL), ('o_clin', NULL), ('o_canc', NULL), ('o_off', NULL)) v(k, s);
INSERT INTO _ctx
SELECT 'o_parte', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL,
    jsonb_build_array(
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 1, 'valor_unitario', 100),
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 1, 'valor_unitario', 100)),
    NULL, 0, NULL, 75, NULL, NULL);
SELECT public.enviar_orcamento(pg_temp.id(k))
  FROM unnest(ARRAY['o_sinal', 'o_total', 'o_parte', 'o_clin', 'o_canc', 'o_off']) k;
RESET ROLE;
SELECT pg_temp.dono();
INSERT INTO _ctx SELECT 'tok_' || k, pg_temp.token(pg_temp.id(k))
  FROM unnest(ARRAY['o_sinal', 'o_total', 'o_parte', 'o_clin', 'o_canc', 'o_off']) k;

-- ---------------------------------------------------------------------------
-- A. Aprovar para pagar online
-- ---------------------------------------------------------------------------
UPDATE public.pagamentos_config SET ativo = false WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('A1 sem o pagamento online da clínica, "pagar online" é recusado',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Rita Online Teste', 'online')$q$,
                        pg_temp.id('tok_o_off')))
        = 'Esta clínica não recebe pagamento online. Escolha pagar na clínica.');
SELECT pg_temp.ok('A2 o link avisa que a clínica não recebe online',
    (public.orcamento_por_token(pg_temp.id('tok_o_off')) ->> 'pagamento_online')::boolean = false);
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.pagamentos_config SET ativo = true WHERE clinica_id = pg_temp.id('c1');

SELECT pg_temp.anonimo();
INSERT INTO _ret SELECT k, NULL,
       public.responder_orcamento(pg_temp.id('tok_' || k), true, 'Rita Online Teste', e)
  FROM (VALUES ('o_sinal', 'online'), ('o_total', 'online'), ('o_parte', 'online'),
               ('o_clin', 'clinica'), ('o_canc', 'online')) v(k, e);
SELECT pg_temp.ok('A3 com a clínica recebendo online, o link mostra pagamento online e nada pago',
    (public.orcamento_por_token(pg_temp.id('tok_o_sinal')) ->> 'pagamento_online')::boolean
    AND (public.orcamento_por_token(pg_temp.id('tok_o_sinal')) ->> 'valor_pago_online')::numeric = 0
    AND NOT (public.orcamento_por_token(pg_temp.id('tok_o_sinal')) ->> 'sou_a_cliente')::boolean);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('A4 aguardando pagamento (online) e aprovado (na clínica)',
    (SELECT bool_and(t = CASE WHEN k = 'o_clin' THEN 'aprovado' ELSE 'aguardando_pagamento' END) FROM _ret));

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('A5 logada, a cliente se reconhece no link',
    (public.orcamento_por_token(pg_temp.id('tok_o_sinal')) ->> 'sou_a_cliente')::boolean);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT public.cancelar_orcamento(pg_temp.id('o_canc'));
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- B. Transações
-- ---------------------------------------------------------------------------
SELECT pg_temp.tx('t_sinal', pg_temp.id('o_sinal'), 'sinal', 150);
SELECT pg_temp.ok('B1 só um Pix pendente por orçamento',
    pg_temp.erro(format($q$INSERT INTO public.pagamentos_transacoes (clinica_id, orcamento_id, metodo, valor, status)
                           VALUES (%L, %L, 'pix', 150, 'pendente')$q$, pg_temp.id('c1'), pg_temp.id('o_sinal')))
        LIKE '%uq_pgtx_orcamento_um_pix_pendente%');
SELECT pg_temp.ok('B2 a transação não aponta para orçamento e pacote ao mesmo tempo',
    pg_temp.erro(format($q$INSERT INTO public.pagamentos_transacoes (clinica_id, orcamento_id, pacote_contratado_id, metodo, valor)
                           VALUES (%L, %L, (SELECT id FROM public.pacotes_contratados LIMIT 1), 'cartao_credito', 1)$q$,
                        pg_temp.id('c1'), pg_temp.id('o_sinal')))
        LIKE '%chk_pgtx_um_alvo%');

-- ---------------------------------------------------------------------------
-- C. Sinal online (abate o plano)
-- ---------------------------------------------------------------------------
INSERT INTO _ret SELECT 'conf_sinal', public.fn_pagamento_confirmar(pg_temp.id('t_sinal'));
SELECT pg_temp.ok('C1 confirmar o sinal devolve true', (SELECT b FROM _ret WHERE k = 'conf_sinal'));
SELECT pg_temp.ok('C2 o orçamento fica aprovado, com 150 pago online e o contrato online',
    (SELECT status = 'aprovado' AND valor_pago_online = 150 AND pacote_contratado_id IS NOT NULL
       FROM public.orcamentos WHERE id = pg_temp.id('o_sinal'))
    AND (SELECT pagamento_escolha = 'online' FROM pg_temp.contrato(pg_temp.id('o_sinal'))));
SELECT pg_temp.ok('C3 o contrato de 400 não fica pago: 150 pagos online',
    (SELECT NOT pago AND NOT pago_online AND valor_pago = 400 AND valor_pago_online = 150
       FROM pg_temp.contrato(pg_temp.id('o_sinal'))));
SELECT pg_temp.ok('C4 o sinal entra no financeiro na hora, no pacote',
    pg_temp.lancado('pacote', 'pacote_contratado_id', (pg_temp.contrato(pg_temp.id('o_sinal'))).id) = 150);
SELECT pg_temp.ok('C5 o produto não recebe nada do sinal',
    (SELECT valor_pago_online = 0 FROM public.orcamento_itens WHERE id = pg_temp.produto_item(pg_temp.id('o_sinal'))));
SELECT pg_temp.ok('C6 a transação guarda o que foi aplicado',
    (SELECT (aplicacao ->> 'plano')::numeric = 150 AND (aplicacao ->> 'devolver')::numeric = 0
       FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t_sinal')));
SELECT pg_temp.ok('C7 a responsável é avisada do pagamento',
    EXISTS (SELECT 1 FROM public.notificacoes
             WHERE user_id = pg_temp.id('p1') AND titulo = 'Pagamento do orçamento confirmado'
               AND metadata ->> 'orcamentoId' = pg_temp.id('o_sinal')::text));

INSERT INTO _ret SELECT 'conf_sinal2', public.fn_pagamento_confirmar(pg_temp.id('t_sinal'));
SELECT pg_temp.ok('C8 confirmar de novo devolve true e não lança outra vez',
    (SELECT b FROM _ret WHERE k = 'conf_sinal2')
    AND pg_temp.lancado('pacote', 'pacote_contratado_id', (pg_temp.contrato(pg_temp.id('o_sinal'))).id) = 150
    AND (SELECT valor_pago_online = 150 FROM public.orcamentos WHERE id = pg_temp.id('o_sinal')));
SELECT pg_temp.ok('C9 a trava fica desligada depois da confirmação', NOT public.fn_pagamento_pelo_gateway());

INSERT INTO _ctx SELECT 'k_sinal', (pg_temp.contrato(pg_temp.id('o_sinal'))).id;
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C10 o admin não muda o valor pago online do contrato',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET valor_pago_online = 0 WHERE id = %L$q$,
                        pg_temp.id('k_sinal'))) LIKE 'O pagamento online só é registrado pelo servidor%');
SELECT pg_temp.ok('C11 o admin não baixa o preço do contrato abaixo do sinal pago',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET valor_pago = 100 WHERE id = %L$q$,
                        pg_temp.id('k_sinal'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('C12 o admin recebe o restante na clínica',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados
                             SET pago = true, pago_em = now(), forma_pagamento = 'dinheiro', valor_pago = 400
                           WHERE id = %L$q$, pg_temp.id('k_sinal'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C13 o financeiro recebe só o restante (250): 400 no total do pacote',
    pg_temp.lancado('pacote', 'pacote_contratado_id', pg_temp.id('k_sinal')) = 400
    AND (SELECT count(*) = 2 FROM public.contas
          WHERE categoria = 'pacote' AND metadata ->> 'pacote_contratado_id' = pg_temp.id('k_sinal')::text));

-- ---------------------------------------------------------------------------
-- D. Total online (plano e produto)
-- ---------------------------------------------------------------------------
SELECT pg_temp.tx('t_total', pg_temp.id('o_total'), 'total', 500, 'cartao_credito');
INSERT INTO _ret SELECT 'conf_total', public.fn_pagamento_confirmar(pg_temp.id('t_total'));
SELECT pg_temp.ok('D1 o total pago online quita o contrato (pago e pago online)',
    (SELECT b FROM _ret WHERE k = 'conf_total')
    AND (SELECT pago AND pago_online AND valor_pago_online = 400 AND forma_pagamento = 'cartao_credito'
           FROM pg_temp.contrato(pg_temp.id('o_total'))));
INSERT INTO _ctx SELECT 'k_total', (pg_temp.contrato(pg_temp.id('o_total'))).id;
INSERT INTO _ctx SELECT 'i_total', pg_temp.produto_item(pg_temp.id('o_total'));
SELECT pg_temp.ok('D2 o plano entra uma vez no financeiro (400)',
    pg_temp.lancado('pacote', 'pacote_contratado_id', pg_temp.id('k_total')) = 400);
SELECT pg_temp.ok('D3 o produto fica pago online e entra no financeiro na confirmação (100)',
    (SELECT valor_pago_online = 100 FROM public.orcamento_itens WHERE id = pg_temp.id('i_total'))
    AND pg_temp.lancado('venda_produto', 'orcamento_id', pg_temp.id('o_total')) = 100);

-- Segundo pagamento do mesmo orçamento (Pix e cartão pagos): tudo a devolver.
SELECT pg_temp.tx('t_dobro', pg_temp.id('o_total'), 'total', 500);
INSERT INTO _ret SELECT 'conf_dobro', public.fn_pagamento_confirmar(pg_temp.id('t_dobro'));
SELECT pg_temp.ok('D4 pagamento a mais devolve false e fica para devolver, sem lançar nada',
    NOT (SELECT b FROM _ret WHERE k = 'conf_dobro')
    AND (SELECT mensagem LIKE '%Valor a devolver: R$ 500,00%' AND (aplicacao ->> 'devolver')::numeric = 500
           FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t_dobro'))
    AND pg_temp.lancado('venda_produto', 'orcamento_id', pg_temp.id('o_total')) = 100
    AND (SELECT valor_pago_online = 500 FROM public.orcamentos WHERE id = pg_temp.id('o_total')));

-- Entrega do produto pago: com o caixa fechado e sem forma de pagamento.
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'v_total', public.entregar_produto_orcamento(pg_temp.id('i_total'), NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D5 o produto pago sai sem caixa, na forma do pagamento online, com a comissão',
    (SELECT caixa_id IS NULL AND valor_pago_antes = 100 AND valor_total = 100 AND forma_pagamento = 'cartao_credito'
            AND profissional_id = pg_temp.id('p1')
       FROM public.vendas_produtos WHERE id = pg_temp.id('v_total')));
SELECT pg_temp.ok('D6 a entrega não lança outra entrada e baixa o estoque',
    pg_temp.lancado('venda_produto', 'venda_id', pg_temp.id('v_total')) = 0
    AND (SELECT estoque_atual = 9 FROM public.produtos WHERE id = pg_temp.id('prod')));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.erro(format($q$UPDATE public.vendas_produtos SET valor_pago_antes = 0 WHERE id = %L$q$, pg_temp.id('v_total')));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D7 o app não muda o valor pago antes da venda',
    (SELECT valor_pago_antes = 100 FROM public.vendas_produtos WHERE id = pg_temp.id('v_total')));

-- ---------------------------------------------------------------------------
-- E. Sinal maior que o plano: a sobra paga parte do produto
-- ---------------------------------------------------------------------------
SELECT pg_temp.tx('t_parte', pg_temp.id('o_parte'), 'sinal', 150);
INSERT INTO _ret SELECT 'conf_parte', public.fn_pagamento_confirmar(pg_temp.id('t_parte'));
INSERT INTO _ctx SELECT 'i_parte', pg_temp.produto_item(pg_temp.id('o_parte'));
SELECT pg_temp.ok('E1 o sinal quita o plano (100) e paga 50 do produto',
    (SELECT b FROM _ret WHERE k = 'conf_parte')
    AND (SELECT pago AND pago_online AND valor_pago_online = 100 FROM pg_temp.contrato(pg_temp.id('o_parte')))
    AND (SELECT valor_pago_online = 50 FROM public.orcamento_itens WHERE id = pg_temp.id('i_parte'))
    AND pg_temp.lancado('venda_produto', 'orcamento_id', pg_temp.id('o_parte')) = 50);

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E2 o produto pago em parte pede o caixa aberto',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('i_parte'), 'pix'))
        = 'Abra o caixa antes de entregar o produto.');
SELECT pg_temp.ok('E3 e a forma de pagamento do restante',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, NULL)', pg_temp.id('i_parte')))
        = 'Escolha a forma de pagamento.');
RESET ROLE;
SELECT pg_temp.dono();

INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
VALUES (pg_temp.id('c1'), pg_temp.id('a1'), 0, 'aberto');

SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'v_parte', public.entregar_produto_orcamento(pg_temp.id('i_parte'), 'dinheiro');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('E4 a entrega cobra só o restante (50) no caixa',
    (SELECT caixa_id IS NOT NULL AND valor_pago_antes = 50 AND valor_total = 100 AND forma_pagamento = 'dinheiro'
       FROM public.vendas_produtos WHERE id = pg_temp.id('v_parte'))
    AND pg_temp.lancado('venda_produto', 'venda_id', pg_temp.id('v_parte')) = 50);

-- ---------------------------------------------------------------------------
-- F. Orçamento que não pode receber
-- ---------------------------------------------------------------------------
SELECT pg_temp.tx('t_clin', pg_temp.id('o_clin'), 'total', 500);
SELECT pg_temp.tx('t_canc', pg_temp.id('o_canc'), 'total', 500);
INSERT INTO _ret SELECT 'conf_clin', public.fn_pagamento_confirmar(pg_temp.id('t_clin'));
INSERT INTO _ret SELECT 'conf_canc', public.fn_pagamento_confirmar(pg_temp.id('t_canc'));
SELECT pg_temp.ok('F1 pagamento online de orçamento "na clínica" fica para devolver',
    NOT (SELECT b FROM _ret WHERE k = 'conf_clin')
    AND (SELECT mensagem LIKE '%Valor a devolver%' FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t_clin'))
    AND (SELECT NOT pago AND valor_pago_online = 0 FROM pg_temp.contrato(pg_temp.id('o_clin'))));
SELECT pg_temp.ok('F2 orçamento cancelado: nada muda e o valor fica para devolver',
    NOT (SELECT b FROM _ret WHERE k = 'conf_canc')
    AND (SELECT status = 'cancelado' AND pacote_contratado_id IS NULL AND valor_pago_online = 0
           FROM public.orcamentos WHERE id = pg_temp.id('o_canc'))
    AND (SELECT mensagem LIKE '%Valor a devolver%' FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t_canc')));

-- ---------------------------------------------------------------------------
-- G. Estorno
-- ---------------------------------------------------------------------------
INSERT INTO _ret SELECT 'est_total', public.fn_pagamento_estornar(pg_temp.id('t_total'));
SELECT pg_temp.ok('G1 estornar o total desfaz o contrato pago',
    (SELECT b FROM _ret WHERE k = 'est_total')
    AND (SELECT NOT pago AND NOT pago_online AND valor_pago_online = 0
           FROM public.pacotes_contratados WHERE id = pg_temp.id('k_total')));
SELECT pg_temp.ok('G2 o financeiro recebe as saídas do plano (400) e dos produtos (100)',
    pg_temp.lancado('estorno', 'pacote_contratado_id', pg_temp.id('k_total')) = 400
    AND (SELECT COALESCE(sum(valor), 0) = 100 FROM public.contas
          WHERE categoria = 'estorno' AND metadata ->> 'orcamento_id' = pg_temp.id('o_total')::text
            AND metadata ->> 'pacote_contratado_id' IS NULL));
SELECT pg_temp.ok('G3 o produto já entregue fica como estava e a transação avisa a cobrança',
    (SELECT valor_pago_online = 100 FROM public.orcamento_itens WHERE id = pg_temp.id('i_total'))
    AND (SELECT mensagem LIKE '%Cobrar R$ 100,00 na clínica%' FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t_total'))
    AND (SELECT valor_pago_online = 0 FROM public.orcamentos WHERE id = pg_temp.id('o_total')));
SELECT pg_temp.ok('G4 depois do estorno, a trava continua desligada', NOT public.fn_pagamento_pelo_gateway());

-- Depois do estorno, a clínica recebe o plano de novo: o caixa recebe os 400.
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('G5 depois do estorno, o admin recebe o plano na clínica',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados
                             SET pago = true, pago_em = now(), forma_pagamento = 'pix'
                           WHERE id = %L$q$, pg_temp.id('k_total'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G6 o pacote volta a somar 400 no financeiro (400 - 400 + 400)',
    pg_temp.lancado('pacote', 'pacote_contratado_id', pg_temp.id('k_total'))
      - pg_temp.lancado('estorno', 'pacote_contratado_id', pg_temp.id('k_total')) = 400);

INSERT INTO _ret SELECT 'est_dobro', public.fn_pagamento_estornar(pg_temp.id('t_dobro'));
SELECT pg_temp.ok('G7 estornar o pagamento que estava todo para devolver não lança saída',
    (SELECT b FROM _ret WHERE k = 'est_dobro')
    AND NOT EXISTS (SELECT 1 FROM public.contas
                     WHERE categoria = 'estorno' AND metadata ->> 'transacao_id' = pg_temp.id('t_dobro')::text));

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
