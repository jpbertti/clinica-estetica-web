-- ============================================================================
-- Migration BASE de assinaturas (rode ANTES das demais de assinatura)
-- ----------------------------------------------------------------------------
-- Cria as tabelas de plano/assinatura caso ainda não existam neste banco
-- (o erro "relation public.assinaturas_clinicas does not exist" indica que a
-- parte de assinaturas do schema canônico não foi aplicada aqui).
--
-- É um SUPERSET idempotente: cria planos, assinaturas, preços por ciclo e
-- faturas — já com TODAS as colunas novas (ciclo/forma/bloqueio/cartão) e o
-- seed dos 3 planos. Seguro rodar mais de uma vez. Depois desta, as migrations
-- migration_saas_billing.sql e migration_saas_card.sql tornam-se redundantes
-- (mas continuam idempotentes).
--
-- Requisitos já presentes: tabela public.clinicas e as funções is_super_admin()
-- e is_clinic_admin(uuid) (usadas pela RLS).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Planos de assinatura
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.planos_assinatura (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome                    TEXT NOT NULL,
    descricao               TEXT,
    preco_mensal            DECIMAL(10,2) NOT NULL DEFAULT 0,
    preco_original          DECIMAL(10,2),
    max_profissionais       INT,
    max_admins              INT,
    max_clientes_ativos     INT,
    recursos                JSONB DEFAULT '[]'::jsonb,
    ordem                   INT NOT NULL DEFAULT 0,
    ativo                   BOOLEAN NOT NULL DEFAULT true,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Colunas que podem faltar se a tabela já existia numa versão antiga:
ALTER TABLE public.planos_assinatura ADD COLUMN IF NOT EXISTS preco_original DECIMAL(10,2);
ALTER TABLE public.planos_assinatura ADD COLUMN IF NOT EXISTS max_admins INT;
ALTER TABLE public.planos_assinatura ADD COLUMN IF NOT EXISTS max_clientes_ativos INT;
CREATE INDEX IF NOT EXISTS idx_planos_ativo ON public.planos_assinatura(ativo, ordem);

INSERT INTO public.planos_assinatura (id, nome, descricao, preco_mensal, preco_original, max_profissionais, max_admins, recursos, ordem, ativo) VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Starter',     'Pra clínicas pequenas começando.',     19.99, 34.99,  3, 1,
        '["3 profissionais", "1 administrador", "Agendamento online", "Lembretes no WhatsApp"]'::jsonb, 1, true),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Pro',         'Pra clínicas em crescimento.',         39.99, 64.99, 10, 3,
        '["10 profissionais", "3 administradores", "Tudo do Starter", "Pacotes e produtos", "Relatórios avançados"]'::jsonb, 2, true),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Empresarial', 'Sem limites — pra redes e franquias.',  49.99, 94.99, 20, 5,
        '["20 profissionais", "5 administradores", "Acesso a todos os recursos", "NF-e", "Integração WhatsApp", "Relatórios completos"]'::jsonb, 3, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.planos_assinatura ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Planos: público lê" ON public.planos_assinatura;
CREATE POLICY "Planos: público lê" ON public.planos_assinatura FOR SELECT USING (true);
DROP POLICY IF EXISTS "Planos: super_admin gerencia" ON public.planos_assinatura;
CREATE POLICY "Planos: super_admin gerencia" ON public.planos_assinatura
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 2. Assinatura da clínica (com todas as colunas novas)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assinaturas_clinicas (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id                  UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    plano_id                    UUID NOT NULL REFERENCES public.planos_assinatura(id),
    status                      TEXT NOT NULL DEFAULT 'trial'
                                CHECK (status IN ('trial','ativa','inadimplente','cancelada','expirada')),
    ciclo                       TEXT,
    forma_pagamento             TEXT,
    bloqueio_em                 TIMESTAMPTZ,
    card_brand                  TEXT,
    card_last4                  TEXT,
    card_exp                    TEXT,
    trial_ate                   TIMESTAMPTZ,
    data_inicio                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    proximo_vencimento          TIMESTAMPTZ,
    valor_pago_ultimo           DECIMAL(10,2),
    gateway_subscription_id     TEXT,
    gateway_customer_id         TEXT,
    metadata                    JSONB DEFAULT '{}'::jsonb,
    criado_em                   TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Colunas que podem faltar se a tabela já existia numa versão antiga:
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS ciclo TEXT;
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS forma_pagamento TEXT;
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS bloqueio_em TIMESTAMPTZ;
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS card_brand TEXT;
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS card_last4 TEXT;
ALTER TABLE public.assinaturas_clinicas ADD COLUMN IF NOT EXISTS card_exp TEXT;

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

CREATE INDEX IF NOT EXISTS idx_assinaturas_status ON public.assinaturas_clinicas(status);

ALTER TABLE public.assinaturas_clinicas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Assinaturas: super_admin tudo" ON public.assinaturas_clinicas;
CREATE POLICY "Assinaturas: super_admin tudo" ON public.assinaturas_clinicas
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
DROP POLICY IF EXISTS "Assinaturas: admin da clínica vê" ON public.assinaturas_clinicas;
CREATE POLICY "Assinaturas: admin da clínica vê" ON public.assinaturas_clinicas
    FOR SELECT TO authenticated USING (public.is_clinic_admin(clinica_id));

-- ----------------------------------------------------------------------------
-- 3. Preços por ciclo (fonte única) + seed
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.planos_precos_ciclo (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plano_id               UUID NOT NULL REFERENCES public.planos_assinatura(id) ON DELETE CASCADE,
    ciclo                  TEXT NOT NULL CHECK (ciclo IN ('mensal','semestral','anual')),
    preco_mensal           NUMERIC(10,2) NOT NULL,
    preco_mensal_original  NUMERIC(10,2),
    ativo                  BOOLEAN NOT NULL DEFAULT true,
    UNIQUE (plano_id, ciclo)
);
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
CREATE POLICY "Precos ciclo: público lê" ON public.planos_precos_ciclo FOR SELECT USING (true);
DROP POLICY IF EXISTS "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo;
CREATE POLICY "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 4. Faturas da mensalidade (escritas pelas Edge Functions)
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
    url_fatura         TEXT,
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

-- ----------------------------------------------------------------------------
-- 5. Transições por tempo (trial expirado + bloqueio por inadimplência)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND trial_ate IS NOT NULL AND trial_ate < now();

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

-- ----------------------------------------------------------------------------
-- 6. Backfill: garante 1 assinatura por clínica existente (senão a tela de
--    Assinatura aparece vazia). Default Empresarial/ativa p/ não bloquear nada
--    — ajuste o plano/status de cada clínica depois pela UI ou via SQL.
--    Idempotente: só insere para clínicas sem assinatura.
-- ----------------------------------------------------------------------------
INSERT INTO public.assinaturas_clinicas (clinica_id, plano_id, status)
SELECT c.id, 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'ativa'
FROM public.clinicas c
WHERE NOT EXISTS (SELECT 1 FROM public.assinaturas_clinicas a WHERE a.clinica_id = c.id);
