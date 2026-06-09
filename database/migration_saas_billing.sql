-- ============================================================================
-- Migration: cobrança da MENSALIDADE do SaaS (fluxo 2 — clínica paga a plataforma)
-- ----------------------------------------------------------------------------
-- Diferente do fluxo cliente→clínica (pagamentos_config). Aqui a CLÍNICA paga
-- VOCÊ (plataforma), na SUA conta Asaas, via assinatura recorrente. Cobre:
--   1. CPF/CNPJ da clínica (Asaas exige p/ criar o cliente).
--   2. Preço por ciclo (mensal/semestral/anual) — fonte única de preços.
--   3. Colunas de ciclo/forma/bloqueio na assinatura.
--   4. Histórico de faturas (assinaturas_faturas), escrito pelo webhook.
--   5. Transições por tempo: trial expirado e bloqueio após 7 dias de atraso.
--
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CPF/CNPJ da clínica
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinicas
    ADD COLUMN IF NOT EXISTS cpf_cnpj TEXT;

-- ----------------------------------------------------------------------------
-- 2. Preços por ciclo (fonte única: landing, cadastro e cobrança leem daqui)
--    preco_mensal = valor exibido por mês no ciclo; o total cobrado pelo Asaas
--    é preco_mensal × meses do ciclo (1/6/12).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.planos_precos_ciclo (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plano_id               UUID NOT NULL REFERENCES public.planos_assinatura(id) ON DELETE CASCADE,
    ciclo                  TEXT NOT NULL CHECK (ciclo IN ('mensal','semestral','anual')),
    preco_mensal           NUMERIC(10,2) NOT NULL,
    preco_mensal_original  NUMERIC(10,2),   -- "de" (riscado); NULL = sem promoção
    ativo                  BOOLEAN NOT NULL DEFAULT true,
    UNIQUE (plano_id, ciclo)
);

-- Seed dos 3 planos × 3 ciclos (mensal = cheio; semestral = promo; anual = promo −20%).
INSERT INTO public.planos_precos_ciclo (plano_id, ciclo, preco_mensal, preco_mensal_original) VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'mensal',    34.99, NULL),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'semestral', 19.99, 34.99),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'anual',     15.99, 34.99),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'mensal',    64.99, NULL),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'semestral', 39.99, 64.99),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'anual',     31.99, 64.99),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'mensal',    94.99, NULL),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'semestral', 49.99, 94.99),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'anual',     39.99, 94.99)
ON CONFLICT (plano_id, ciclo) DO NOTHING;

ALTER TABLE public.planos_precos_ciclo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Precos ciclo: público lê" ON public.planos_precos_ciclo;
CREATE POLICY "Precos ciclo: público lê" ON public.planos_precos_ciclo
    FOR SELECT USING (true);
DROP POLICY IF EXISTS "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo;
CREATE POLICY "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 3. Colunas de ciclo / forma de pagamento / bloqueio na assinatura
-- ----------------------------------------------------------------------------
ALTER TABLE public.assinaturas_clinicas
    ADD COLUMN IF NOT EXISTS ciclo            TEXT,
    ADD COLUMN IF NOT EXISTS forma_pagamento  TEXT,
    -- Quando o acesso será/foi bloqueado por inadimplência (vencimento + carência).
    ADD COLUMN IF NOT EXISTS bloqueio_em      TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinaturas_ciclo_chk') THEN
        ALTER TABLE public.assinaturas_clinicas
            ADD CONSTRAINT assinaturas_ciclo_chk CHECK (ciclo IS NULL OR ciclo IN ('mensal','semestral','anual'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinaturas_forma_chk') THEN
        ALTER TABLE public.assinaturas_clinicas
            ADD CONSTRAINT assinaturas_forma_chk CHECK (forma_pagamento IS NULL OR forma_pagamento IN ('cartao','pix','boleto'));
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Histórico de faturas da mensalidade (escrito pelas Edge Functions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assinaturas_faturas (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    gateway_payment_id TEXT,
    descricao          TEXT,
    valor              NUMERIC(10,2) NOT NULL DEFAULT 0,
    status             TEXT NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente','pago','vencido','cancelado','estornado')),
    vencimento         DATE,
    pago_em            TIMESTAMPTZ,
    forma_pagamento    TEXT,
    pix_payload        TEXT,
    url_fatura         TEXT,   -- linha digitável / link do boleto ou invoice
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_assfat_gateway_id
    ON public.assinaturas_faturas(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_assfat_clinica ON public.assinaturas_faturas(clinica_id, criado_em DESC);

CREATE OR REPLACE FUNCTION public.fn_assfat_touch()
RETURNS TRIGGER AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_assfat_touch ON public.assinaturas_faturas;
CREATE TRIGGER trg_assfat_touch
    BEFORE UPDATE ON public.assinaturas_faturas
    FOR EACH ROW EXECUTE FUNCTION public.fn_assfat_touch();

ALTER TABLE public.assinaturas_faturas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Faturas: admin da clínica vê" ON public.assinaturas_faturas;
CREATE POLICY "Faturas: admin da clínica vê" ON public.assinaturas_faturas
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
-- INSERT/UPDATE apenas service_role (Edge Functions).

-- ----------------------------------------------------------------------------
-- 5. Transições por tempo (trial expirado + bloqueio por inadimplência)
--    Roda no cron (pg_cron) ou pode ser chamada manualmente.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    -- Trial que passou da data → expirada.
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND trial_ate IS NOT NULL AND trial_ate < now();

    -- Inadimplente que passou da carência → mantém inadimplente (já está) e
    -- o acesso é cortado abaixo via clinicas.ativo.

    -- Espelha o acesso em clinicas.ativo:
    --   liberado  = trial vigente OU ativa OU (inadimplente dentro da carência)
    --   bloqueado = expirada / cancelada / (inadimplente após bloqueio_em)
    UPDATE public.clinicas c
       SET ativo = CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           ELSE false
       END
      FROM public.assinaturas_clinicas a
     WHERE a.clinica_id = c.id
       AND c.ativo <> (CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           ELSE false
       END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Agenda diária se o pg_cron estiver disponível (Supabase: extensão pg_cron).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'processar_assinaturas_vencidas') THEN
            PERFORM cron.unschedule('processar_assinaturas_vencidas');
        END IF;
        PERFORM cron.schedule('processar_assinaturas_vencidas', '7 3 * * *',
            'SELECT public.fn_processar_assinaturas_vencidas();');
    END IF;
END $$;
