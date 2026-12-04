-- ============================================================================
-- Fase 2, item 2.8 (Avaliação geral, H6): tamanho máximo dos textos
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_tamanho_textos.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);

CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Executa e devolve o SQLSTATE (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;

-- Pelo menos os 26 do item 2.10; migrations novas podem criar outros.
SELECT pg_temp.ok('T1 os 26 limites existem',
                  count(*) >= 26, count(*)::text)
  FROM pg_constraint
 WHERE conname LIKE 'chk\_%\_tamanho' AND connamespace = 'public'::regnamespace;

SELECT pg_temp.ok('T2 nome de serviço acima de 150 é recusado', r = '23514', r)
  FROM (SELECT pg_temp.chamar(format(
      'UPDATE public.servicos SET nome = %L WHERE id = (SELECT id FROM public.servicos LIMIT 1)',
      repeat('x', 151))) AS r) x;
SELECT pg_temp.ok('T3 nome de serviço com 150 passa', r IS NULL, r)
  FROM (SELECT pg_temp.chamar(format(
      'UPDATE public.servicos SET nome = %L WHERE id = (SELECT id FROM public.servicos LIMIT 1)',
      repeat('x', 150))) AS r) x;
SELECT pg_temp.ok('T4 nome de pessoa acima de 150 é recusado', r = '23514', r)
  FROM (SELECT pg_temp.chamar(format(
      'UPDATE public.perfis SET nome_completo = %L WHERE id = (SELECT id FROM public.perfis LIMIT 1)',
      repeat('x', 151))) AS r) x;
SELECT pg_temp.ok('T5 comentário de avaliação limitado a 2000',
                  pg_get_constraintdef(oid) LIKE '%char_length(comentario) <= 2000%', pg_get_constraintdef(oid))
  FROM pg_constraint WHERE conname = 'chk_avaliacoes_comentario_tamanho';
SELECT pg_temp.ok('T6 nome da clínica acima de 150 é recusado', r = '23514', r)
  FROM (SELECT pg_temp.chamar(format(
      'UPDATE public.clinicas SET nome_comercial = %L WHERE slug = %L',
      repeat('x', 151), 'bella-estetica')) AS r) x;
SELECT pg_temp.ok('T7 slug fora do formato continua recusado', r = '23514', r)
  FROM (SELECT pg_temp.chamar(
      'UPDATE public.clinicas SET slug = ''Bella Estetica!'' WHERE slug = ''bella-estetica''') AS r) x;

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
