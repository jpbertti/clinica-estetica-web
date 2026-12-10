-- ============================================================================
-- Lista de clínicas: nota das avaliações, busca por serviço e favoritas
-- ----------------------------------------------------------------------------
-- clinicas_vitrine(): por clínica ativa, a média e o total das avaliações e os
-- nomes dos serviços ativos (para a busca por especialidade). As avaliações
-- só são lidas pelos participantes; aqui sai só o número agregado, sem
-- comentário nem quem avaliou.
--
-- clinicas_favoritas: as clínicas que cada pessoa favoritou. Cada um só vê,
-- marca e desmarca as próprias.
--
-- Teste: supabase/tests/clinicas_vitrine.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.clinicas_vitrine()
RETURNS TABLE (clinica_id UUID, nota_media NUMERIC, total_avaliacoes INT, servicos TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.id,
           av.media,
           COALESCE(av.total, 0)::INT,
           sv.nomes
      FROM public.clinicas c
      LEFT JOIN LATERAL (
            SELECT round(avg(a.nota)::NUMERIC, 1) AS media, count(*) AS total
              FROM public.avaliacoes a
             WHERE a.clinica_id = c.id
      ) av ON true
      LEFT JOIN LATERAL (
            SELECT string_agg(DISTINCT s.nome, ' | ') AS nomes
              FROM public.servicos s
             WHERE s.clinica_id = c.id AND COALESCE(s.ativo, true)
      ) sv ON true
     WHERE c.ativo;
$$;
REVOKE ALL ON FUNCTION public.clinicas_vitrine() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clinicas_vitrine() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.clinicas_favoritas (
    cliente_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cliente_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_clinicas_favoritas_clinica ON public.clinicas_favoritas(clinica_id);

ALTER TABLE public.clinicas_favoritas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Favoritas: a pessoa lê as suas" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa lê as suas" ON public.clinicas_favoritas
    FOR SELECT TO authenticated USING (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Favoritas: a pessoa marca" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa marca" ON public.clinicas_favoritas
    FOR INSERT TO authenticated WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Favoritas: a pessoa desmarca" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa desmarca" ON public.clinicas_favoritas
    FOR DELETE TO authenticated USING (cliente_id = auth.uid());

REVOKE ALL ON public.clinicas_favoritas FROM anon;
GRANT SELECT, INSERT, DELETE ON public.clinicas_favoritas TO authenticated;
GRANT ALL ON public.clinicas_favoritas TO service_role;

-- Conta excluída/desativada (LGPD): as favoritas saem junto.
CREATE OR REPLACE FUNCTION public.fn_favoritas_conta_inativa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.clinicas_favoritas WHERE cliente_id = NEW.id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_favoritas_conta_inativa() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_favoritas_conta_inativa ON public.perfis;
CREATE TRIGGER trg_favoritas_conta_inativa
    AFTER UPDATE OF ativo ON public.perfis
    FOR EACH ROW WHEN (OLD.ativo IS DISTINCT FROM NEW.ativo AND NEW.ativo = false)
    EXECUTE FUNCTION public.fn_favoritas_conta_inativa();
