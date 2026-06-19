-- ============================================================================
-- CONSERTA / GARANTE O SUPER ADMIN  (joaobertty@gmail.com / 123456)
-- ----------------------------------------------------------------------------
-- Resolve o erro "Não há nenhuma conta ativa com este e-mail" — que acontece
-- quando a conta de AUTH existe mas falta a linha em `public.perfis`
-- (ou está com ativo=false / tipo errado).
--
-- Idempotente e seguro em qualquer estado:
--   * sem conta  -> cria auth.users + identity + perfil
--   * com conta  -> redefine a senha p/ 123456, confirma e-mail e
--                   (re)cria o perfil como super_admin ativo
--
-- Cole no SQL Editor do Supabase e execute.
-- ============================================================================

SET search_path = public, extensions;

-- (Opcional) Diagnóstico — rode sozinho pra ver o estado atual:
-- SELECT u.id, u.email, (u.encrypted_password IS NOT NULL) AS tem_senha,
--        u.email_confirmed_at, p.tipo, p.ativo
-- FROM auth.users u
-- LEFT JOIN public.perfis p ON p.id = u.id
-- WHERE u.email = 'joaobertty@gmail.com';

DO $$
DECLARE
  v_email text := 'joaobertty@gmail.com';
  v_pass  text := '123456';
  v_nome  text := 'João Bertty';
  v_id    uuid;
BEGIN
  SELECT id INTO v_id FROM auth.users WHERE email = v_email;

  IF v_id IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, last_sign_in_at,
      raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      gen_random_uuid(),
      'authenticated', 'authenticated',
      v_email,
      crypt(v_pass, gen_salt('bf')),
      now(), now(),
      jsonb_build_object('provider', 'email', 'providers', array['email']),
      jsonb_build_object('full_name', v_nome, 'tipo', 'super_admin'),
      false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_id;
  ELSE
    -- Já existe: garante senha conhecida + e-mail confirmado.
    UPDATE auth.users
       SET encrypted_password = crypt(v_pass, gen_salt('bf')),
           email_confirmed_at = COALESCE(email_confirmed_at, now()),
           updated_at         = now()
     WHERE id = v_id;
  END IF;

  -- Identidade (provider 'email') — cria se faltar.
  IF NOT EXISTS (
    SELECT 1 FROM auth.identities
    WHERE provider = 'email' AND provider_id = v_email
  ) THEN
    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    ) VALUES (
      gen_random_uuid(), v_id,
      jsonb_build_object('sub', v_id::text, 'email', v_email),
      'email', now(), now(), now(), v_email
    );
  END IF;

  -- Perfil super_admin (cria/atualiza). Remove perfil órfão de mesmo e-mail.
  DELETE FROM public.perfis WHERE email = v_email AND id <> v_id;

  INSERT INTO public.perfis (id, nome_completo, email, tipo, ativo, criado_em, ultimo_login)
  VALUES (v_id, v_nome, v_email, 'super_admin', true, now(), now())
  ON CONFLICT (id) DO UPDATE SET
    tipo  = 'super_admin',
    ativo = true,
    nome_completo = COALESCE(public.perfis.nome_completo, EXCLUDED.nome_completo);

  RAISE NOTICE 'Super admin OK: % (% / %)', v_id, v_email, v_pass;
END $$;
