-- ============================================================================
-- Migration: dados do cartão salvo da assinatura da clínica (mensalidade)
-- ----------------------------------------------------------------------------
-- Guarda apenas o que é seguro exibir (bandeira, últimos 4 dígitos e validade)
-- para mostrar o cartão cadastrado na tela de Assinatura. Os dados sensíveis
-- ficam tokenizados no Asaas — nunca armazenamos número completo nem CVV.
--
-- Idempotente.
-- ============================================================================
ALTER TABLE public.assinaturas_clinicas
    ADD COLUMN IF NOT EXISTS card_brand TEXT,
    ADD COLUMN IF NOT EXISTS card_last4 TEXT,
    ADD COLUMN IF NOT EXISTS card_exp   TEXT;  -- "MM/AA"
