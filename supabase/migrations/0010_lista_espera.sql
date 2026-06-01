-- 0010_lista_espera.sql
-- Lista de espera: clientes aguardando vaga para um serviço/profissional.
-- A equipe "encaixa" quando abre um horário (cria o agendamento e marca encaixado).
-- Depende dos helpers is_clinic_member/is_super_admin.

CREATE OR REPLACE FUNCTION public.lista_espera_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.lista_espera (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    preferencia     TEXT,
    observacoes     TEXT,
    status          TEXT NOT NULL DEFAULT 'aguardando'
                    CHECK (status IN ('aguardando', 'encaixado', 'cancelado')),
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lista_espera_clinica
    ON public.lista_espera(clinica_id, status, criado_em);

DROP TRIGGER IF EXISTS trg_lista_espera_touch ON public.lista_espera;
CREATE TRIGGER trg_lista_espera_touch
    BEFORE UPDATE ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.lista_espera_touch();

ALTER TABLE public.lista_espera ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ListaEspera: ver" ON public.lista_espera;
CREATE POLICY "ListaEspera: ver" ON public.lista_espera
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: criar" ON public.lista_espera;
CREATE POLICY "ListaEspera: criar" ON public.lista_espera
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: atualizar" ON public.lista_espera;
CREATE POLICY "ListaEspera: atualizar" ON public.lista_espera
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "ListaEspera: excluir" ON public.lista_espera;
CREATE POLICY "ListaEspera: excluir" ON public.lista_espera
    FOR DELETE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
