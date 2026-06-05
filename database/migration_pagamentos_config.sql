-- ============================================================================
-- Pagamento online por clínica (Modelo A: cada clínica usa a própria conta no
-- gateway). Tabela de configuração por clínica + leitura pública (sem segredos)
-- via RPC + colunas de pagamento parcial (sinal) em agendamentos.
--
-- Idempotente: pode rodar em produção sobre um banco já existente.
-- ============================================================================

-- ---------- pagamentos_config ----------
CREATE OR REPLACE FUNCTION public.pagamentos_config_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.pagamentos_config (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id        UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo             BOOLEAN NOT NULL DEFAULT false,          -- pagamento online habilitado
    provedor          TEXT NOT NULL DEFAULT 'manual'
                      CHECK (provedor IN ('asaas','pagarme','mercadopago','stripe','manual')),
    ambiente          TEXT NOT NULL DEFAULT 'sandbox'
                      CHECK (ambiente IN ('sandbox','producao')),
    chave_api         TEXT,                                    -- token/secret da clínica (só-admin via RLS)
    chave_publica     TEXT,                                    -- publishable key (opcional)
    aceita_pix        BOOLEAN NOT NULL DEFAULT true,
    aceita_cartao     BOOLEAN NOT NULL DEFAULT true,
    permite_sinal     BOOLEAN NOT NULL DEFAULT false,          -- permite pagar só um sinal
    percentual_sinal  NUMERIC(5,2) NOT NULL DEFAULT 50,        -- % do sinal (ex.: 50)
    criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_pagamentos_config_touch ON public.pagamentos_config;
CREATE TRIGGER trg_pagamentos_config_touch
    BEFORE UPDATE ON public.pagamentos_config
    FOR EACH ROW EXECUTE FUNCTION public.pagamentos_config_touch();

ALTER TABLE public.pagamentos_config ENABLE ROW LEVEL SECURITY;
-- Só admin da clínica (ou super) lê/escreve a config completa (inclui a chave secreta).
DROP POLICY IF EXISTS "PagCfg: admin gerencia" ON public.pagamentos_config;
CREATE POLICY "PagCfg: admin gerencia" ON public.pagamentos_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- leitura pública (sem segredos) p/ o checkout do cliente ----------
-- O cliente não é membro da clínica e NÃO pode ler a chave de API; este RPC
-- devolve só os campos não-sensíveis necessários ao checkout.
CREATE OR REPLACE FUNCTION public.get_pagamento_config_publico(
    p_clinica UUID
) RETURNS TABLE (
    ativo            BOOLEAN,
    provedor         TEXT,
    ambiente         TEXT,
    aceita_pix       BOOLEAN,
    aceita_cartao    BOOLEAN,
    permite_sinal    BOOLEAN,
    percentual_sinal NUMERIC
) SECURITY DEFINER SET search_path = public AS $$
    SELECT ativo, provedor, ambiente, aceita_pix, aceita_cartao, permite_sinal, percentual_sinal
    FROM public.pagamentos_config
    WHERE clinica_id = p_clinica
    LIMIT 1;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_pagamento_config_publico(UUID) TO anon, authenticated;

-- ---------- pagamento parcial (sinal) em agendamentos ----------
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS valor_pago NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS pagamento_tipo TEXT
    CHECK (pagamento_tipo IS NULL OR pagamento_tipo IN ('total','sinal'));
