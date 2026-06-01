-- migration_nfse.sql  (idempotente — rodar no Supabase em produção)
-- NFS-e (emissão fiscal) configurável por clínica.
--  nfse_config: configuração fiscal por clínica (dados NÃO-secretos; o token do
--    provedor fica nas secrets da Edge Function, não aqui).
--  nfse_notas: registro das notas (status, número, link, mensagem) ligadas a um
--    atendimento e/ou venda de produto.
-- A emissão de fato é feita por uma Edge Function por provedor (pendente de deploy).
-- Depende dos helpers is_clinic_member/is_clinic_admin/is_super_admin.

CREATE OR REPLACE FUNCTION public.nfse_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Configuração fiscal por clínica
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nfse_config (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id            UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo                 BOOLEAN NOT NULL DEFAULT false,
    provedor              TEXT NOT NULL DEFAULT 'focus_nfe',  -- focus_nfe | nfe_io | enotas | manual
    ambiente              TEXT NOT NULL DEFAULT 'homologacao' CHECK (ambiente IN ('homologacao','producao')),
    razao_social          TEXT,
    cnpj                  TEXT,
    inscricao_municipal   TEXT,
    regime_tributario     TEXT,        -- simples_nacional | mei | lucro_presumido | lucro_real
    codigo_servico        TEXT,        -- item da lista de serviços (LC 116)
    aliquota_iss          NUMERIC(5,2) NOT NULL DEFAULT 0,
    descricao_padrao      TEXT,
    criado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em         TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_nfse_config_touch ON public.nfse_config;
CREATE TRIGGER trg_nfse_config_touch
    BEFORE UPDATE ON public.nfse_config
    FOR EACH ROW EXECUTE FUNCTION public.nfse_touch();

ALTER TABLE public.nfse_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "NFSe_config: admin gerencia" ON public.nfse_config;
CREATE POLICY "NFSe_config: admin gerencia" ON public.nfse_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------------------------------------------------------------------------
-- Notas emitidas (log)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nfse_notas (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id           UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id       UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    venda_produto_id     UUID REFERENCES public.vendas_produtos(id) ON DELETE SET NULL,
    cliente_id           UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    descricao            TEXT,
    valor                NUMERIC(10,2) NOT NULL DEFAULT 0,
    status               TEXT NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente','processando','emitida','erro','cancelada')),
    numero               TEXT,
    codigo_verificacao   TEXT,
    url_pdf              TEXT,
    mensagem             TEXT,
    criado_por           UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nfse_notas_clinica ON public.nfse_notas(clinica_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_nfse_notas_agendamento ON public.nfse_notas(agendamento_id);

DROP TRIGGER IF EXISTS trg_nfse_notas_touch ON public.nfse_notas;
CREATE TRIGGER trg_nfse_notas_touch
    BEFORE UPDATE ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.nfse_touch();

ALTER TABLE public.nfse_notas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "NFSe_notas: membro lê" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: membro lê" ON public.nfse_notas
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "NFSe_notas: membro cria" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: membro cria" ON public.nfse_notas
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "NFSe_notas: admin atualiza" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: admin atualiza" ON public.nfse_notas
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "NFSe_notas: admin exclui" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: admin exclui" ON public.nfse_notas
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
