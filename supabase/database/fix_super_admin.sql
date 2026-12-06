-- ============================================================================
-- CONSERTA / GARANTE UM SUPER ADMIN
-- ----------------------------------------------------------------------------
-- Resolve o erro "Não há nenhuma conta ativa com este e-mail", que acontece
-- quando a conta de AUTH existe mas falta a linha em `public.perfis`
-- (ou está com ativo=false / tipo errado).
--
-- Este script NÃO cria conta nem define senha. Senha em arquivo versionado
-- vira senha pública (ver auditoria de segurança, C23).
--
-- Como usar:
--   1. Se a conta ainda não existe: Supabase > Authentication > Users >
--      "Add user", com e-mail e uma senha forte (gerenciador de senhas).
--      Se esqueceu a senha: na mesma tela, "Send password recovery".
--   2. Troque o e-mail de exemplo abaixo (v_email) pelo e-mail da conta.
--   3. Cole no SQL Editor do Supabase e execute.
--   4. Ative o MFA da conta no primeiro login.
-- ============================================================================

SET search_path = public, extensions;

DO $$
DECLARE
  v_email text := 'troque-pelo-email@exemplo.invalid';
  v_id    uuid;
  v_nome  text;
BEGIN
  IF v_email LIKE '%@exemplo.invalid' THEN
    RAISE EXCEPTION 'Troque v_email pelo e-mail da conta antes de rodar.';
  END IF;

  SELECT id, COALESCE(raw_user_meta_data->>'full_name', split_part(v_email, '@', 1))
    INTO v_id, v_nome
    FROM auth.users WHERE lower(email) = lower(v_email);

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Conta % não existe no Auth. Crie em Authentication > Users > Add user.', v_email;
  END IF;

  -- Perfil super_admin (cria/atualiza). Remove perfil órfão de mesmo e-mail.
  DELETE FROM public.perfis WHERE lower(email) = lower(v_email) AND id <> v_id;

  INSERT INTO public.perfis (id, nome_completo, email, tipo, ativo, criado_em, ultimo_login)
  VALUES (v_id, v_nome, v_email, 'super_admin', true, now(), now())
  ON CONFLICT (id) DO UPDATE SET
    tipo  = 'super_admin',
    ativo = true,
    nome_completo = COALESCE(public.perfis.nome_completo, EXCLUDED.nome_completo);

  RAISE NOTICE 'Super admin garantido: % (%)', v_id, v_email;
END $$;
