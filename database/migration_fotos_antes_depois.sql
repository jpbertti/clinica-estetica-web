-- migration_fotos_antes_depois.sql  (idempotente — rodar no Supabase em produção)
-- Fotos antes/depois (Fase 2 do prontuário). Álbum por sessão (fotos_sessoes) com
-- N arquivos marcados antes/depois (fotos_arquivos). As imagens ficam num bucket
-- PRIVADO ('antes-depois') — exibidas via URL assinada. Path no storage:
--   {clinica_id}/{cliente_id}/{sessao_id}/{arquivo}
-- de modo que a RLS de storage autoriza por membro da clínica OU pelo próprio cliente.
-- Depende dos helpers is_clinic_member/is_clinic_admin/is_super_admin.

-- ---------------------------------------------------------------------------
-- Sessão (álbum) de fotos
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fotos_sessoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id  UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    titulo          TEXT NOT NULL,
    descricao       TEXT,
    regiao          TEXT,
    data_sessao     DATE,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fotos_sessoes_cliente
    ON public.fotos_sessoes(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_fotos_sessoes_agendamento
    ON public.fotos_sessoes(agendamento_id);

CREATE OR REPLACE FUNCTION public.fotos_sessoes_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_fotos_sessoes_touch ON public.fotos_sessoes;
CREATE TRIGGER trg_fotos_sessoes_touch
    BEFORE UPDATE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.fotos_sessoes_touch();

ALTER TABLE public.fotos_sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "FotosSessoes: ver" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: ver" ON public.fotos_sessoes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "FotosSessoes: criar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: criar" ON public.fotos_sessoes
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "FotosSessoes: atualizar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: atualizar" ON public.fotos_sessoes
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "FotosSessoes: excluir" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: excluir" ON public.fotos_sessoes
    FOR DELETE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ---------------------------------------------------------------------------
-- Arquivos (fotos) da sessão
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fotos_arquivos (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sessao_id    UUID NOT NULL REFERENCES public.fotos_sessoes(id) ON DELETE CASCADE,
    momento      TEXT NOT NULL CHECK (momento IN ('antes', 'depois')),
    storage_path TEXT NOT NULL,
    legenda      TEXT,
    ordem        INTEGER NOT NULL DEFAULT 0,
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fotos_arquivos_sessao
    ON public.fotos_arquivos(sessao_id, momento, ordem);

ALTER TABLE public.fotos_arquivos ENABLE ROW LEVEL SECURITY;

-- Acesso herdado da sessão (membro/super/cliente dono).
DROP POLICY IF EXISTS "FotosArquivos: ver" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: ver" ON public.fotos_arquivos
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin() OR auth.uid() = s.cliente_id)
    ));
DROP POLICY IF EXISTS "FotosArquivos: criar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: criar" ON public.fotos_arquivos
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));
DROP POLICY IF EXISTS "FotosArquivos: atualizar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: atualizar" ON public.fotos_arquivos
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));
DROP POLICY IF EXISTS "FotosArquivos: excluir" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: excluir" ON public.fotos_arquivos
    FOR DELETE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));

-- ---------------------------------------------------------------------------
-- Bucket PRIVADO + policies de storage (path: {clinica_id}/{cliente_id}/{sessao_id}/...)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public) VALUES ('antes-depois', 'antes-depois', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Fotos AD: ver" ON storage.objects;
CREATE POLICY "Fotos AD: ver" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'antes-depois'
        AND (
            public.is_clinic_member((storage.foldername(name))[1]::uuid)
            OR public.is_super_admin()
            OR auth.uid()::text = (storage.foldername(name))[2]
        )
    );
DROP POLICY IF EXISTS "Fotos AD: upload" ON storage.objects;
CREATE POLICY "Fotos AD: upload" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'antes-depois'
        AND (public.is_clinic_member((storage.foldername(name))[1]::uuid) OR public.is_super_admin())
    );
DROP POLICY IF EXISTS "Fotos AD: excluir" ON storage.objects;
CREATE POLICY "Fotos AD: excluir" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'antes-depois'
        AND (public.is_clinic_member((storage.foldername(name))[1]::uuid) OR public.is_super_admin())
    );
