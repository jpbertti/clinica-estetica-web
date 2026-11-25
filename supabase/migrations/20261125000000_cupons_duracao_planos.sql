-- ===========================================================================
-- Cupons: duração do desconto e restrição por plano/ciclo (idempotente)
-- ---------------------------------------------------------------------------
--   • cupons.duracao_cobrancas: em quantas cobranças o desconto vale.
--     1 = só a primeira (comportamento antigo), N = as N primeiras,
--     NULL = todas enquanto a assinatura existir.
--   • cupons.planos_ids / cupons.ciclos: NULL = vale para todos.
--   • assinaturas_clinicas.cupom_*: cópia do desconto no momento da assinatura
--     (editar o cupom depois não muda o que a clínica já ganhou).
--   • cupons_aplicacoes: uma linha por cobrança descontada. A chave
--     gateway_payment_id impede descontar a mesma cobrança duas vezes
--     (subscription-create e o webhook podem ver a 1ª cobrança ao mesmo tempo).
-- ===========================================================================

ALTER TABLE public.cupons
    ADD COLUMN IF NOT EXISTS duracao_cobrancas INT DEFAULT 1,
    ADD COLUMN IF NOT EXISTS planos_ids UUID[],
    ADD COLUMN IF NOT EXISTS ciclos TEXT[];

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cupons_duracao_cobrancas_check') THEN
        ALTER TABLE public.cupons
            ADD CONSTRAINT cupons_duracao_cobrancas_check CHECK (duracao_cobrancas IS NULL OR duracao_cobrancas >= 1);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cupons_ciclos_check') THEN
        ALTER TABLE public.cupons
            ADD CONSTRAINT cupons_ciclos_check CHECK (ciclos IS NULL OR ciclos <@ ARRAY['mensal', 'semestral', 'anual']::text[]);
    END IF;
END $$;

ALTER TABLE public.assinaturas_clinicas
    ADD COLUMN IF NOT EXISTS cupom_id UUID REFERENCES public.cupons(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cupom_codigo TEXT,
    ADD COLUMN IF NOT EXISTS cupom_tipo TEXT,
    ADD COLUMN IF NOT EXISTS cupom_valor NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS cupom_cobrancas_restantes INT;

CREATE TABLE IF NOT EXISTS public.cupons_aplicacoes (
    gateway_payment_id TEXT PRIMARY KEY,
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cupom_id           UUID REFERENCES public.cupons(id) ON DELETE SET NULL,
    cupom_codigo       TEXT NOT NULL,
    valor_original     NUMERIC(10,2) NOT NULL,
    desconto           NUMERIC(10,2) NOT NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cupons_aplicacoes_clinica ON public.cupons_aplicacoes(clinica_id);

ALTER TABLE public.cupons_aplicacoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons aplicados: super_admin lê" ON public.cupons_aplicacoes;
CREATE POLICY "Cupons aplicados: super_admin lê" ON public.cupons_aplicacoes
    FOR SELECT TO authenticated USING (public.is_super_admin());

-- Validação para o preview no front. Agora considera o plano e o ciclo escolhidos
-- e devolve a duração. Não consome o cupom.
DROP FUNCTION IF EXISTS public.validar_cupom(text);
CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text, p_plano_id uuid DEFAULT NULL, p_ciclo text DEFAULT NULL)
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
    IF p_plano_id IS NOT NULL AND c.planos_ids IS NOT NULL AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF p_ciclo IS NOT NULL AND c.ciclos IS NOT NULL AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'duracao', c.duracao_cobrancas);
END;
$$;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text, uuid, text) TO anon, authenticated;
