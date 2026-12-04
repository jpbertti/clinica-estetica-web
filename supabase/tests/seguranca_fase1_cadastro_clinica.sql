-- ============================================================================
-- Fase 1, item 1.2 (Banca 28/11, hacker 2): cadastro de clínica só pelo servidor
-- ----------------------------------------------------------------------------
-- register_clinic_owner era chamável por visitante sem login. Um script criava
-- contas sem limite, cada uma com 30 dias de teste, e virava admin de uma
-- clínica própria (o primeiro passo do ataque do item 1.1).
--
-- Agora só o servidor (service_role) chama a função, pela Edge Function
-- cadastrar-clinica, que confere o CAPTCHA e o limite de tentativas
-- (cadastro_clinica_tentativa). O slug da clínica ganha formato fixo.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_fase1_cadastro_clinica.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (planos de assinatura ativos).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon, service_role;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon, service_role;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon, service_role;

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.papel(p_role TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
    SELECT set_config('role', p_role, true);
$$;
-- Executa e devolve o erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;

DO $$
DECLARE v_plano UUID;
BEGIN
    SELECT id INTO v_plano FROM public.planos_assinatura WHERE ativo ORDER BY 1 LIMIT 1;
    IF v_plano IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (planos de assinatura).';
    END IF;
    INSERT INTO _ctx VALUES ('plano', v_plano);
END $$;

-- ---------------------------------------------------------------------------
-- A. Quem pode cadastrar clínica
-- ---------------------------------------------------------------------------
SELECT pg_temp.papel('anon');
SELECT pg_temp.ok('A1 visitante sem login não cadastra clínica',
                  pg_temp.chamar(format(
                    'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L, 30)',
                    'anon.cad@seguranca.test', 'SenhaForte123', 'Anon', 'Clinica Anon', 'clinica-anon',
                    pg_temp.id('plano'))) IS NOT NULL);
SELECT pg_temp.ok('A2 visitante não usa o contador de tentativas',
                  pg_temp.chamar('SELECT public.cadastro_clinica_tentativa(''x'', ''a@b.test'')') IS NOT NULL);
SELECT pg_temp.ok('A3 visitante não lê as tentativas',
                  pg_temp.chamar('SELECT count(*) FROM public.cadastro_clinica_tentativas') IS NOT NULL);
RESET ROLE;

SELECT pg_temp.papel('authenticated');
SELECT pg_temp.ok('A4 usuário logado também não cadastra clínica direto',
                  pg_temp.chamar(format(
                    'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L, 30)',
                    'logado.cad@seguranca.test', 'SenhaForte123', 'Logado', 'Clinica Logado', 'clinica-logado',
                    pg_temp.id('plano'))) IS NOT NULL);
RESET ROLE;

SELECT pg_temp.papel('service_role');
SELECT pg_temp.ok('A5 o servidor cadastra clínica',
                  pg_temp.chamar(format(
                    'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L, 30)',
                    'servidor.cad@seguranca.test', 'SenhaForte123', 'Servidor', 'Clinica Servidor', 'clinica-servidor',
                    pg_temp.id('plano'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('A6 a clínica cadastrada pelo servidor existe, em teste de 30 dias',
                  EXISTS (SELECT 1 FROM public.clinicas c
                            JOIN public.assinaturas_clinicas a ON a.clinica_id = c.id
                           WHERE c.slug = 'clinica-servidor' AND a.status = 'trial'));

-- ---------------------------------------------------------------------------
-- B. Formato do slug
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('B1 slug com espaço e maiúscula é recusado',
                  pg_temp.chamar('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', ''Minha Clinica'')') IS NOT NULL);
SELECT pg_temp.ok('B2 slug curto demais é recusado',
                  pg_temp.chamar('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', ''ab'')') IS NOT NULL);
SELECT pg_temp.ok('B3 slug com hífen duplo ou na ponta é recusado',
                  pg_temp.chamar('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', ''a--b'')') IS NOT NULL
                  AND pg_temp.chamar('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', ''-abc'')') IS NOT NULL);
SELECT pg_temp.ok('B4 slug longo demais é recusado',
                  pg_temp.chamar(format('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', %L)',
                                        repeat('a', 61))) IS NOT NULL);
SELECT pg_temp.ok('B5 slug no formato certo passa',
                  pg_temp.chamar('INSERT INTO public.clinicas (nome_comercial, slug) VALUES (''X'', ''clinica-bela-2'')') IS NULL);

-- ---------------------------------------------------------------------------
-- C. Limite de tentativas (o servidor chama antes de cadastrar)
-- ---------------------------------------------------------------------------
SELECT pg_temp.papel('service_role');
DO $$
DECLARE v BOOLEAN; v_ok INT := 0;
BEGIN
    -- Mesmo IP, e-mails diferentes: 5 por hora.
    FOR i IN 1..5 LOOP
        IF public.cadastro_clinica_tentativa('ip-teste-1', format('ip%s@seguranca.test', i)) THEN
            v_ok := v_ok + 1;
        END IF;
    END LOOP;
    PERFORM pg_temp.ok('C1 as 5 primeiras tentativas do mesmo IP passam', v_ok = 5, v_ok::text);
    v := public.cadastro_clinica_tentativa('ip-teste-1', 'ip6@seguranca.test');
    PERFORM pg_temp.ok('C2 a 6ª tentativa do mesmo IP na hora é barrada', NOT v);

    -- Mesmo e-mail, IPs diferentes: 3 por dia.
    v_ok := 0;
    FOR i IN 1..3 LOOP
        IF public.cadastro_clinica_tentativa(format('ip-email-%s', i), 'Mesmo@Seguranca.Test ') THEN
            v_ok := v_ok + 1;
        END IF;
    END LOOP;
    PERFORM pg_temp.ok('C3 as 3 primeiras tentativas do mesmo e-mail passam', v_ok = 3, v_ok::text);
    v := public.cadastro_clinica_tentativa('ip-email-4', 'mesmo@seguranca.test');
    PERFORM pg_temp.ok('C4 a 4ª tentativa do mesmo e-mail no dia é barrada (sem diferença de maiúsculas)', NOT v);

    v := public.cadastro_clinica_tentativa('ip-outro', 'outro@seguranca.test');
    PERFORM pg_temp.ok('C5 outro IP e outro e-mail continuam passando', v);
END $$;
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
