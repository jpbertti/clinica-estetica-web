-- 0014_modelos_compartilhamento.sql
-- Modelos de ficha e de termo podem ser PRÓPRIOS de um profissional (criado_por) e
-- COMPARTILHADOS (visíveis a toda a equipe) ou privados (só o dono enxerga).
-- Retrocompatível: linhas existentes ficam compartilhado=true e criado_por NULL
-- (continuam visíveis a todos). criado_por novo recebe auth.uid() por default.

-- ===================== modelos_ficha =====================
ALTER TABLE public.modelos_ficha
    ADD COLUMN IF NOT EXISTS criado_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS compartilhado BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.modelos_ficha ALTER COLUMN criado_por SET DEFAULT auth.uid();

DROP POLICY IF EXISTS "Modelos: ver" ON public.modelos_ficha;
CREATE POLICY "Modelos: ver" ON public.modelos_ficha
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_clinic_member(clinica_id) AND (compartilhado OR criado_por = auth.uid()))
    );
DROP POLICY IF EXISTS "Modelos: atualizar" ON public.modelos_ficha;
CREATE POLICY "Modelos: atualizar" ON public.modelos_ficha
    FOR UPDATE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid())
    WITH CHECK (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());
DROP POLICY IF EXISTS "Modelos: excluir" ON public.modelos_ficha;
CREATE POLICY "Modelos: excluir" ON public.modelos_ficha
    FOR DELETE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());
-- "Modelos: criar" permanece (is_clinic_member OR super).

-- ===================== termos_modelo =====================
ALTER TABLE public.termos_modelo
    ADD COLUMN IF NOT EXISTS criado_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS compartilhado BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.termos_modelo ALTER COLUMN criado_por SET DEFAULT auth.uid();

DROP POLICY IF EXISTS "TermosModelo: ver" ON public.termos_modelo;
CREATE POLICY "TermosModelo: ver" ON public.termos_modelo
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_clinic_member(clinica_id) AND (compartilhado OR criado_por = auth.uid()))
    );
DROP POLICY IF EXISTS "TermosModelo: atualizar" ON public.termos_modelo;
CREATE POLICY "TermosModelo: atualizar" ON public.termos_modelo
    FOR UPDATE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid())
    WITH CHECK (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());
DROP POLICY IF EXISTS "TermosModelo: excluir" ON public.termos_modelo;
CREATE POLICY "TermosModelo: excluir" ON public.termos_modelo
    FOR DELETE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());
-- "TermosModelo: criar" permanece (is_clinic_member OR super).
