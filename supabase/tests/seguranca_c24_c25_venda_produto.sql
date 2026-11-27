-- ============================================================================
-- Segurança C24 e C25: venda de produto presa à clínica, ao estoque e ao preço
-- ----------------------------------------------------------------------------
-- C24: admin de qualquer clínica (qualquer pessoa cria uma) registrava venda
--      de produto de OUTRA clínica. O gatilho mexia no estoque do produto
--      alheio, sem registro de venda lá.
-- C25: quem tem permissão de vender gravava quantidade negativa (o estoque
--      subia, coisa só do admin) e valor_total à vontade (a fidelidade dava
--      pontos por esse valor).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c24_c25_venda_produto.sql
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
-- Tenta uma venda e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.vender(p_clinica UUID, p_produto UUID, p_caixa UUID, p_qtd INT,
                               p_unit NUMERIC, p_total NUMERIC, p_cliente UUID DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, quantidade,
                                        valor_unitario, valor_total, forma_pagamento)
    VALUES (p_clinica, p_produto, p_caixa, p_cliente, p_qtd, p_unit, p_total, 'pix');
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.estoque(p_produto UUID) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT estoque_atual FROM public.produtos WHERE id = p_produto;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; ar UUID; p1 UUID;
    prod_b UUID; prod_r UUID; caixa_b UUID; caixa_r UUID;
    cli UUID := '00000000-0000-4000-a000-0000000024a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO ar FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR ar IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    -- p1 vende produtos, mas não tem caixa.
    UPDATE public.profissional_clinicas SET permissoes = '{"vender_produtos": true}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;

    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Sérum C24', 50, 10, 0) RETURNING id INTO prod_b;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c2, 'Creme C24', 80, 10, 0) RETURNING id INTO prod_r;
    INSERT INTO public.caixas (clinica_id, usuario_id, status) VALUES (c1, a1, 'aberto') RETURNING id INTO caixa_b;
    INSERT INTO public.caixas (clinica_id, usuario_id, status) VALUES (c2, ar, 'aberto') RETURNING id INTO caixa_r;

    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, inclui_produtos)
    VALUES (c1, true, 1, true)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 1, inclui_produtos = true;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c24@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C24"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente C24', 'cliente.c24@seguranca.test', '11955550241', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('ar', ar), ('p1', p1), ('cli', cli),
                            ('prod_b', prod_b), ('prod_r', prod_r), ('caixa_b', caixa_b), ('caixa_r', caixa_r);
END $$;

-- ---------------------------------------------------------------------------
-- C24: produto de outra clínica
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('ar'));
SELECT pg_temp.ok('V1 admin da renova não vende produto da bella',
                  pg_temp.vender(pg_temp.id('c2'), pg_temp.id('prod_b'), pg_temp.id('caixa_r'), 3, 50, 150) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.ok('V2 estoque da bella intacto', pg_temp.estoque(pg_temp.id('prod_b')) = 10,
                  format('estoque=%s', pg_temp.estoque(pg_temp.id('prod_b'))));

-- ---------------------------------------------------------------------------
-- C25: quantidade, preço e caixa
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('V3 quantidade negativa é recusada',
                  pg_temp.vender(pg_temp.id('c1'), pg_temp.id('prod_b'), pg_temp.id('caixa_b'), -5, 50, -250) IS NOT NULL);
SELECT pg_temp.ok('V4 quantidade acima do estoque é recusada',
                  pg_temp.vender(pg_temp.id('c1'), pg_temp.id('prod_b'), pg_temp.id('caixa_b'), 100, 50, 5000) IS NOT NULL);
SELECT pg_temp.ok('V5 caixa de outra clínica é recusado',
                  pg_temp.vender(pg_temp.id('c1'), pg_temp.id('prod_b'), pg_temp.id('caixa_r'), 1, 50, 50) IS NOT NULL);
SELECT pg_temp.ok('V6 venda com preço inventado é gravada (com o preço do cadastro)',
                  pg_temp.vender(pg_temp.id('c1'), pg_temp.id('prod_b'), pg_temp.id('caixa_b'), 1, 0.01, 100000,
                                 pg_temp.id('cli')) IS NULL);
RESET ROLE;

SELECT pg_temp.ok('V7 valor da venda vem do cadastro do produto',
                  count(*) = 1 AND bool_and(valor_unitario = 50 AND valor_total = 50),
                  format('linhas=%s total=%s', count(*), max(valor_total)))
  FROM public.vendas_produtos WHERE cliente_id = pg_temp.id('cli');
SELECT pg_temp.ok('V8 pontos pelo valor real (50, não 100000)',
                  COALESCE(sum(pontos), 0) = 50, format('pontos=%s', COALESCE(sum(pontos), 0)))
  FROM public.fidelidade_transacoes WHERE cliente_id = pg_temp.id('cli') AND origem = 'produto';
SELECT pg_temp.ok('V9 estoque baixou só a venda válida', pg_temp.estoque(pg_temp.id('prod_b')) = 9,
                  format('estoque=%s', pg_temp.estoque(pg_temp.id('prod_b'))));
SELECT pg_temp.ok('V10 venda entrou no caixa da bella',
                  EXISTS (SELECT 1 FROM public.contas c JOIN public.vendas_produtos v
                                 ON c.metadata ->> 'venda_id' = v.id::text
                           WHERE v.cliente_id = pg_temp.id('cli') AND c.caixa_id = pg_temp.id('caixa_b')));

-- Regressão: admin da renova vende o produto da própria clínica.
SELECT pg_temp.como(pg_temp.id('ar'));
SELECT pg_temp.ok('V11 admin vende produto da própria clínica',
                  pg_temp.vender(pg_temp.id('c2'), pg_temp.id('prod_r'), pg_temp.id('caixa_r'), 2, 80, 160) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('V12 estoque da renova baixou 2', pg_temp.estoque(pg_temp.id('prod_r')) = 8,
                  format('estoque=%s', pg_temp.estoque(pg_temp.id('prod_r'))));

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
