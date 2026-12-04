-- ============================================================================
-- Fase 2, item 2.21 (Banca 28/11, C13): estoque de produto nunca negativo
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/estoque_nao_negativo.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Executa e devolve "código: mensagem" do erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE || ': ' || SQLERRM;
END;
$$;

DO $$
DECLARE c1 UUID; p1 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Produto teste 2.21', 10, 5, 1) RETURNING id INTO p1;
    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1);
END $$;

SELECT pg_temp.ok('E1 estoque 0 é aceito', r IS NULL, r)
  FROM (SELECT pg_temp.chamar(format('UPDATE public.produtos SET estoque_atual = 0 WHERE id = %L', pg_temp.id('p1'))) AS r) x;
SELECT pg_temp.ok('E2 estoque negativo é recusado', r LIKE '23514:%chk_produtos_estoque_atual%', r)
  FROM (SELECT pg_temp.chamar(format('UPDATE public.produtos SET estoque_atual = -1 WHERE id = %L', pg_temp.id('p1'))) AS r) x;
SELECT pg_temp.ok('E3 estoque mínimo negativo é recusado', r LIKE '23514:%chk_produtos_estoque_minimo%', r)
  FROM (SELECT pg_temp.chamar(format('UPDATE public.produtos SET estoque_minimo = -2 WHERE id = %L', pg_temp.id('p1'))) AS r) x;
SELECT pg_temp.ok('E4 produto novo com estoque negativo é recusado', r LIKE '23514:%chk_produtos_estoque_atual%', r)
  FROM (SELECT pg_temp.chamar(format(
      'INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual) VALUES (%L, %L, 10, -3)',
      pg_temp.id('c1'), 'Produto negativo')) AS r) x;
SELECT pg_temp.ok('E5 as duas regras existem e valem para as linhas antigas',
                  (SELECT count(*) FROM pg_constraint
                    WHERE conrelid = 'public.produtos'::regclass
                      AND conname IN ('chk_produtos_estoque_atual', 'chk_produtos_estoque_minimo')
                      AND convalidated) = 2);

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
