-- ============================================================================
-- Migration: Prontuário / Ficha de Anamnese (Facial e Corporal) — Fase 1
-- ----------------------------------------------------------------------------
-- Cria a tabela de fichas de anamnese, versionada (N fichas por cliente). As
-- respostas ficam em dois JSONB separados por papel:
--   * respostas_cliente      → seções de auto-relato (preenchíveis pelo cliente)
--   * respostas_profissional → avaliação técnica (só equipe da clínica)
--
-- RLS: cliente vê e edita só a parte dele; equipe da clínica vê/edita tudo.
-- Um trigger (BEFORE INSERT/UPDATE) garante, no banco, que o cliente NÃO altere
-- a parte do profissional nem campos imutáveis — mesmo fora da UI.
--
-- Idempotente — pode rodar mais de uma vez sem erro.
-- Depende dos helpers de RLS: is_clinic_member(), is_clinic_admin(), is_super_admin().
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.fichas_anamnese (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id             UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id             UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id        UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id         UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    tipo                   TEXT NOT NULL CHECK (tipo IN ('facial','corporal')),
    schema_versao          INTEGER NOT NULL DEFAULT 1,
    respostas_cliente      JSONB NOT NULL DEFAULT '{}'::jsonb,
    respostas_profissional JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em              TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fichas_anamnese_cliente
    ON public.fichas_anamnese(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_fichas_anamnese_agendamento
    ON public.fichas_anamnese(agendamento_id);

-- ---------- atualizado_em automático ----------
CREATE OR REPLACE FUNCTION public.fichas_anamnese_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_fichas_anamnese_touch ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_touch
    BEFORE UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fichas_anamnese_touch();

-- ---------- Integridade por papel ----------
-- Se quem escreve NÃO é equipe da clínica (nem super admin), trata-se do próprio
-- cliente: então a parte do profissional e os campos imutáveis ficam protegidos.
CREATE OR REPLACE FUNCTION public.fichas_anamnese_guard()
RETURNS TRIGGER AS $$
DECLARE
    is_staff BOOLEAN;
BEGIN
    is_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    IF is_staff THEN
        RETURN NEW;  -- equipe pode tudo
    END IF;

    -- A partir daqui, é o cliente (ou alguém sem vínculo): blinda a parte técnica.
    IF TG_OP = 'INSERT' THEN
        NEW.respostas_profissional := '{}'::jsonb;
        NEW.profissional_id := NULL;
    ELSE -- UPDATE
        NEW.respostas_profissional := OLD.respostas_profissional;
        NEW.profissional_id := OLD.profissional_id;
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.tipo := OLD.tipo;
        NEW.agendamento_id := OLD.agendamento_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_fichas_anamnese_guard ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_guard
    BEFORE INSERT OR UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fichas_anamnese_guard();

-- ---------- RLS ----------
ALTER TABLE public.fichas_anamnese ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Fichas: ver" ON public.fichas_anamnese;
CREATE POLICY "Fichas: ver" ON public.fichas_anamnese
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: criar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: criar" ON public.fichas_anamnese
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: atualizar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: atualizar" ON public.fichas_anamnese
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id)
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: excluir" ON public.fichas_anamnese;
CREATE POLICY "Fichas: excluir" ON public.fichas_anamnese
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- FIM
