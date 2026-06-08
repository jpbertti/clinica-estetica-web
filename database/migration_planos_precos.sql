-- ============================================================================
-- Migration: preço promocional dos planos
-- ----------------------------------------------------------------------------
-- Adiciona `preco_original` (preço "de", cheio) em planos_assinatura para exibir
-- promoção riscada na landing e no cadastro de clínica, e ajusta os 3 planos
-- para o preço promocional vigente:
--   Starter      de 34,99 por 19,99
--   Pro          de 64,99 por 39,99
--   Empresarial  de 94,99 por 49,99
--
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================================

ALTER TABLE public.planos_assinatura
    ADD COLUMN IF NOT EXISTS preco_original DECIMAL(10,2);

-- Atualiza pelos ids canônicos do seed (estrutura_completa.sql).
UPDATE public.planos_assinatura
   SET preco_original = 34.99, preco_mensal = 19.99
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

UPDATE public.planos_assinatura
   SET preco_original = 64.99, preco_mensal = 39.99
 WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

UPDATE public.planos_assinatura
   SET preco_original = 94.99, preco_mensal = 49.99
 WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

-- Fallback por nome (caso os ids difiram em algum ambiente).
UPDATE public.planos_assinatura SET preco_original = 34.99, preco_mensal = 19.99
 WHERE preco_original IS NULL AND lower(nome) = 'starter';
UPDATE public.planos_assinatura SET preco_original = 64.99, preco_mensal = 39.99
 WHERE preco_original IS NULL AND lower(nome) = 'pro';
UPDATE public.planos_assinatura SET preco_original = 94.99, preco_mensal = 49.99
 WHERE preco_original IS NULL AND lower(nome) = 'empresarial';
