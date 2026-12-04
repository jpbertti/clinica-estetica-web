-- ============================================================================
-- Fase 2, item 2.21 (Banca 28/11, C13): estoque de produto nunca negativo
-- ----------------------------------------------------------------------------
-- O formulário aceitava "-5" e o banco gravava. Agora estoque atual e mínimo
-- precisam ser >= 0. Produto que já estava negativo (vendas antigas, antes da
-- trava de quantidade) volta para 0, com um 'ajuste' no histórico de estoque
-- para a clínica ver o que mudou.
--
-- Teste: supabase/tests/estoque_nao_negativo.sql
-- ============================================================================

INSERT INTO public.historico_estoque (produto_id, clinica_id, tipo_movimentacao, quantidade, motivo)
SELECT p.id, p.clinica_id, 'ajuste', -p.estoque_atual,
       'Estoque negativo corrigido para 0 (04/12/2026).'
  FROM public.produtos p
 WHERE p.estoque_atual < 0;

UPDATE public.produtos SET estoque_atual = 0 WHERE estoque_atual < 0;
UPDATE public.produtos SET estoque_minimo = 0 WHERE estoque_minimo < 0;

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_estoque_atual;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_estoque_atual CHECK (estoque_atual IS NULL OR estoque_atual >= 0);

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_estoque_minimo;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_estoque_minimo CHECK (estoque_minimo IS NULL OR estoque_minimo >= 0);
