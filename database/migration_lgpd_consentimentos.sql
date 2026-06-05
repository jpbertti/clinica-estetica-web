-- ============================================================================
-- LGPD — Registro de consentimento (aceite de Política de Privacidade e Termos).
-- Guarda quem aceitou, qual versão e quando. Inserção via RPC SECURITY DEFINER
-- (funciona no cadastro, antes mesmo do login). Idempotente.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.consentimentos (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    email        TEXT NOT NULL,
    documento    TEXT NOT NULL,            -- ex.: 'privacidade_termos'
    versao       TEXT NOT NULL,            -- ex.: '2026-06-04'
    contexto     TEXT,                     -- ex.: 'cadastro_cliente' | 'cadastro_clinica'
    user_agent   TEXT,
    aceito_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consentimentos_user ON public.consentimentos(user_id);
CREATE INDEX IF NOT EXISTS idx_consentimentos_email ON public.consentimentos(lower(email));

ALTER TABLE public.consentimentos ENABLE ROW LEVEL SECURITY;

-- O titular vê os próprios consentimentos; super admin vê todos (auditoria).
DROP POLICY IF EXISTS "Consent: titular le" ON public.consentimentos;
CREATE POLICY "Consent: titular le" ON public.consentimentos
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id OR public.is_super_admin());

-- Inserção só via RPC (SECURITY DEFINER) — sem policy de INSERT direto.

CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID;
    v_id  UUID;
BEGIN
    SELECT id INTO v_uid FROM public.perfis WHERE lower(email) = lower(p_email) LIMIT 1;
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, p_email, p_documento, p_versao, p_contexto, p_user_agent)
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
