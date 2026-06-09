-- ============================================================================
-- Migration: gateway de pagamento real (P0.1) — tabela de transações
-- ----------------------------------------------------------------------------
-- Registra cada cobrança criada no gateway (ex.: Asaas) para um agendamento.
-- O PIX é assíncrono: a cobrança nasce 'pendente' e é confirmada pelo webhook
-- (`asaas-webhook`) quando o cliente paga. Cartão pode confirmar na hora.
--
-- O cliente acompanha o status fazendo polling desta tabela (RLS deixa ele ler
-- as próprias transações). INSERT/UPDATE só pelas Edge Functions (service_role).
--
-- A chave de API é por clínica (pagamentos_config.chave_api) — multi-tenant.
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pagamentos_transacoes (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id     UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    cliente_id         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    provedor           TEXT NOT NULL DEFAULT 'asaas',
    gateway_payment_id TEXT,
    metodo             TEXT NOT NULL CHECK (metodo IN ('pix','cartao_credito')),
    tipo               TEXT NOT NULL DEFAULT 'total' CHECK (tipo IN ('total','sinal')),
    parcelas           INT NOT NULL DEFAULT 1,
    valor              NUMERIC(10,2) NOT NULL DEFAULT 0,
    status             TEXT NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente','confirmado','falhou','estornado')),
    pix_payload        TEXT,  -- "copia e cola"
    pix_qr_base64      TEXT,  -- imagem do QR (PNG base64)
    desconto           JSONB, -- desconto de fidelidade a persistir no agendamento
    mensagem           TEXT,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pgtx_gateway_id
    ON public.pagamentos_transacoes(provedor, gateway_payment_id)
    WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pgtx_agendamento ON public.pagamentos_transacoes(agendamento_id);
CREATE INDEX IF NOT EXISTS idx_pgtx_cliente ON public.pagamentos_transacoes(cliente_id);

-- touch atualizado_em
CREATE OR REPLACE FUNCTION public.fn_pgtx_touch()
RETURNS TRIGGER AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_pgtx_touch ON public.pagamentos_transacoes;
CREATE TRIGGER trg_pgtx_touch
    BEFORE UPDATE ON public.pagamentos_transacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_pgtx_touch();

ALTER TABLE public.pagamentos_transacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pgtx: dono ou membro lê" ON public.pagamentos_transacoes;
CREATE POLICY "pgtx: dono ou membro lê" ON public.pagamentos_transacoes
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- Sem policies de INSERT/UPDATE: apenas service_role (Edge Functions) escreve.
