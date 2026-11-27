-- ============================================================================
-- Promoção em produto: preço promocional com prazo ou sem prazo
-- ----------------------------------------------------------------------------
-- Igual aos serviços: preco_promocional + data_inicio_promocao e
-- data_fim_promocao opcionais. A venda (guarda da C24/C25) usa o preço que
-- estiver valendo: o promocional dentro do prazo, o normal fora dele.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/promocao_produto.sql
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
-- Grava a promoção por EXECUTE (as colunas só existem depois da migration).
CREATE FUNCTION pg_temp.promo(p_produto UUID, p_preco NUMERIC, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE 'UPDATE public.produtos SET preco_promocional = $2, data_inicio_promocao = $3,
                    data_fim_promocao = $4 WHERE id = $1'
      USING p_produto, p_preco, p_inicio, p_fim;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
-- Vende 1 unidade como o admin (mandando o preço normal, como a tela antiga)
-- e devolve o valor_unitario gravado.
CREATE FUNCTION pg_temp.vender(p_produto UUID) RETURNS NUMERIC LANGUAGE plpgsql AS $$
DECLARE v_unit NUMERIC;
BEGIN
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, quantidade,
                                        valor_unitario, valor_total, forma_pagamento)
    VALUES (pg_temp.id('c1'), p_produto, pg_temp.id('caixa'), 1, 100, 100, 'pix')
    RETURNING valor_unitario INTO v_unit;
    RETURN v_unit;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; caixa UUID;
    p_sem UUID; p_ind UUID; p_prazo UUID; p_futura UUID; p_vencida UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    INSERT INTO public.caixas (clinica_id, usuario_id, status) VALUES (c1, a1, 'aberto') RETURNING id INTO caixa;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Promo sem', 100, 10, 0) RETURNING id INTO p_sem;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Promo indeterminada', 100, 10, 0) RETURNING id INTO p_ind;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Promo com prazo', 100, 10, 0) RETURNING id INTO p_prazo;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Promo futura', 100, 10, 0) RETURNING id INTO p_futura;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Promo vencida', 100, 10, 0) RETURNING id INTO p_vencida;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('caixa', caixa), ('p_sem', p_sem), ('p_ind', p_ind),
                            ('p_prazo', p_prazo), ('p_futura', p_futura), ('p_vencida', p_vencida);
END $$;

SELECT pg_temp.ok('M1 grava promoção sem prazo (indeterminada)',
                  pg_temp.promo(pg_temp.id('p_ind'), 80, NULL, NULL) IS NULL,
                  pg_temp.promo(pg_temp.id('p_ind'), 80, NULL, NULL));
SELECT pg_temp.promo(pg_temp.id('p_prazo'), 70, now() - interval '2 days', now() + interval '5 days');
SELECT pg_temp.promo(pg_temp.id('p_futura'), 60, now() + interval '3 days', now() + interval '10 days');
SELECT pg_temp.promo(pg_temp.id('p_vencida'), 50, now() - interval '10 days', now() - interval '3 days');
SELECT pg_temp.ok('M2 promoção maior que o preço normal é recusada',
                  pg_temp.promo(pg_temp.id('p_sem'), 150, NULL, NULL) IS NOT NULL);
SELECT pg_temp.ok('M3 fim da promoção antes do início é recusado',
                  pg_temp.promo(pg_temp.id('p_sem'), 90, now() + interval '5 days', now()) IS NOT NULL);

-- ---------------------------------------------------------------------------
-- Venda pelo admin
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V1 sem promoção vende pelo preço normal', pg_temp.vender(pg_temp.id('p_sem')) = 100);
SELECT pg_temp.ok('V2 promoção sem prazo vale', pg_temp.vender(pg_temp.id('p_ind')) = 80);
SELECT pg_temp.ok('V3 promoção dentro do prazo vale', pg_temp.vender(pg_temp.id('p_prazo')) = 70);
SELECT pg_temp.ok('V4 promoção que ainda não começou não vale', pg_temp.vender(pg_temp.id('p_futura')) = 100);
SELECT pg_temp.ok('V5 promoção vencida não vale', pg_temp.vender(pg_temp.id('p_vencida')) = 100);
RESET ROLE;

SELECT pg_temp.ok('V6 total da venda em promoção usa o preço promocional',
                  valor_total = 80, format('total=%s', valor_total))
  FROM public.vendas_produtos WHERE produto_id = pg_temp.id('p_ind');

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
