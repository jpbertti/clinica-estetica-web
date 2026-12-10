-- ============================================================================
-- Testes: verificação em duas etapas (2FA) opcional.
-- Quem ativou o 2FA só tem acesso de equipe com a sessão verificada (aal2);
-- quem não ativou segue como antes.
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/seguranca_2fa.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

-- Sessão de `p_user` com o nível de verificação `p_aal` (aal1 = só senha).
CREATE FUNCTION pg_temp.como(p_user UUID, p_aal TEXT DEFAULT 'aal1') RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.fator(p_user UUID, p_status TEXT) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
    VALUES (gen_random_uuid(), p_user, 'teste-' || p_status, 'totp', p_status::auth.factor_status, now(), now(), 'segredo');
$$;

DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID;
    s1 UUID := '00000000-0000-4000-a000-0000000000f1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    -- Super admin de teste
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', s1, 'authenticated', 'authenticated',
            'teste.super@2fa.test', '', now(), now(), now(), '{}', '{"full_name":"Super 2FA"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (s1, 'Super 2FA', 'teste.super@2fa.test', 'super_admin')
    ON CONFLICT (id) DO UPDATE SET tipo = 'super_admin';

    -- Começa sem nenhum fator nos usuários do teste
    DELETE FROM auth.mfa_factors WHERE user_id IN (a1, p1, s1);

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('s1', s1);
END $$;

-- ── sem 2FA: nada muda ─────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'), 'aal1');
SELECT pg_temp.ok('F1 admin sem 2FA entra só com a senha',
    public.is_clinic_admin(pg_temp.id('c1')) AND public.is_clinic_member(pg_temp.id('c1'))
    AND public.has_permissao(pg_temp.id('c1'), 'financeiro'));
RESET ROLE;

-- ── 2FA ainda não confirmado não tranca ninguém ────────────────────────────
SELECT pg_temp.fator(pg_temp.id('a1'), 'unverified');
SELECT pg_temp.como(pg_temp.id('a1'), 'aal1');
SELECT pg_temp.ok('F2 cadastro de 2FA pela metade não bloqueia', public.is_clinic_admin(pg_temp.id('c1')));
RESET ROLE;

-- ── 2FA ativo: só a senha não basta ────────────────────────────────────────
SELECT pg_temp.fator(pg_temp.id('a1'), 'verified');
SELECT pg_temp.como(pg_temp.id('a1'), 'aal1');
SELECT pg_temp.ok('F3 admin com 2FA e só a senha: não é admin',
    NOT public.is_clinic_admin(pg_temp.id('c1')));
SELECT pg_temp.ok('F4 ... nem membro, nem com permissão, nem profissional',
    NOT public.is_clinic_member(pg_temp.id('c1'))
    AND NOT public.has_permissao(pg_temp.id('c1'), 'financeiro')
    AND NOT public.is_profissional());
SELECT pg_temp.ok('F5 ... e não lê as taxas da clínica', count(*) = 0)
  FROM public.config_financeira(pg_temp.id('c1'));
SELECT pg_temp.ok('F6 ... mas ainda lê o próprio perfil (para a tela do código)', count(*) = 1)
  FROM public.perfis WHERE id = pg_temp.id('a1');
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('a1'), 'aal2');
SELECT pg_temp.ok('F7 com o código (aal2) volta a ter acesso',
    public.is_clinic_admin(pg_temp.id('c1')) AND public.is_clinic_member(pg_temp.id('c1'))
    AND public.is_profissional());
SELECT pg_temp.ok('F8 ... e lê as taxas', count(*) = 1)
  FROM public.config_financeira(pg_temp.id('c1'));
RESET ROLE;

-- ── o 2FA de um não afeta o outro ──────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('p1'), 'aal1');
SELECT pg_temp.ok('F9 profissional sem 2FA não é afetado', public.is_clinic_member(pg_temp.id('c1')));
RESET ROLE;

-- ── super admin ────────────────────────────────────────────────────────────
SELECT pg_temp.fator(pg_temp.id('s1'), 'verified');
SELECT pg_temp.como(pg_temp.id('s1'), 'aal1');
SELECT pg_temp.ok('F10 super admin com 2FA e só a senha: não é super', NOT public.is_super_admin());
DO $$ BEGIN
    PERFORM public.super_remover_2fa(pg_temp.id('a1'));
    PERFORM pg_temp.ok('F11 super sem o código não remove 2FA de ninguém', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('F11 super sem o código não remove 2FA de ninguém', true);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('a1'), 'aal2');
DO $$ BEGIN
    PERFORM public.super_remover_2fa(pg_temp.id('p1'));
    PERFORM pg_temp.ok('F12 admin de clínica não remove 2FA', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('F12 admin de clínica não remove 2FA', true);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('s1'), 'aal2');
SELECT pg_temp.ok('F13 super com o código remove o 2FA de quem perdeu o celular',
    public.super_remover_2fa(pg_temp.id('a1')) = 2);
RESET ROLE;
SELECT pg_temp.ok('F14 fatores removidos', count(*) = 0)
  FROM auth.mfa_factors WHERE user_id = pg_temp.id('a1');
SELECT pg_temp.como(pg_temp.id('a1'), 'aal1');
SELECT pg_temp.ok('F15 depois disso entra de novo só com a senha', public.is_clinic_admin(pg_temp.id('c1')));
RESET ROLE;

-- ── servidor (sem usuário) segue igual ─────────────────────────────────────
SELECT pg_temp.ok('F16 sem usuário (service role / cron) mfa_ok é true', public.mfa_ok());

-- Resultado (o erro desfaz tudo)
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
