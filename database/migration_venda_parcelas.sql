-- 0009_venda_parcelas.sql
-- Registra em quantas parcelas a venda de produto foi paga (cartão de crédito).
ALTER TABLE public.vendas_produtos
    ADD COLUMN IF NOT EXISTS parcelas INT NOT NULL DEFAULT 1;
