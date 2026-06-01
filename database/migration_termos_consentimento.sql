-- ============================================================================
-- Migration: Termo de Consentimento Digital (Fase 3)
-- ----------------------------------------------------------------------------
-- termos_modelo    → modelos de termo editáveis por clínica (nome + texto).
-- termos_assinados → termo assinado pelo cliente (snapshot do texto + imagem da
--                    assinatura em base64), vinculado a um atendimento. IMUTÁVEL
--                    após criado (sem policy de UPDATE) — integridade jurídica.
--
-- Idempotente. Depende de: is_clinic_member(), is_clinic_admin(), is_super_admin().
-- ============================================================================

-- ---------- Modelos de termo ----------
CREATE TABLE IF NOT EXISTS public.termos_modelo (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id    UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome          TEXT NOT NULL,
    descricao     TEXT,
    conteudo      TEXT NOT NULL DEFAULT '',
    ativo         BOOLEAN NOT NULL DEFAULT true,
    ordem         INTEGER NOT NULL DEFAULT 0,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_termos_modelo_clinica
    ON public.termos_modelo(clinica_id, ordem) WHERE ativo;

CREATE OR REPLACE FUNCTION public.termos_modelo_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_termos_modelo_touch ON public.termos_modelo;
CREATE TRIGGER trg_termos_modelo_touch
    BEFORE UPDATE ON public.termos_modelo
    FOR EACH ROW EXECUTE FUNCTION public.termos_modelo_touch();

ALTER TABLE public.termos_modelo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TermosModelo: ver" ON public.termos_modelo;
CREATE POLICY "TermosModelo: ver" ON public.termos_modelo
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "TermosModelo: criar" ON public.termos_modelo;
CREATE POLICY "TermosModelo: criar" ON public.termos_modelo
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "TermosModelo: atualizar" ON public.termos_modelo;
CREATE POLICY "TermosModelo: atualizar" ON public.termos_modelo
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "TermosModelo: excluir" ON public.termos_modelo;
CREATE POLICY "TermosModelo: excluir" ON public.termos_modelo
    FOR DELETE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ---------- Termos assinados (imutáveis) ----------
CREATE TABLE IF NOT EXISTS public.termos_assinados (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id         UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id     UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    modelo_id          UUID REFERENCES public.termos_modelo(id) ON DELETE SET NULL,
    titulo             TEXT NOT NULL,
    conteudo_snapshot  TEXT NOT NULL,
    assinante_nome     TEXT NOT NULL,
    assinatura_imagem  TEXT NOT NULL,
    assinado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_termos_assinados_cliente
    ON public.termos_assinados(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_termos_assinados_agendamento
    ON public.termos_assinados(agendamento_id);

ALTER TABLE public.termos_assinados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Termos: ver" ON public.termos_assinados;
CREATE POLICY "Termos: ver" ON public.termos_assinados
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Termos: criar" ON public.termos_assinados;
CREATE POLICY "Termos: criar" ON public.termos_assinados
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- Sem policy de UPDATE: termo assinado é imutável.

DROP POLICY IF EXISTS "Termos: excluir" ON public.termos_assinados;
CREATE POLICY "Termos: excluir" ON public.termos_assinados
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- FIM
