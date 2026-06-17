-- ===========================================================================
-- migration_cupons.sql  (idempotente)
-- ---------------------------------------------------------------------------
-- Cupons de desconto da MENSALIDADE (fluxo 2 — clínica → plataforma).
-- Criados pelo SUPER ADMIN; aplicados na 1ª cobrança ao assinar (% ou R$).
--   • Tabela cupons (RLS: só super_admin gerencia).
--   • RPC validar_cupom(codigo) — pública (anon/authenticated) para preview no
--     cadastro/assinatura, sem expor a tabela inteira.
-- O consumo (incremento de usos) é feito pela Edge Function subscription-create
-- (service role) quando o desconto é de fato aplicado.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.cupons (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo        TEXT NOT NULL UNIQUE,
    tipo          TEXT NOT NULL CHECK (tipo IN ('percentual', 'reais')),
    valor         NUMERIC(10,2) NOT NULL CHECK (valor > 0),
    descricao     TEXT,
    ativo         BOOLEAN NOT NULL DEFAULT true,
    validade      DATE,
    max_usos      INT,
    usos          INT NOT NULL DEFAULT 0,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cupons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons: super_admin gerencia" ON public.cupons;
CREATE POLICY "Cupons: super_admin gerencia" ON public.cupons
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Valida um cupom (para preview no front). Não consome.
CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE c RECORD;
BEGIN
    SELECT * INTO c FROM public.cupons WHERE upper(codigo) = upper(btrim(p_codigo)) LIMIT 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); END IF;
    IF NOT c.ativo THEN RETURN jsonb_build_object('ok', false, 'motivo', 'inativo'); END IF;
    IF c.validade IS NOT NULL AND c.validade < current_date THEN RETURN jsonb_build_object('ok', false, 'motivo', 'expirado'); END IF;
    IF c.max_usos IS NOT NULL AND c.usos >= c.max_usos THEN RETURN jsonb_build_object('ok', false, 'motivo', 'esgotado'); END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor);
END;
$$;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text) TO anon, authenticated;
