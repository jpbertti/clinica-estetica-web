-- ============================================================================
-- Segurança C21 e C22: avisos e push
-- ----------------------------------------------------------------------------
-- C21: um membro da clínica gravava aviso com metadata.url de outro site; o
--      push levava esse link e o clique abria o site externo.
-- C22: a inscrição de push ficava presa à conta anterior do navegador; quem
--      entrava depois no mesmo aparelho não conseguia assumir a inscrição e
--      seguia recebendo os avisos da outra pessoa.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c21_c22_push.sql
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
GRANT SELECT ON _ctx TO authenticated;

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
-- Roda um comando e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000005e1';
    ua  UUID := '00000000-0000-4000-a000-0000000005e2';  -- conta A do aparelho
    ub  UUID := '00000000-0000-4000-a000-0000000005e3';  -- conta B, depois
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated',
           x.email, '', now(), now(), now(), '{}', '{}'
      FROM (VALUES (cli, 'cliente.c21@seguranca.test'), (ua, 'conta.a.c22@seguranca.test'),
                   (ub, 'conta.b.c22@seguranca.test')) AS x(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente C21', 'cliente.c21@seguranca.test', 'cliente'),
           (ua,  'Conta A C22', 'conta.a.c22@seguranca.test', 'cliente'),
           (ub,  'Conta B C22', 'conta.b.c22@seguranca.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-09-01 09:00:00-03', 100, 'confirmado');

    -- A ativou o push neste navegador e saiu.
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
    VALUES (ua, 'https://push.example.test/aparelho-1', 'chave-a', 'auth-a');

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('cli', cli), ('ua', ua), ('ub', ub);
END $$;

-- ===========================================================================
-- C21: link do aviso só dentro do app
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, metadata) VALUES
    (pg_temp.id('cli'), pg_temp.id('c1'), 'C21 externo', 'x', '{"url":"https://golpe.example/login"}'),
    (pg_temp.id('cli'), pg_temp.id('c1'), 'C21 barra dupla', 'x', '{"url":"//golpe.example/login"}'),
    (pg_temp.id('cli'), pg_temp.id('c1'), 'C21 javascript', 'x', '{"url":"javascript:alert(1)"}'),
    (pg_temp.id('cli'), pg_temp.id('c1'), 'C21 interno', 'x', '{"url":"/agenda?id=1","outro":"fica"}');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('U1 link de outro site não fica no aviso',
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 externo') IS NULL,
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 externo'));
SELECT pg_temp.ok('U2 link "//outro-site" não fica no aviso',
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 barra dupla') IS NULL,
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 barra dupla'));
SELECT pg_temp.ok('U3 link "javascript:" não fica no aviso',
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 javascript') IS NULL,
    (SELECT metadata->>'url' FROM public.notificacoes WHERE titulo = 'C21 javascript'));
SELECT pg_temp.ok('U4 caminho do app e o resto do metadata continuam',
    (SELECT metadata->>'url' = '/agenda?id=1' AND metadata->>'outro' = 'fica'
       FROM public.notificacoes WHERE titulo = 'C21 interno'));

-- ===========================================================================
-- C22: o aparelho passa para a conta que entrou
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('ub'));
SELECT pg_temp.ok('P1 conta B registra o push do aparelho',
    pg_temp.chamar($q$SELECT public.registrar_push('https://push.example.test/aparelho-1', 'chave-b', 'auth-b', 'teste')$q$) IS NULL,
    pg_temp.chamar($q$SELECT public.registrar_push('https://push.example.test/aparelho-1', 'chave-b', 'auth-b', 'teste')$q$));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('P2 o aparelho passou para a conta B',
    (SELECT user_id = pg_temp.id('ub') AND p256dh = 'chave-b'
       FROM public.push_subscriptions WHERE endpoint = 'https://push.example.test/aparelho-1'));
SELECT pg_temp.ok('P3 a conta A não recebe mais neste aparelho',
    NOT EXISTS (SELECT 1 FROM public.push_subscriptions
                 WHERE user_id = pg_temp.id('ua') AND endpoint = 'https://push.example.test/aparelho-1'));
SELECT pg_temp.como(pg_temp.id('ub'));
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT pg_temp.ok('P4 sem sessão, registrar_push recusa',
    pg_temp.chamar($q$SELECT public.registrar_push('https://push.example.test/aparelho-2', 'k', 'a', NULL)$q$) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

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
