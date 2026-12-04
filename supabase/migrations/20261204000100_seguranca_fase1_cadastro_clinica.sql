-- ============================================================================
-- Segurança, fase 1, item 1.2 (Banca 28/11, hacker 2): cadastro de clínica
-- ----------------------------------------------------------------------------
-- register_clinic_owner era chamável por visitante sem login (GRANT ... TO
-- anon). Um script criava contas sem limite, cada uma com 30 dias de teste e
-- admin de uma clínica própria.
--
-- Correção:
-- 1. Só o servidor (service_role) chama register_clinic_owner. O app usa a
--    Edge Function cadastrar-clinica, que confere o CAPTCHA (Cloudflare
--    Turnstile) e o limite de tentativas antes de cadastrar.
-- 2. cadastro_clinica_tentativa: no máximo 5 tentativas por IP por hora,
--    20 por IP por dia e 3 por e-mail por dia. O IP fica só como hash.
-- 3. Slug da clínica com formato fixo: 3 a 60 caracteres, letras minúsculas,
--    números e hífens simples (H6). NOT VALID: vale para clínica nova e para
--    mudança de slug, sem barrar dado antigo.
--
-- Ainda não: a confirmação de e-mail obrigatória depende do SMTP próprio
-- (item 1.4, à espera do domínio).
--
-- Teste: supabase/tests/seguranca_fase1_cadastro_clinica.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Só o servidor cadastra clínica
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Limite de tentativas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cadastro_clinica_tentativas (
    id         BIGSERIAL PRIMARY KEY,
    ip_hash    TEXT NOT NULL,
    email      TEXT NOT NULL,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cadastro_tentativas_ip
    ON public.cadastro_clinica_tentativas(ip_hash, criado_em);
CREATE INDEX IF NOT EXISTS idx_cadastro_tentativas_email
    ON public.cadastro_clinica_tentativas(email, criado_em);

ALTER TABLE public.cadastro_clinica_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cadastro_clinica_tentativas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cadastro_clinica_tentativas TO service_role;

-- Registra a tentativa e diz se ela pode seguir.
CREATE OR REPLACE FUNCTION public.cadastro_clinica_tentativa(p_ip_hash TEXT, p_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ip    TEXT := COALESCE(NULLIF(btrim(p_ip_hash), ''), 'sem-ip');
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
BEGIN
    -- Guarda só o necessário para as janelas de 1 hora e 1 dia.
    DELETE FROM public.cadastro_clinica_tentativas WHERE criado_em < now() - interval '2 days';

    IF (SELECT count(*) FROM public.cadastro_clinica_tentativas
         WHERE ip_hash = v_ip AND criado_em > now() - interval '1 hour') >= 5
       OR (SELECT count(*) FROM public.cadastro_clinica_tentativas
            WHERE ip_hash = v_ip AND criado_em > now() - interval '1 day') >= 20
       OR (SELECT count(*) FROM public.cadastro_clinica_tentativas
            WHERE email = v_email AND criado_em > now() - interval '1 day') >= 3 THEN
        RETURN false;
    END IF;

    INSERT INTO public.cadastro_clinica_tentativas (ip_hash, email) VALUES (v_ip, v_email);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastro_clinica_tentativa(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cadastro_clinica_tentativa(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Formato do slug
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinicas DROP CONSTRAINT IF EXISTS chk_clinicas_slug_formato;
ALTER TABLE public.clinicas ADD CONSTRAINT chk_clinicas_slug_formato
    CHECK (length(slug) BETWEEN 3 AND 60 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') NOT VALID;
