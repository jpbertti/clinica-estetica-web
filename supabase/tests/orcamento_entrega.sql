-- ============================================================================
-- Etapa 6, item 11.2, PR B: entrega dos produtos do orçamento aprovado
-- ----------------------------------------------------------------------------
-- Quem entrega, quando dá para entregar (aprovado, caixa aberto, estoque),
-- a venda no valor do orçamento, uma entrega só, a trava dos itens (só a
-- entrega muda, e não se desfaz) e o duplicar sem a entrega.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/orcamento_entrega.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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
CREATE FUNCTION pg_temp.item(p_orc UUID, p_tipo TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT id FROM public.orcamento_itens WHERE orcamento_id = p_orc AND tipo = p_tipo ORDER BY ordem LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.item(UUID, TEXT) TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; a1 UUID; a2 UUID; sA UUID;
    cli UUID := '00000000-0000-4000-a000-0000000112b1';
    prod UUID; pouco UUID; cx UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR a1 IS NULL OR a2 IS NULL OR sA IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, p2, a1, a2);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.entrega@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Lia Entrega Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Lia Entrega Teste', 'cliente.entrega@exemplo.com', '11955551130', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio') ON CONFLICT DO NOTHING;

    -- Dois produtos: um com estoque (10) e um com 1 só.
    ALTER TABLE public.produtos DISABLE TRIGGER trg_feature_produtos;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo, ativo)
    VALUES (c1, 'Sérum Teste Entrega', 90, 10, 0, true) RETURNING id INTO prod;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo, ativo)
    VALUES (c1, 'Máscara Teste Entrega', 40, 1, 0, true) RETURNING id INTO pouco;
    ALTER TABLE public.produtos ENABLE TRIGGER trg_feature_produtos;

    -- p1 sem a permissão de vender; p2 com.
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE clinica_id = c1 AND profissional_id = p1;
    UPDATE public.profissional_clinicas SET permissoes = '{"vender_produtos": true}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p2;

    -- Começa com o caixa fechado.
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id = c1 AND status = 'aberto';

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('a1', a1), ('a2', a2),
                            ('sA', sA), ('cli', cli), ('prod', prod), ('pouco', pouco);
END $$;

-- Orçamento de p1: 2 sessões do serviço A a R$ 100, 2 sérums a R$ 90 e 2
-- máscaras a R$ 40, com 10% de desconto. Subtotal 460, total 414; o sérum
-- fica com 162 (180 x 0,9) e a máscara com 72.
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx
SELECT 'o1', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL,
    jsonb_build_array(
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 2, 'valor_unitario', 100),
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 2, 'valor_unitario', 90),
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('pouco'), 'quantidade', 2, 'valor_unitario', 40)),
    'percentual', 10, NULL, NULL, NULL, NULL);
INSERT INTO _ctx SELECT 'tok1', public.enviar_orcamento(pg_temp.id('o1'));
RESET ROLE;
SELECT pg_temp.dono();
INSERT INTO _ctx VALUES ('serum', pg_temp.item(pg_temp.id('o1'), 'produto'));
INSERT INTO _ctx
SELECT 'mascara', id FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1') AND produto_id = pg_temp.id('pouco');
INSERT INTO _ctx VALUES ('servico', pg_temp.item(pg_temp.id('o1'), 'servico'));

-- ---------------------------------------------------------------------------
-- A. Antes da aprovação
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A1 orçamento só enviado: o produto não é entregue',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix'))
        LIKE 'Só se entrega o produto de um orçamento aprovado%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.anonimo();
SELECT pg_temp.ok('A2 a cliente aprova e paga na clínica',
    public.responder_orcamento(pg_temp.id('tok1'), true, 'Lia Entrega Teste', 'clinica') = 'aprovado');
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- B. Quem entrega e quando
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B1 com o caixa fechado, pede para abrir o caixa',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix'))
        = 'Abra o caixa antes de entregar o produto.');
RESET ROLE;
SELECT pg_temp.dono();

INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
VALUES (pg_temp.id('c1'), pg_temp.id('a1'), 0, 'aberto');
INSERT INTO _ctx SELECT 'cx', id FROM public.caixas WHERE clinica_id = pg_temp.id('c1') AND status = 'aberto';

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B2 a profissional sem a permissão de vender não entrega (nem sendo a responsável)',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix'))
        = 'Você não tem permissão para vender produtos nesta clínica.');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('B3 o admin de outra clínica não acha o item',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix'))
        = 'Orçamento não encontrado.');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.anonimo();
SELECT pg_temp.ok('B4 sem login não entrega',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix')) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('B5 o serviço não se entrega',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('servico'), 'pix'))
        LIKE 'Só se entrega o produto%');
SELECT pg_temp.ok('B6 forma de pagamento fora da lista',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'convenio'))
        = 'Escolha a forma de pagamento.');
SELECT pg_temp.ok('B7 estoque menor que a quantidade (1 máscara para 2)',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('mascara'), 'pix'))
        = 'Não há estoque de "Máscara Teste Entrega" para a entrega.');

-- ---------------------------------------------------------------------------
-- C. A entrega
-- ---------------------------------------------------------------------------
INSERT INTO _ctx
SELECT 'venda', public.entregar_produto_orcamento(pg_temp.id('serum'), 'cartao_credito', 30);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('C1 a venda entra no caixa aberto, no valor do orçamento (2 x 81 = 162, não 2 x 90)',
    (SELECT caixa_id = pg_temp.id('cx') AND valor_total = 162 AND valor_unitario = 81 AND quantidade = 2
            AND produto_id = pg_temp.id('prod') AND cliente_id = pg_temp.id('cli')
       FROM public.vendas_produtos WHERE id = pg_temp.id('venda')),
    (SELECT format('%s %s %s', valor_total, valor_unitario, quantidade) FROM public.vendas_produtos WHERE id = pg_temp.id('venda')));
SELECT pg_temp.ok('C2 crédito em no máximo 12 vezes; a comissão é da responsável; quem lançou fica registrado',
    (SELECT parcelas = 12 AND forma_pagamento = 'cartao_credito' AND profissional_id = pg_temp.id('p1')
            AND usuario_id = pg_temp.id('p2')
       FROM public.vendas_produtos WHERE id = pg_temp.id('venda')));
SELECT pg_temp.ok('C3 o estoque baixa 2 (de 10 para 8)',
    (SELECT estoque_atual = 8 FROM public.produtos WHERE id = pg_temp.id('prod')));
SELECT pg_temp.ok('C4 o item fica entregue, com quem entregou e a venda',
    (SELECT entregue_em IS NOT NULL AND entregue_por = pg_temp.id('p2') AND venda_id = pg_temp.id('venda')
       FROM public.orcamento_itens WHERE id = pg_temp.id('serum')));
SELECT pg_temp.ok('C5 a receita entra no caixa',
    EXISTS (SELECT 1 FROM public.contas
             WHERE caixa_id = pg_temp.id('cx') AND valor = 162 AND metadata ->> 'venda_id' = pg_temp.id('venda')::text));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C6 entregar de novo: já entregue',
    pg_temp.erro(format('SELECT public.entregar_produto_orcamento(%L, %L)', pg_temp.id('serum'), 'pix'))
        = 'Este produto já foi entregue.');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C7 e não cria outra venda',
    (SELECT count(*) = 1 FROM public.vendas_produtos
      WHERE produto_id = pg_temp.id('prod') AND cliente_id = pg_temp.id('cli')));

-- ---------------------------------------------------------------------------
-- T. A trava dos itens
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('T1 a entrega não se desfaz',
    pg_temp.erro(format('UPDATE public.orcamento_itens SET entregue_em = NULL WHERE id = %L', pg_temp.id('serum')))
        = 'O orçamento enviado não pode ser alterado.');
SELECT pg_temp.ok('T2 o valor do item aprovado continua travado',
    pg_temp.erro(format('UPDATE public.orcamento_itens SET valor_final = 1 WHERE id = %L', pg_temp.id('mascara')))
        = 'O orçamento enviado não pode ser alterado.');
SELECT pg_temp.ok('T3 serviço não ganha entrega',
    pg_temp.erro(format('UPDATE public.orcamento_itens SET entregue_em = now() WHERE id = %L', pg_temp.id('servico')))
        = 'O orçamento enviado não pode ser alterado.');
SELECT pg_temp.ok('T4 o hash do conteúdo aprovado continua o mesmo depois da entrega',
    (SELECT aceite_hash = public.fn_orcamento_hash(id) FROM public.orcamentos WHERE id = pg_temp.id('o1')));

-- O app não grava nos itens.
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('T5 nem o admin marca a entrega direto na tabela',
    pg_temp.erro(format('UPDATE public.orcamento_itens SET entregue_em = now() WHERE id = %L', pg_temp.id('mascara')))
        IS NOT NULL
    OR (SELECT entregue_em IS NULL FROM public.orcamento_itens WHERE id = pg_temp.id('mascara')));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('T6 a máscara segue a entregar',
    (SELECT entregue_em IS NULL FROM public.orcamento_itens WHERE id = pg_temp.id('mascara')));

-- ---------------------------------------------------------------------------
-- D. Duplicar
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'o2', public.duplicar_orcamento(pg_temp.id('o1'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D1 o rascunho duplicado não leva a entrega',
    (SELECT count(*) = 3 AND bool_and(entregue_em IS NULL AND venda_id IS NULL AND entregue_por IS NULL)
       FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o2')));
SELECT pg_temp.ok('D2 o aprovado continua aprovado (duplicar só cancela o que espera resposta)',
    (SELECT status = 'aprovado' FROM public.orcamentos WHERE id = pg_temp.id('o1')));
SELECT pg_temp.ok('D3 item de rascunho não nasce entregue',
    pg_temp.erro(format(
        'INSERT INTO public.orcamento_itens (orcamento_id, clinica_id, tipo, produto_id, nome, quantidade, valor_unitario, valor_bruto, valor_final, entregue_em)
         VALUES (%L, %L, %L, %L, %L, 1, 1, 1, 1, now())',
        pg_temp.id('o2'), pg_temp.id('c1'), 'produto', pg_temp.id('prod'), 'X'))
        = 'O orçamento enviado não pode ser alterado.');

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
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s) %\n%', v_total, v_falhas,
        COALESCE((SELECT string_agg(teste || COALESCE(' (' || detalhe || ')', ''), ' | ' ORDER BY n)
                    FROM _res WHERE NOT ok), ''), v_lista;
END $$;
