-- ============================================================================
-- Fase 1 — endurecimento final
-- ----------------------------------------------------------------------------
-- 1. formas_pagamento_clinica (cartão da assinatura da clínica): qualquer
--    membro (inclusive profissional) lia gateway_token/gateway_customer_id, e o
--    admin podia gravar direto na tabela. Toda escrita já passa pelas Edge
--    Functions (payment-method / subscription-create, service_role); o app só
--    precisa ler bandeira, final e validade.
-- 2. search_path fixo nas funções que ainda não tinham (linter do Supabase).
-- ============================================================================

-- ── 1. Cartão da assinatura ────────────────────────────────────────────────
DROP POLICY IF EXISTS "Formas: admin gerencia" ON public.formas_pagamento_clinica;
REVOKE ALL ON public.formas_pagamento_clinica FROM anon, authenticated;
GRANT SELECT (id, clinica_id, brand, last4, exp, principal, ativo, criado_em, atualizado_em)
    ON public.formas_pagamento_clinica TO authenticated;
GRANT ALL ON public.formas_pagamento_clinica TO service_role;

-- ── 2. search_path fixo ────────────────────────────────────────────────────
ALTER FUNCTION public.fichas_anamnese_touch()     SET search_path = '';
ALTER FUNCTION public.fn_assfat_touch()           SET search_path = '';
ALTER FUNCTION public.fn_norm_token(TEXT)         SET search_path = '';
ALTER FUNCTION public.fn_pgtx_touch()             SET search_path = '';
ALTER FUNCTION public.formas_pagamento_touch()    SET search_path = '';
ALTER FUNCTION public.fotos_sessoes_touch()       SET search_path = '';
ALTER FUNCTION public.lista_espera_touch()        SET search_path = '';
ALTER FUNCTION public.modelos_ficha_touch()       SET search_path = '';
ALTER FUNCTION public.nfse_touch()                SET search_path = '';
ALTER FUNCTION public.pagamentos_config_touch()   SET search_path = '';
ALTER FUNCTION public.termos_modelo_touch()       SET search_path = '';
