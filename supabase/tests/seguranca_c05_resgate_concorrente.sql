-- ============================================================================
-- Segurança C05: resgates de pontos ao mesmo tempo não gastam além do saldo
-- ----------------------------------------------------------------------------
-- fidelidade_resgatar lia o saldo sem trava. Vários resgates em paralelo do
-- mesmo cliente liam o mesmo saldo, todos passavam na checagem e o saldo
-- ficava negativo (recompensas que a clínica não deu).
--
-- Um teste numa sessão só não consegue disparar a corrida. Ele confere o que
-- a impede: o resgate segura, até o fim da transação, uma trava (advisory
-- lock) do par clínica + cliente antes de ler o saldo. Um segundo resgate do
-- mesmo cliente espera o primeiro terminar e já enxerga o débito.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c05_resgate_concorrente.sql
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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres): cliente com 100 pontos, recompensa de 80
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; r1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000005a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).';
    END IF;

    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real)
    VALUES (c1, true, 1)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true;
    INSERT INTO public.fidelidade_recompensas (clinica_id, titulo, pontos_custo, tipo, ativo)
    VALUES (c1, 'Brinde C05', 80, 'brinde', true) RETURNING id INTO r1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c05@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C05"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente C05', 'cliente.c05@seguranca.test', '11955550051', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, descricao)
    VALUES (c1, cli, 100, 'ajuste', 'manual', 'Saldo inicial C05');

    INSERT INTO _ctx VALUES ('c1', c1), ('r1', r1), ('cli', cli);
END $$;

CREATE TEMP TABLE _travas_antes AS
SELECT count(*) AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid();

-- ---------------------------------------------------------------------------
-- R. Resgate
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
DO $$
DECLARE v_err TEXT;
BEGIN
    BEGIN
        PERFORM public.fidelidade_resgatar(pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('r1'), NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('R1 primeiro resgate passa', v_err IS NULL, v_err);
END $$;
RESET ROLE;

SELECT pg_temp.ok('R2 o resgate segura a trava do cliente até o fim da transação',
                  (SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid())
                  > (SELECT n FROM _travas_antes));

SELECT pg_temp.como(pg_temp.id('cli'));
DO $$
DECLARE v_err TEXT;
BEGIN
    BEGIN
        PERFORM public.fidelidade_resgatar(pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('r1'), NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('R3 segundo resgate sem saldo é recusado', v_err LIKE 'Pontos insuficientes%', v_err);
END $$;
RESET ROLE;

SELECT pg_temp.ok('R4 saldo final é 20', COALESCE(sum(pontos), 0) = 20, format('saldo=%s', COALESCE(sum(pontos), 0)))
  FROM public.fidelidade_transacoes
 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli');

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
