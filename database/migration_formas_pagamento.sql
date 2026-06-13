-- ============================================================================
-- FORMAS DE PAGAMENTO DA CLÍNICA (mensalidade SaaS) — múltiplos cartões
-- ----------------------------------------------------------------------------
-- Guarda os cartões tokenizados no Asaas (apenas dados de exibição + token).
-- O cartão `principal` é o que debita a assinatura. Idempotente.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.formas_pagamento_clinica (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id           UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    brand                TEXT,                 -- Visa, Mastercard, ...
    last4                TEXT,                 -- 4 últimos dígitos
    exp                  TEXT,                 -- validade "MM/AA"
    gateway_token        TEXT,                 -- creditCardToken do Asaas
    gateway_customer_id  TEXT,                 -- customer do Asaas
    principal            BOOLEAN NOT NULL DEFAULT false,
    ativo                BOOLEAN NOT NULL DEFAULT true,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_formas_pag_clinica
    ON public.formas_pagamento_clinica(clinica_id) WHERE ativo;

-- Só pode haver UM cartão principal ativo por clínica.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_forma_principal
    ON public.formas_pagamento_clinica(clinica_id) WHERE principal AND ativo;

ALTER TABLE public.formas_pagamento_clinica ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Formas: membro lê" ON public.formas_pagamento_clinica;
CREATE POLICY "Formas: membro lê" ON public.formas_pagamento_clinica
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Formas: admin gerencia" ON public.formas_pagamento_clinica;
CREATE POLICY "Formas: admin gerencia" ON public.formas_pagamento_clinica
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.formas_pagamento_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_formas_pag_touch ON public.formas_pagamento_clinica;
CREATE TRIGGER trg_formas_pag_touch
    BEFORE UPDATE ON public.formas_pagamento_clinica
    FOR EACH ROW EXECUTE FUNCTION public.formas_pagamento_touch();

GRANT ALL ON public.formas_pagamento_clinica TO authenticated, service_role;
