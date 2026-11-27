-- ============================================================================
-- Promoção em produto: preço promocional com prazo ou sem prazo
-- ----------------------------------------------------------------------------
-- Igual aos serviços: preco_promocional com data_inicio_promocao e
-- data_fim_promocao opcionais. Sem início, vale desde já; sem fim, não expira.
-- A guarda da venda (C24/C25) passa a usar o preço que estiver valendo
-- (fn_promo_vigente, a mesma regra dos serviços).
-- Testes: supabase/tests/promocao_produto.sql
-- ============================================================================

ALTER TABLE public.produtos
    ADD COLUMN IF NOT EXISTS preco_promocional    DECIMAL(10,2),
    ADD COLUMN IF NOT EXISTS data_inicio_promocao TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS data_fim_promocao    TIMESTAMPTZ;

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_promocao;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_promocao CHECK (
        (preco_promocional IS NULL OR (preco_promocional > 0 AND preco_promocional < preco_venda))
        AND (data_inicio_promocao IS NULL OR data_fim_promocao IS NULL
             OR data_fim_promocao >= data_inicio_promocao)
    );

-- Preço da venda: o promocional quando estiver valendo. A coluna devolvida
-- continua chamada preco_venda para a guarda não mudar.
CREATE OR REPLACE FUNCTION public.fn_produto_para_venda(p_produto UUID)
RETURNS TABLE (clinica_id UUID, preco_venda NUMERIC, estoque_atual INT)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.clinica_id,
           public.fn_promo_vigente(p.preco_venda, p.preco_promocional,
                                   p.data_inicio_promocao, p.data_fim_promocao),
           COALESCE(p.estoque_atual, 0)
      FROM public.produtos p WHERE p.id = p_produto
       FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION public.fn_produto_para_venda(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_produto_para_venda(UUID) TO authenticated, service_role;
