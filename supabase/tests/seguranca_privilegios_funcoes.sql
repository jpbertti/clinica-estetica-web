-- ============================================================================
-- Fase 2, item 2.11 (Banca 28/11, H9): funções auxiliares fechadas para visitantes
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_privilegios_funcoes.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO anon, authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO anon, authenticated;

CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;

-- ---------------------------------------------------------------------------
-- F. As quatro auxiliares
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('F1 anon não executa ' || f, NOT has_function_privilege('anon', f, 'EXECUTE'))
  FROM unnest(ARRAY['public.fn_clinic_plan_limits(uuid)', 'public.has_permissao(uuid, text)',
                    'public.is_clinic_member(uuid)', 'public.fn_preco_vigente_servico(uuid)']) f;
SELECT pg_temp.ok('F2 authenticated segue executando ' || f, has_function_privilege('authenticated', f, 'EXECUTE'))
  FROM unnest(ARRAY['public.fn_clinic_plan_limits(uuid)', 'public.has_permissao(uuid, text)',
                    'public.is_clinic_member(uuid)', 'public.fn_preco_vigente_servico(uuid)']) f;

-- ---------------------------------------------------------------------------
-- V. O visitante continua vendo a vitrine
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('V1 anon não lê os limites do plano',
                  pg_temp.chamar(format('SELECT * FROM public.fn_clinic_plan_limits(%L)',
                                        (SELECT id FROM public.clinicas WHERE slug = 'bella-estetica'))) = '42501');
SELECT pg_temp.ok('V2 anon ainda lê a clínica pública', r IS NULL, r)
  FROM (SELECT pg_temp.chamar('SELECT count(*) FROM public.clinicas') AS r) x;
SELECT pg_temp.ok('V3 anon ainda lê os serviços', r IS NULL, r)
  FROM (SELECT pg_temp.chamar('SELECT count(*) FROM public.servicos') AS r) x;
SELECT pg_temp.ok('V4 anon ainda chama as RPCs da vitrine', r IS NULL, r)
  FROM (SELECT pg_temp.chamar(format(
      'SELECT count(*) FROM public.get_clinic_professionals(%L), public.get_clinic_reviews(%L, 5)',
      (SELECT id FROM public.clinicas WHERE slug = 'bella-estetica'),
      (SELECT id FROM public.clinicas WHERE slug = 'bella-estetica'))) AS r) x;
RESET ROLE;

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
