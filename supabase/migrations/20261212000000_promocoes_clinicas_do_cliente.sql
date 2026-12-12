-- ============================================================================
-- Promoções da cliente: das clínicas que ela conhece
-- ----------------------------------------------------------------------------
-- Antes, a tela "Minha agenda" mostrava só as promoções da clínica escolhida
-- por último. Agora junta as promoções de todas as clínicas ligadas a ela:
--   1. clínica com agendamento futuro (pendente ou confirmado);
--   2. clínica favorita;
--   3. clínica onde já teve atendimento;
--   4. clínica que só visitou (abriu a página dela no app).
--
-- clinicas_visitadas: a última visita de cada pessoa a cada clínica. Cada um
-- só vê e grava as próprias; ficam só as 20 mais recentes.
--
-- registrar_visita_clinica(p_clinica_id): marca a visita de quem entrou.
-- minhas_clinicas_promocao(): as clínicas ativas da cliente, na ordem acima
-- (dentro do mesmo grupo, a mais recente primeiro). Roda com as permissões de
-- quem chama: só enxerga os próprios agendamentos, favoritas e visitas.
--
-- Teste: supabase/tests/promocoes_clinicas_do_cliente.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.clinicas_visitadas (
    cliente_id  UUID NOT NULL DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    visitado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cliente_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_clinicas_visitadas_clinica ON public.clinicas_visitadas(clinica_id);

ALTER TABLE public.clinicas_visitadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Visitadas: a pessoa lê as suas" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa lê as suas" ON public.clinicas_visitadas
    FOR SELECT TO authenticated USING (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa registra" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa registra" ON public.clinicas_visitadas
    FOR INSERT TO authenticated WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa atualiza" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa atualiza" ON public.clinicas_visitadas
    FOR UPDATE TO authenticated USING (cliente_id = auth.uid()) WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa apaga" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa apaga" ON public.clinicas_visitadas
    FOR DELETE TO authenticated USING (cliente_id = auth.uid());

REVOKE ALL ON public.clinicas_visitadas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clinicas_visitadas TO authenticated;
GRANT ALL ON public.clinicas_visitadas TO service_role;

-- Marca a visita de quem entrou na conta.
CREATE OR REPLACE FUNCTION public.registrar_visita_clinica(p_clinica_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    -- Sem conta (ou clínica inativa/inexistente): não há o que gravar.
    IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.clinicas WHERE id = p_clinica_id AND ativo) THEN
        RETURN;
    END IF;

    INSERT INTO public.clinicas_visitadas (cliente_id, clinica_id, visitado_em)
    VALUES (v_uid, p_clinica_id, clock_timestamp())
    ON CONFLICT (cliente_id, clinica_id) DO UPDATE SET visitado_em = EXCLUDED.visitado_em;

    -- Guarda só as 20 visitas mais recentes.
    DELETE FROM public.clinicas_visitadas v
     WHERE v.cliente_id = v_uid
       AND v.clinica_id NOT IN (
           SELECT x.clinica_id FROM public.clinicas_visitadas x
            WHERE x.cliente_id = v_uid
            ORDER BY x.visitado_em DESC
            LIMIT 20);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_visita_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_visita_clinica(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.minhas_clinicas_promocao()
RETURNS TABLE (clinica_id UUID, prioridade INT)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    WITH fontes AS (
        SELECT a.clinica_id,
               CASE WHEN a.data_hora >= now() AND a.status IN ('pendente', 'confirmado') THEN 1 ELSE 3 END AS prioridade,
               a.data_hora AS quando
          FROM public.agendamentos a
         WHERE a.cliente_id = auth.uid()
           AND a.status <> 'cancelado'
        UNION ALL
        SELECT f.clinica_id, 2, f.criado_em
          FROM public.clinicas_favoritas f
         WHERE f.cliente_id = auth.uid()
        UNION ALL
        SELECT v.clinica_id, 4, v.visitado_em
          FROM public.clinicas_visitadas v
         WHERE v.cliente_id = auth.uid()
    )
    SELECT f.clinica_id, min(f.prioridade)::INT
      FROM fontes f
      JOIN public.clinicas c ON c.id = f.clinica_id AND c.ativo
     GROUP BY f.clinica_id
     ORDER BY 2, max(f.quando) DESC
     LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.minhas_clinicas_promocao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_clinicas_promocao() TO authenticated, service_role;

-- Conta excluída/desativada (LGPD): as visitas saem junto.
CREATE OR REPLACE FUNCTION public.fn_visitadas_conta_inativa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.clinicas_visitadas WHERE cliente_id = NEW.id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_visitadas_conta_inativa() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_visitadas_conta_inativa ON public.perfis;
CREATE TRIGGER trg_visitadas_conta_inativa
    AFTER UPDATE OF ativo ON public.perfis
    FOR EACH ROW WHEN (OLD.ativo IS DISTINCT FROM NEW.ativo AND NEW.ativo = false)
    EXECUTE FUNCTION public.fn_visitadas_conta_inativa();
