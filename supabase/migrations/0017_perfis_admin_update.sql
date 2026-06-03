-- 0017_perfis_admin_update.sql
-- BUG: "Editar Profissional" não salvava. O admin da clínica tinha SELECT em perfis
-- de outros, mas NENHUMA policy de UPDATE (só "atualizar próprio" = auth.uid()=id).
-- Resultado: UPDATE afetava 0 linhas, sem erro → parecia salvar e não gravava.
-- Correção: admin da clínica pode ATUALIZAR perfis de membros (profissionais/admins)
-- e de clientes vinculados à clínica. is_clinic_admin é SECURITY DEFINER (sem recursão).

DROP POLICY IF EXISTS "Perfis: admin atualiza membros e clientes" ON public.perfis;
CREATE POLICY "Perfis: admin atualiza membros e clientes" ON public.perfis
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_admin(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.agendamentos a
            WHERE a.cliente_id = public.perfis.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_admin(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.agendamentos a
            WHERE a.cliente_id = public.perfis.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    );
