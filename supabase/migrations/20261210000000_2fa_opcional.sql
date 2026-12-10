-- ============================================================================
-- Verificação em duas etapas (2FA) opcional
-- ----------------------------------------------------------------------------
-- O 2FA é sempre opcional (Google Authenticator ou outro app TOTP). Quem ativa
-- passa a precisar do código para ter acesso de equipe: com só a senha
-- (sessão aal1), as funções de permissão abaixo dizem "não", então uma senha
-- vazada não lê dados da clínica nem pela API. Quem não ativou segue igual, e
-- um cadastro de 2FA pela metade (fator não verificado) não tranca ninguém.
--
-- O super admin remove o 2FA de quem perdeu o celular (super_remover_2fa).
--
-- Teste: supabase/tests/seguranca_2fa.sql
-- ============================================================================

-- A sessão atende o 2FA da pessoa? Sem usuário (service role, cron): sim.
CREATE OR REPLACE FUNCTION public.mfa_ok()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NULL
        OR COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
        OR NOT EXISTS (
            SELECT 1 FROM auth.mfa_factors f
             WHERE f.user_id = auth.uid() AND f.status = 'verified'
        );
$$;
REVOKE ALL ON FUNCTION public.mfa_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mfa_ok() TO anon, authenticated, service_role;

-- As funções de permissão passam a exigir o 2FA de quem o ativou.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN public.mfa_ok() AND EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo = 'super_admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_profissional()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN public.mfa_ok() AND EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo IN ('profissional','admin')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_admin(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.papel = 'admin'
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_member(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
          AND COALESCE((pc.permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('super.remover_dois_fatores_sem_permissao', 'Só o super admin remove a verificação em duas etapas.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- Super admin (com o próprio 2FA atendido) remove o 2FA de quem perdeu o
-- celular. Devolve quantos fatores apagou; a pessoa volta a entrar só com a senha.
CREATE OR REPLACE FUNCTION public.super_remover_2fa(p_usuario UUID)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_qtd INT;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION '%', public.msg('super.remover_dois_fatores_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id = p_usuario;
    GET DIAGNOSTICS v_qtd = ROW_COUNT;
    RETURN v_qtd;
END;
$$;
REVOKE ALL ON FUNCTION public.super_remover_2fa(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_remover_2fa(UUID) TO authenticated, service_role;
