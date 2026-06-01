-- 0005_modelos_ficha.sql
-- Modelos de ficha personalizáveis por clínica (schema em JSONB) + snapshot do
-- schema na ficha preenchida. Seed dos modelos padrão é feito pelo app.
-- Depende de: is_clinic_member(), is_clinic_admin(), is_super_admin().

CREATE TABLE IF NOT EXISTS public.modelos_ficha (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id    UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome          TEXT NOT NULL,
    descricao     TEXT,
    schema        JSONB NOT NULL DEFAULT '{}'::jsonb,
    ativo         BOOLEAN NOT NULL DEFAULT true,
    ordem         INTEGER NOT NULL DEFAULT 0,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_modelos_ficha_clinica
    ON public.modelos_ficha(clinica_id, ordem) WHERE ativo;

CREATE OR REPLACE FUNCTION public.modelos_ficha_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_modelos_ficha_touch ON public.modelos_ficha;
CREATE TRIGGER trg_modelos_ficha_touch
    BEFORE UPDATE ON public.modelos_ficha
    FOR EACH ROW EXECUTE FUNCTION public.modelos_ficha_touch();

ALTER TABLE public.modelos_ficha ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Modelos: ver" ON public.modelos_ficha;
CREATE POLICY "Modelos: ver" ON public.modelos_ficha
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Modelos: criar" ON public.modelos_ficha;
CREATE POLICY "Modelos: criar" ON public.modelos_ficha
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Modelos: atualizar" ON public.modelos_ficha;
CREATE POLICY "Modelos: atualizar" ON public.modelos_ficha
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Modelos: excluir" ON public.modelos_ficha;
CREATE POLICY "Modelos: excluir" ON public.modelos_ficha
    FOR DELETE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

ALTER TABLE public.fichas_anamnese
    ADD COLUMN IF NOT EXISTS modelo_id       UUID REFERENCES public.modelos_ficha(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS modelo_nome     TEXT,
    ADD COLUMN IF NOT EXISTS schema_snapshot JSONB;

ALTER TABLE public.fichas_anamnese DROP CONSTRAINT IF EXISTS fichas_anamnese_tipo_check;
