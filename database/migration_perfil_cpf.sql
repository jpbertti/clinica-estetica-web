-- ============================================================================
-- Migration: CPF no perfil do cliente (para pagamentos online)
-- ----------------------------------------------------------------------------
-- O gateway (Asaas) exige CPF/CNPJ para criar a cobrança. Guardamos o CPF do
-- cliente em `perfis.cpf` (coletado uma única vez no checkout online). A coluna
-- é apenas armazenamento; a UI não expõe o CPF de volta ao cliente.
--
-- O cliente atualiza o próprio CPF via RLS já existente ("Perfis: atualizar próprio").
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================================

ALTER TABLE public.perfis
    ADD COLUMN IF NOT EXISTS cpf TEXT;
