-- ============================================================================
-- MIGRATION — adiciona `codigo_barras` em public.produtos
-- ----------------------------------------------------------------------------
-- Idempotente: pode rodar várias vezes sem erro.
-- Rode no SQL Editor do Supabase.
-- ============================================================================

alter table public.produtos
    add column if not exists codigo_barras text;
