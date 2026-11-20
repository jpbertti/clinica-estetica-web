-- ============================================================================
-- ADMIN POR CLÍNICA (demo) — cria um login de ADMIN para cada clínica do seed.
-- ----------------------------------------------------------------------------
-- Use quando as clínicas JÁ existem (o seed_demo.sql pula clínicas existentes,
-- então não recriaria os admins). Cria/garante:
--   admin.bella-estetica@demo.com  -> Espaço Bella Estética
--   admin.renova@demo.com          -> Clínica Renova
--   admin.studio-aurea@demo.com    -> Studio Áurea
-- Senha de todos: 123456 (e-mail confirmado, loga direto e cai no painel /admin).
--
-- Idempotente: reaproveita auth user/perfil/vínculo se já existirem.
-- Cole no SQL Editor do Supabase e execute.
-- ============================================================================

SET search_path = public, extensions;

DO $$
DECLARE
  v_clin_slug text[] := array['bella-estetica', 'renova', 'studio-aurea'];
  v_clin_nome text[] := array['Espaço Bella Estética', 'Clínica Renova', 'Studio Áurea'];
  i            int;
  v_clinica_id uuid;
  v_email      text;
  v_id         uuid;
BEGIN
  FOR i IN 1..3 LOOP
    SELECT id INTO v_clinica_id FROM public.clinicas WHERE slug = v_clin_slug[i];
    IF v_clinica_id IS NULL THEN
      RAISE NOTICE 'Clínica % não existe — pulando.', v_clin_slug[i];
      CONTINUE;
    END IF;

    v_email := 'admin.' || v_clin_slug[i] || '@demo.com';

    -- 1. Auth user (cria se faltar; não mexe na senha se já existir).
    SELECT id INTO v_id FROM auth.users WHERE email = v_email;
    IF v_id IS NULL THEN
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) VALUES (
        '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
        'authenticated', 'authenticated', v_email,
        crypt('123456', gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', 'Admin ' || v_clin_nome[i], 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
      ) RETURNING id INTO v_id;

      INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
      ) VALUES (
        gen_random_uuid(), v_id,
        jsonb_build_object('sub', v_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
      );
    END IF;

    -- 2. Perfil admin (cria/garante). Remove perfil órfão de mesmo e-mail.
    DELETE FROM public.perfis WHERE email = v_email AND id <> v_id;
    INSERT INTO public.perfis (id, nome_completo, email, tipo, ativo, criado_em, ultimo_login)
    VALUES (v_id, 'Admin ' || v_clin_nome[i], v_email, 'admin', true, now(), now())
    ON CONFLICT (id) DO UPDATE SET tipo = 'admin', ativo = true;

    -- 3. Vínculo admin na clínica.
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_id, v_clinica_id, 'admin')
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = 'admin', ativo = true;

    RAISE NOTICE 'Admin pronto: % (clínica %)', v_email, v_clin_nome[i];
  END LOOP;
END $$;
