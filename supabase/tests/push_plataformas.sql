-- ============================================================================
-- Avisos por push, PR A: inscrição nativa (FCM) e o conteúdo do push
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/push_plataformas.sql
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
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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
    c1 UUID;
    ua UUID := '00000000-0000-4000-a000-0000000006a1';  -- tem aparelho
    ub UUID := '00000000-0000-4000-a000-0000000006a2';  -- sem aparelho, depois troca de conta
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated',
           x.email, '', now(), now(), now(), '{}', '{}'
      FROM (VALUES (ua, 'conta.a.push@exemplo.com'), (ub, 'conta.b.push@exemplo.com')) AS x(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (ua, 'Conta A Push', 'conta.a.push@exemplo.com', 'cliente'),
           (ub, 'Conta B Push', 'conta.b.push@exemplo.com', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
    VALUES (ua, 'https://push.example.test/web-a', 'chave-a', 'auth-a');

    INSERT INTO _ctx VALUES ('c1', c1), ('ua', ua), ('ub', ub);
END $$;

-- ===========================================================================
-- Tabela: web e nativo
-- ===========================================================================
SELECT pg_temp.ok('T1 linha antiga vira plataforma web',
    (SELECT plataforma = 'web' AND token IS NULL FROM public.push_subscriptions
      WHERE endpoint = 'https://push.example.test/web-a'));
SELECT pg_temp.ok('T2 web sem endpoint é recusada',
    pg_temp.chamar(format($q$INSERT INTO public.push_subscriptions (user_id, plataforma, p256dh, auth)
                             VALUES (%L, 'web', 'k', 'a')$q$, pg_temp.id('ua'))) IS NOT NULL);
SELECT pg_temp.ok('T3 nativo com endpoint é recusado',
    pg_temp.chamar(format($q$INSERT INTO public.push_subscriptions (user_id, plataforma, token, endpoint)
                             VALUES (%L, 'android', repeat('t', 30), 'https://x.test/e')$q$, pg_temp.id('ua'))) IS NOT NULL);
SELECT pg_temp.ok('T4 plataforma desconhecida é recusada',
    pg_temp.chamar(format($q$INSERT INTO public.push_subscriptions (user_id, plataforma, token)
                             VALUES (%L, 'windows', repeat('t', 30))$q$, pg_temp.id('ua'))) IS NOT NULL);

-- ===========================================================================
-- registrar_push_nativo
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('ua'));
SELECT pg_temp.ok('N1 conta registra o token do Android',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('android', 'fcm-token-aparelho-1-abcdefghij', 'teste')$q$) IS NULL,
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('android', 'fcm-token-aparelho-1-abcdefghij', 'teste')$q$));
SELECT pg_temp.ok('N2 plataforma web é recusada no nativo',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('web', 'fcm-token-aparelho-2-abcdefghij')$q$)
        = 'Não foi possível ativar os avisos neste aparelho.');
SELECT pg_temp.ok('N3 token curto é recusado',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('ios', 'curto')$q$) IS NOT NULL);
SELECT pg_temp.ok('N4 token com espaço é recusado',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('ios', 'fcm token com espaco abcdefghij')$q$) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('N5 o token ficou com a conta A, uma linha só',
    (SELECT count(*) = 1 AND bool_and(user_id = pg_temp.id('ua') AND plataforma = 'android')
       FROM public.push_subscriptions WHERE token = 'fcm-token-aparelho-1-abcdefghij'));

SELECT pg_temp.como(pg_temp.id('ub'));
SELECT pg_temp.ok('N6 outra conta no mesmo aparelho assume o token',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('android', 'fcm-token-aparelho-1-abcdefghij')$q$) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('N7 o token passou para a conta B',
    (SELECT count(*) = 1 AND bool_and(user_id = pg_temp.id('ub'))
       FROM public.push_subscriptions WHERE token = 'fcm-token-aparelho-1-abcdefghij'));

SELECT set_config('role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT pg_temp.ok('N8 sem sessão, registrar_push_nativo recusa',
    pg_temp.chamar($q$SELECT public.registrar_push_nativo('android', 'fcm-token-aparelho-3-abcdefghij')$q$)
        = 'Entre na sua conta para ativar os avisos.');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('N9 anon não executa registrar_push_nativo',
    NOT has_function_privilege('anon', 'public.registrar_push_nativo(text, text, text)', 'EXECUTE'));

-- A conta B volta a não ter aparelho, para o teste do conteúdo.
DELETE FROM public.push_subscriptions WHERE user_id = pg_temp.id('ub');

-- ===========================================================================
-- Conteúdo do push
-- ===========================================================================
INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, is_lida, metadata) VALUES
    (pg_temp.id('ua'), pg_temp.id('c1'), 'Push lida', 'x', 'agendamento', true, '{}'),
    (pg_temp.id('ua'), pg_temp.id('c1'), 'Push com url', 'Texto do aviso', 'agendamento', false, '{"url":"/agenda?id=1"}'),
    (pg_temp.id('ua'), pg_temp.id('c1'), 'Push com link', 'x', 'orientacoes', false, '{"link":"/minhas-orientacoes/abc"}'),
    (pg_temp.id('ua'), pg_temp.id('c1'), 'Push link externo', 'x', 'retorno', false, '{"link":"https://golpe.example/x"}'),
    (pg_temp.id('ua'), pg_temp.id('c1'), 'Push sem link', 'x', 'orcamento', false, '{"orcamentoId":"1"}'),
    (pg_temp.id('ub'), pg_temp.id('c1'), 'Push sem aparelho', 'x', 'agendamento', false, '{}');

CREATE TEMP TABLE _corpo AS
SELECT n.titulo, public.fn_push_da_notificacao(n.id) AS c, n.id
  FROM public.notificacoes n
 WHERE n.user_id IN (pg_temp.id('ua'), pg_temp.id('ub')) AND n.titulo LIKE 'Push %';

SELECT pg_temp.ok('C1 leva título, texto, tipo, id e o link do aviso',
    (SELECT c->>'title' = 'Push com url' AND c->>'body' = 'Texto do aviso' AND c->>'tipo' = 'agendamento'
            AND c->>'notificacaoId' = id::text AND c->>'url' = '/agenda?id=1'
            AND c->>'userId' = pg_temp.id('ua')::text
       FROM _corpo WHERE titulo = 'Push com url'),
    (SELECT c::text FROM _corpo WHERE titulo = 'Push com url'));
SELECT pg_temp.ok('C2 sem url, usa o metadata.link do app',
    (SELECT c->>'url' FROM _corpo WHERE titulo = 'Push com link') = '/minhas-orientacoes/abc');
SELECT pg_temp.ok('C3 link de outro site não vai no push',
    (SELECT c ? 'url' AND jsonb_typeof(c->'url') = 'null' FROM _corpo WHERE titulo = 'Push link externo'));
SELECT pg_temp.ok('C4 sem link, url vai nula (o aparelho abre /aviso/<id>)',
    (SELECT jsonb_typeof(c->'url') = 'null' FROM _corpo WHERE titulo = 'Push sem link'));
SELECT pg_temp.ok('C5 número de não lidas conta só as não lidas',
    (SELECT (c->>'naoLidas')::int = 4 FROM _corpo WHERE titulo = 'Push com url'),
    (SELECT c->>'naoLidas' FROM _corpo WHERE titulo = 'Push com url'));
SELECT pg_temp.ok('C6 quem não tem aparelho não gera push',
    (SELECT c IS NULL FROM _corpo WHERE titulo = 'Push sem aparelho'));
SELECT pg_temp.ok('C7 o app não executa fn_push_da_notificacao',
    NOT has_function_privilege('authenticated', 'public.fn_push_da_notificacao(uuid)', 'EXECUTE'));

-- ---------------------------------------------------------------------------
-- Resultado (o erro desfaz tudo); falhas primeiro
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY ok, n)
      INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
