-- ============================================================================
-- Fase 1, item 1.8 (Banca 28/11, usuário confuso 4): um caixa aberto por clínica
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/dinheiro_fase1_caixa_unico.sql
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
-- Executa e devolve o código do erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;

DO $$
DECLARE c1 UUID; c2 UUID; a1 UUID; ar UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO ar FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR ar IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).';
    END IF;
    -- Começa sem caixa aberto nas duas clínicas.
    UPDATE public.caixas SET status = 'fechado', fechado_em = now()
     WHERE clinica_id IN (c1, c2) AND status = 'aberto';
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('ar', ar);
END $$;

-- ---------------------------------------------------------------------------
-- A. Abrir
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A1 abre o primeiro caixa da clínica',
                  pg_temp.chamar(format(
                    'INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (%L, %L, 100, %L)',
                    pg_temp.id('c1'), pg_temp.id('a1'), 'aberto')) IS NULL);
SELECT pg_temp.ok('A2 o segundo caixa aberto na mesma clínica é recusado (violação de único)',
                  pg_temp.chamar(format(
                    'INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (%L, %L, 50, %L)',
                    pg_temp.id('c1'), pg_temp.id('a1'), 'aberto')) = '23505');
RESET ROLE;
SELECT pg_temp.ok('A3 continua um caixa aberto só',
                  (SELECT count(*) FROM public.caixas WHERE clinica_id = pg_temp.id('c1') AND status = 'aberto') = 1);

SELECT pg_temp.como(pg_temp.id('ar'));
SELECT pg_temp.ok('A4 outra clínica abre o próprio caixa ao mesmo tempo',
                  pg_temp.chamar(format(
                    'INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (%L, %L, 10, %L)',
                    pg_temp.id('c2'), pg_temp.id('ar'), 'aberto')) IS NULL);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- B. Reabrir
-- ---------------------------------------------------------------------------
WITH x AS (
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status, aberto_em, fechado_em)
    VALUES (pg_temp.id('c1'), pg_temp.id('a1'), 0, 'fechado', now() - interval '1 day', now() - interval '20 hours')
    RETURNING id
)
INSERT INTO _ctx SELECT 'antigo', id FROM x;

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B1 reabrir um caixa fechado com outro aberto é recusado',
                  pg_temp.chamar(format(
                    'UPDATE public.caixas SET status = %L, fechado_em = NULL WHERE id = %L',
                    'aberto', pg_temp.id('antigo'))) = '23505');
UPDATE public.caixas SET status = 'fechado', fechado_em = now()
 WHERE clinica_id = pg_temp.id('c1') AND status = 'aberto';
SELECT pg_temp.ok('B2 depois de fechar, reabrir o antigo passa',
                  pg_temp.chamar(format(
                    'UPDATE public.caixas SET status = %L, fechado_em = NULL WHERE id = %L',
                    'aberto', pg_temp.id('antigo'))) IS NULL);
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
