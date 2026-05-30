-- ============================================================================
-- MIGRAÇÃO — Endereço estruturado da clínica (configurações do admin)
-- ----------------------------------------------------------------------------
-- IDEMPOTENTE. Rode no SQL Editor do Supabase. NÃO apaga dados.
-- Adiciona campos estruturados em configuracoes_clinica. A coluna `endereco`
-- (texto) continua existindo e é preenchida pelo app com o endereço composto,
-- mantendo compatibilidade com a vitrine/mapa.
-- ============================================================================

ALTER TABLE public.configuracoes_clinica
    ADD COLUMN IF NOT EXISTS cep    TEXT,
    ADD COLUMN IF NOT EXISTS rua    TEXT,
    ADD COLUMN IF NOT EXISTS numero TEXT,
    ADD COLUMN IF NOT EXISTS bairro TEXT,
    ADD COLUMN IF NOT EXISTS cidade TEXT,
    ADD COLUMN IF NOT EXISTS uf     TEXT;
