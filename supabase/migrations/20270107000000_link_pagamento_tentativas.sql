-- ============================================================================
-- Item 14.3, PR B: limite de tentativas da página pública de pagamento.
--
-- A Edge Function pagar-cobranca não pede login (basta o token do link). Para
-- ninguém criar cobranças sem parar no Asaas da clínica, cada pedido de Pix ou
-- de cartão conta uma tentativa por IP (guardado só como hash) e por link:
--   * no máximo 20 por IP em 1 hora;
--   * no máximo 15 por link em 1 hora.
-- Reaproveitar o Pix ou o cartão pendente também conta (é o mesmo pedido).
--
-- Teste: supabase/tests/link_pagamento_tentativas.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cobranca_avulsa_tentativas (
    id          BIGSERIAL PRIMARY KEY,
    ip_hash     TEXT NOT NULL CHECK (char_length(ip_hash) <= 128),
    cobranca_id UUID NOT NULL REFERENCES public.cobrancas_avulsas(id) ON DELETE CASCADE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cobranca_tentativas_ip
    ON public.cobranca_avulsa_tentativas (ip_hash, criado_em);
CREATE INDEX IF NOT EXISTS idx_cobranca_tentativas_cobranca
    ON public.cobranca_avulsa_tentativas (cobranca_id, criado_em);

ALTER TABLE public.cobranca_avulsa_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cobranca_avulsa_tentativas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cobranca_avulsa_tentativas TO service_role;

-- Registra a tentativa e diz se ela pode seguir.
CREATE OR REPLACE FUNCTION public.cobranca_avulsa_tentativa(p_ip_hash TEXT, p_cobranca UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ip TEXT := left(COALESCE(NULLIF(btrim(p_ip_hash), ''), 'sem-ip'), 128);
BEGIN
    IF p_cobranca IS NULL THEN RETURN false; END IF;
    -- Guarda só o necessário para a janela de 1 hora.
    DELETE FROM public.cobranca_avulsa_tentativas WHERE criado_em < now() - interval '1 day';

    IF (SELECT count(*) FROM public.cobranca_avulsa_tentativas
         WHERE ip_hash = v_ip AND criado_em > now() - interval '1 hour') >= 20
       OR (SELECT count(*) FROM public.cobranca_avulsa_tentativas
            WHERE cobranca_id = p_cobranca AND criado_em > now() - interval '1 hour') >= 15 THEN
        RETURN false;
    END IF;

    INSERT INTO public.cobranca_avulsa_tentativas (ip_hash, cobranca_id) VALUES (v_ip, p_cobranca);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cobranca_avulsa_tentativa(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cobranca_avulsa_tentativa(TEXT, UUID) TO service_role;
