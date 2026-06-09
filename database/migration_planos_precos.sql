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

-- Atualiza pelos ids canônicos do seed (estrutura_completa.sql): preços, limites
-- de profissionais e a lista de recursos exibida nos cards.
UPDATE public.planos_assinatura
   SET preco_original = 34.99, preco_mensal = 19.99, max_profissionais = 3,
       recursos = '["3 profissionais", "1 administrador", "Agendamento online", "Lembretes no WhatsApp"]'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

UPDATE public.planos_assinatura
   SET preco_original = 64.99, preco_mensal = 39.99, max_profissionais = 10,
       recursos = '["10 profissionais", "3 administradores", "Tudo do Starter", "Pacotes e produtos", "Relatórios avançados"]'::jsonb
 WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

UPDATE public.planos_assinatura
   SET preco_original = 94.99, preco_mensal = 49.99, max_profissionais = 20,
       recursos = '["20 profissionais", "5 administradores", "Acesso a todos os recursos", "NF-e", "Integração WhatsApp", "Relatórios completos"]'::jsonb
 WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

-- Fallback por nome (caso os ids difiram em algum ambiente).
UPDATE public.planos_assinatura SET preco_original = 34.99, preco_mensal = 19.99
 WHERE preco_original IS NULL AND lower(nome) = 'starter';
UPDATE public.planos_assinatura SET preco_original = 64.99, preco_mensal = 39.99
 WHERE preco_original IS NULL AND lower(nome) = 'pro';
UPDATE public.planos_assinatura SET preco_original = 94.99, preco_mensal = 49.99
 WHERE preco_original IS NULL AND lower(nome) = 'empresarial';
