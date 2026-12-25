-- ============================================================================
-- Auditoria de dezembro, P-03 e P-04: mensalidade da clínica
-- ----------------------------------------------------------------------------
-- P-03: assinar de novo gravava o plano, o ciclo e o vencimento novos ANTES do
--       pagamento. A clínica ficava com o plano maior sem pagar.
--       Agora, fora do teste grátis, a contratação vira uma linha 'aguardando'
--       em assinaturas_trocas (tipo 'contratacao') e a assinatura só muda em
--       fn_contratacao_no_pagamento, chamada pelo webhook quando o pagamento
--       é confirmado no Asaas.
-- P-04: cobrança antiga (ou parcela 2 em diante) não representa o período da
--       assinatura. assinaturas_faturas.conta_periodo marca essas faturas, e
--       o estorno delas não corta o acesso da clínica.
-- Junto: a fatura da mensalidade nunca era gravada. O índice único de
--       gateway_payment_id era parcial (WHERE ... IS NOT NULL) e o
--       ON CONFLICT (gateway_payment_id) das Edge Functions não casa com
--       índice parcial (erro 42P10). O índice passa a ser completo; NULL
--       continua podendo repetir.
--
-- Teste: supabase/tests/contratacao_so_com_pagamento.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Faturas: índice que o ON CONFLICT usa e a marca do período
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_assfat_gateway_id;
CREATE UNIQUE INDEX idx_assfat_gateway_id ON public.assinaturas_faturas(gateway_payment_id);

ALTER TABLE public.assinaturas_faturas
    ADD COLUMN IF NOT EXISTS conta_periodo BOOLEAN NOT NULL DEFAULT true;
COMMENT ON COLUMN public.assinaturas_faturas.conta_periodo IS
    'false: cobrança de uma assinatura antiga ou parcela 2 em diante; não libera nem corta o período.';

CREATE OR REPLACE FUNCTION public.fn_fatura_plataforma_estornada()
RETURNS TRIGGER AS $$
BEGIN
    -- Cobrança que não é do período: o estorno dela não mexe no acesso.
    IF NOT NEW.conta_periodo THEN
        RETURN NEW;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.assinaturas_faturas f
         WHERE f.clinica_id = NEW.clinica_id
           AND f.id <> NEW.id
           AND f.status = 'pago'
           AND f.conta_periodo
           AND f.pago_em > COALESCE(OLD.pago_em, '-infinity'::timestamptz)
    ) THEN
        RETURN NEW;
    END IF;

    UPDATE public.assinaturas_clinicas
       SET status = CASE WHEN status = 'cancelada' THEN 'cancelada' ELSE 'inadimplente' END,
           bloqueio_em = CASE WHEN status = 'cancelada' THEN bloqueio_em ELSE now() END,
           proximo_vencimento = CASE WHEN status = 'cancelada' THEN now() ELSE proximo_vencimento END,
           atualizado_em = now()
     WHERE clinica_id = NEW.clinica_id
       AND status IN ('ativa', 'inadimplente', 'cancelada');
    IF FOUND THEN
        UPDATE public.clinicas SET ativo = false WHERE id = NEW.clinica_id AND ativo;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE EXECUTE ON FUNCTION public.fn_fatura_plataforma_estornada() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Contratação aguardando pagamento
-- ----------------------------------------------------------------------------
ALTER TABLE public.assinaturas_trocas
    ADD COLUMN IF NOT EXISTS gateway_subscription_id TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS gateway_customer_id     TEXT,
    ADD COLUMN IF NOT EXISTS forma_pagamento         TEXT,
    ADD COLUMN IF NOT EXISTS cupom                   JSONB;
COMMENT ON COLUMN public.assinaturas_trocas.gateway_subscription_id IS
    'Contratação: recorrência nova no Asaas (sub_...) ou cobrança parcelada (pay_...).';
COMMENT ON COLUMN public.assinaturas_trocas.cupom IS
    'Contratação: cupom resgatado (id, codigo, tipo, valor, restantes), copiado para a assinatura no pagamento.';

ALTER TABLE public.assinaturas_trocas DROP CONSTRAINT IF EXISTS assinaturas_trocas_tipo_check;
ALTER TABLE public.assinaturas_trocas
    ADD CONSTRAINT assinaturas_trocas_tipo_check CHECK (tipo IN ('upgrade', 'agendada', 'contratacao'));
ALTER TABLE public.assinaturas_trocas DROP CONSTRAINT IF EXISTS assinaturas_trocas_contratacao_check;
ALTER TABLE public.assinaturas_trocas
    ADD CONSTRAINT assinaturas_trocas_contratacao_check CHECK (
        tipo <> 'contratacao'
        OR (gateway_subscription_id IS NOT NULL AND gateway_customer_id IS NOT NULL
            AND forma_pagamento IN ('cartao', 'pix', 'boleto')));

-- ----------------------------------------------------------------------------
-- 3. Pagamento confirmado: a contratação passa a valer, tudo de uma vez.
--    Devolve a recorrência que valia antes (para encerrar no Asaas) ou NULL
--    quando a contratação já não aguarda. Chamar de novo não muda nada.
-- ----------------------------------------------------------------------------
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('assinatura.nao_encontrada', 'A clínica não tem assinatura cadastrada.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_contratacao_no_pagamento(
    p_troca      UUID,
    p_vencimento DATE,
    p_valor      NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v       public.assinaturas_trocas;
    v_antes public.assinaturas_clinicas;
    v_prox  TIMESTAMPTZ;
BEGIN
    SELECT * INTO v FROM public.assinaturas_trocas t
     WHERE t.id = p_troca AND t.tipo = 'contratacao' AND t.status = 'aguardando'
     FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_antes FROM public.assinaturas_clinicas a WHERE a.clinica_id = v.clinica_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('assinatura.nao_encontrada') USING ERRCODE = 'P0002';
    END IF;

    v_prox := (COALESCE(p_vencimento, (now() AT TIME ZONE 'UTC')::date)
               + make_interval(months => CASE v.ciclo WHEN 'anual' THEN 12 WHEN 'semestral' THEN 6 ELSE 1 END))
              AT TIME ZONE 'UTC';

    -- Plano e ciclo (e o cupom antigo cai se não vale no plano novo).
    PERFORM public.fn_troca_plano_efetivar(v.clinica_id, v.plano_id, v.ciclo);

    UPDATE public.assinaturas_clinicas a
       SET status = 'ativa',
           forma_pagamento = v.forma_pagamento,
           gateway_subscription_id = v.gateway_subscription_id,
           gateway_customer_id = v.gateway_customer_id,
           proximo_vencimento = v_prox,
           valor_pago_ultimo = p_valor,
           bloqueio_em = NULL,
           card_brand = NULL,
           card_last4 = NULL,
           card_exp = NULL,
           cupom_id = CASE WHEN v.cupom IS NULL THEN a.cupom_id ELSE (v.cupom ->> 'id')::uuid END,
           cupom_codigo = CASE WHEN v.cupom IS NULL THEN a.cupom_codigo ELSE v.cupom ->> 'codigo' END,
           cupom_tipo = CASE WHEN v.cupom IS NULL THEN a.cupom_tipo ELSE v.cupom ->> 'tipo' END,
           cupom_valor = CASE WHEN v.cupom IS NULL THEN a.cupom_valor ELSE (v.cupom ->> 'valor')::numeric END,
           cupom_cobrancas_restantes = CASE WHEN v.cupom IS NULL THEN a.cupom_cobrancas_restantes
                                            ELSE (v.cupom ->> 'restantes')::int END,
           atualizado_em = now()
     WHERE a.clinica_id = v.clinica_id;
    UPDATE public.clinicas SET ativo = true WHERE id = v.clinica_id AND NOT ativo;
    UPDATE public.assinaturas_trocas SET status = 'aplicada', aplicada_em = now() WHERE id = v.id;

    RETURN jsonb_build_object(
        'plano_id', v.plano_id,
        'ciclo', v.ciclo,
        'proximo_vencimento', to_char(v_prox AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
        'gateway_anterior', v_antes.gateway_subscription_id,
        'status_anterior', v_antes.status);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_contratacao_no_pagamento(UUID, DATE, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_contratacao_no_pagamento(UUID, DATE, NUMERIC) TO service_role;
