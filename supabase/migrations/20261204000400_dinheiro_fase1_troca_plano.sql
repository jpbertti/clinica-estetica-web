-- ============================================================================
-- Dinheiro, fase 1, item 1.5 (Avaliação geral, H3): troca de plano com proração
-- ----------------------------------------------------------------------------
-- Antes, subscription-manage mudava o plano_id na hora e o preço só no próximo
-- vencimento. O upgrade liberava o plano maior sem cobrar nada até lá; o
-- downgrade tirava na hora recursos que a clínica já tinha pago.
--
-- Agora cada troca pedida vira uma linha em assinaturas_trocas:
--   - 'upgrade': a diferença proporcional é cobrada à parte (gateway_payment_id).
--     O plano só muda quando o asaas-platform-webhook confirma esse pagamento.
--   - 'agendada' (downgrade ou troca de ciclo): o plano muda quando a cobrança
--     do período seguinte (vencimento >= vale_em) é paga.
-- Uma troca aguardando por clínica (índice único). Teste grátis e diferença
-- abaixo de R$ 5 continuam trocando na hora, sem linha aguardando.
--
-- Só as Edge Functions (service_role) gravam. O admin da clínica lê.
--
-- Teste: supabase/tests/dinheiro_fase1_troca_plano.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.assinaturas_trocas (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    tipo               TEXT NOT NULL CHECK (tipo IN ('upgrade', 'agendada')),
    plano_id_de        UUID REFERENCES public.planos_assinatura(id) ON DELETE SET NULL,
    ciclo_de           TEXT,
    -- Valor da recorrência antes da troca (para desfazer a agendada).
    valor_ciclo_de     NUMERIC(10,2),
    plano_id           UUID NOT NULL REFERENCES public.planos_assinatura(id),
    ciclo              TEXT NOT NULL CHECK (ciclo IN ('mensal', 'semestral', 'anual')),
    -- Valor cheio do novo ciclo (o que a recorrência passa a cobrar).
    valor_ciclo        NUMERIC(10,2) NOT NULL CHECK (valor_ciclo >= 0),
    -- Upgrade: diferença proporcional cobrada à parte.
    diferenca          NUMERIC(10,2) CHECK (diferenca IS NULL OR diferenca >= 0),
    gateway_payment_id TEXT UNIQUE,
    url_fatura         TEXT,
    -- Agendada: a partir de quando vale (fim do período pago).
    vale_em            TIMESTAMPTZ,
    status             TEXT NOT NULL DEFAULT 'aguardando'
                       CHECK (status IN ('aguardando', 'aplicada', 'cancelada', 'vencida')),
    criado_por         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    aplicada_em        TIMESTAMPTZ,
    CHECK (tipo <> 'agendada' OR vale_em IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_assinaturas_trocas_uma_aguardando
    ON public.assinaturas_trocas(clinica_id) WHERE status = 'aguardando';
CREATE INDEX IF NOT EXISTS idx_assinaturas_trocas_clinica
    ON public.assinaturas_trocas(clinica_id, criado_em DESC);

ALTER TABLE public.assinaturas_trocas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assinaturas_trocas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.assinaturas_trocas TO authenticated;
GRANT ALL ON public.assinaturas_trocas TO service_role;
DROP POLICY IF EXISTS "Trocas de plano: admin da clínica vê" ON public.assinaturas_trocas;
CREATE POLICY "Trocas de plano: admin da clínica vê" ON public.assinaturas_trocas
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ----------------------------------------------------------------------------
-- Efetiva o plano e o ciclo na assinatura. O cupom restrito a outros planos
-- ou ciclos deixa de valer (a mesma regra que a Edge Function já usava).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_troca_plano_efetivar(p_clinica UUID, p_plano UUID, p_ciclo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_perde BOOLEAN;
BEGIN
    SELECT c.id IS NOT NULL AND (
               (COALESCE(cardinality(c.planos_ids), 0) > 0 AND NOT (p_plano = ANY (c.planos_ids)))
            OR (COALESCE(cardinality(c.ciclos), 0) > 0 AND NOT (p_ciclo = ANY (c.ciclos))))
      INTO v_perde
      FROM public.assinaturas_clinicas a
      LEFT JOIN public.cupons c ON c.id = a.cupom_id
     WHERE a.clinica_id = p_clinica;

    UPDATE public.assinaturas_clinicas
       SET plano_id = p_plano,
           ciclo = p_ciclo,
           cupom_id = CASE WHEN v_perde THEN NULL ELSE cupom_id END,
           cupom_codigo = CASE WHEN v_perde THEN NULL ELSE cupom_codigo END,
           cupom_tipo = CASE WHEN v_perde THEN NULL ELSE cupom_tipo END,
           cupom_valor = CASE WHEN v_perde THEN NULL ELSE cupom_valor END,
           cupom_cobrancas_restantes = CASE WHEN v_perde THEN NULL ELSE cupom_cobrancas_restantes END,
           atualizado_em = now()
     WHERE clinica_id = p_clinica;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_troca_plano_efetivar(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_troca_plano_efetivar(UUID, UUID, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- Chamada pelo webhook a cada pagamento confirmado da clínica. Aplica:
--   - o upgrade cuja cobrança da diferença é este pagamento;
--   - a troca agendada, quando o pagamento é do período em que ela vale.
-- Devolve a troca aplicada (JSON) ou NULL. Aplicar duas vezes não muda nada.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_troca_plano_no_pagamento(
    p_clinica UUID,
    p_payment_id TEXT,
    p_vencimento DATE
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.assinaturas_trocas;
BEGIN
    SELECT * INTO v
      FROM public.assinaturas_trocas t
     WHERE t.clinica_id = p_clinica
       AND t.status = 'aguardando'
       AND (   (t.tipo = 'upgrade' AND t.gateway_payment_id = p_payment_id)
            OR (t.tipo = 'agendada' AND p_vencimento IS NOT NULL
                AND p_vencimento >= (t.vale_em AT TIME ZONE 'UTC')::date))
     FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    PERFORM public.fn_troca_plano_efetivar(v.clinica_id, v.plano_id, v.ciclo);
    UPDATE public.assinaturas_trocas
       SET status = 'aplicada', aplicada_em = now()
     WHERE id = v.id;

    RETURN jsonb_build_object(
        'id', v.id, 'tipo', v.tipo, 'plano_id', v.plano_id,
        'ciclo', v.ciclo, 'valor_ciclo', v.valor_ciclo);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_troca_plano_no_pagamento(UUID, TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_troca_plano_no_pagamento(UUID, TEXT, DATE) TO service_role;
