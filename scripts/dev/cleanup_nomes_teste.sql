-- ============================================================================
-- LIMPEZA — nomes de usuários de teste (remove sufixos) + cargo padrão
-- ----------------------------------------------------------------------------
-- Rode no SQL Editor do Supabase. IDEMPOTENTE.
--   1. Remove os sufixos "(Teste)", "(Profissional)", "(Admin)" dos nomes.
--   2. Preenche cargo 'Esteticista' para profissionais que estejam sem cargo.
-- ============================================================================

-- 1. Tira os sufixos entre parênteses no fim do nome
UPDATE public.perfis
SET nome_completo = BTRIM(regexp_replace(nome_completo, '\s*\((Teste|Profissional|Admin)\)\s*$', ''))
WHERE nome_completo ~ '\((Teste|Profissional|Admin)\)\s*$';

-- 2. Define um cargo padrão para profissionais sem cargo
UPDATE public.perfis
SET cargo = 'Esteticista'
WHERE tipo = 'profissional'
  AND (cargo IS NULL OR BTRIM(cargo) = '');
