-- O admin da clínica precisa ler o plano que a clínica assina, mesmo que esse
-- plano tenha sido desativado (plano antigo mantido para quem já assinou).
-- Sem isso, "Planos: público vê ativos" esconde a linha: a tela de assinatura
-- mostra "Plano —" e o bloqueio de recursos (getPlanByClinica) recebe null.
CREATE POLICY "Planos: admin vê o plano da própria clínica" ON public.planos_assinatura
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.assinaturas_clinicas a
            WHERE a.plano_id = planos_assinatura.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    );
