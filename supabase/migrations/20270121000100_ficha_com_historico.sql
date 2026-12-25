-- ============================================================================
-- Auditoria de dezembro, P-09: a ficha de anamnese guarda cada versão
-- ----------------------------------------------------------------------------
-- A cliente podia mudar as respostas a qualquer momento, e o texto anterior se
-- perdia. Agora:
--   * toda mudança de resposta guarda a versão anterior, com quem e quando;
--   * depois do atendimento a cliente só lê. A equipe que atende ainda corrige,
--     e a correção também vira versão.
--
-- Teste: supabase/tests/ficha_com_historico.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('ficha.fechada', 'O atendimento já aconteceu, então a ficha não muda mais por aqui. Fale com a clínica para corrigir algo.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE TABLE IF NOT EXISTS public.fichas_anamnese_versoes (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ficha_id              UUID NOT NULL REFERENCES public.fichas_anamnese(id) ON DELETE CASCADE,
    clinica_id            UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id            UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    respostas_cliente     JSONB NOT NULL,
    respostas_profissional JSONB NOT NULL,
    valida_desde          TIMESTAMPTZ NOT NULL,
    alterado_por          UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    alterado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.fichas_anamnese_versoes IS
    'Respostas de antes de cada alteração da ficha. Só o gatilho grava; ninguém edita.';
CREATE INDEX IF NOT EXISTS idx_fichas_versoes_ficha ON public.fichas_anamnese_versoes (ficha_id, alterado_em DESC);
CREATE INDEX IF NOT EXISTS idx_fichas_versoes_cliente ON public.fichas_anamnese_versoes (cliente_id);

ALTER TABLE public.fichas_anamnese_versoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fichas_anamnese_versoes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fichas_anamnese_versoes TO authenticated;
GRANT ALL ON public.fichas_anamnese_versoes TO service_role;
DROP POLICY IF EXISTS "FichasVersoes: ver" ON public.fichas_anamnese_versoes;
CREATE POLICY "FichasVersoes: ver" ON public.fichas_anamnese_versoes FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id));

-- Fechada para a cliente: o atendimento da ficha foi concluído. Ficha sem
-- atendimento ligado fecha no primeiro concluído depois que ela foi criada.
CREATE OR REPLACE FUNCTION public.fn_ficha_fechada(p_clinica UUID, p_cliente UUID, p_agendamento UUID, p_criada TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.agendamentos a
         WHERE a.status = 'concluido'
           AND ((p_agendamento IS NOT NULL AND a.id = p_agendamento)
             OR (p_agendamento IS NULL AND a.clinica_id = p_clinica AND a.cliente_id = p_cliente
                 AND a.data_hora >= p_criada)));
$$;
REVOKE ALL ON FUNCTION public.fn_ficha_fechada(UUID, UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- Para a tela da cliente saber se mostra o botão de editar.
CREATE OR REPLACE FUNCTION public.ficha_fechada(p_ficha UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.fn_ficha_fechada(f.clinica_id, f.cliente_id, f.agendamento_id, f.criado_em)
      FROM public.fichas_anamnese f
     WHERE f.id = p_ficha
       AND (f.cliente_id = auth.uid() OR public.pode_ver_prontuario(f.clinica_id, f.cliente_id));
$$;
REVOKE ALL ON FUNCTION public.ficha_fechada(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ficha_fechada(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_ficha_versao()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.respostas_cliente IS NOT DISTINCT FROM OLD.respostas_cliente
       AND NEW.respostas_profissional IS NOT DISTINCT FROM OLD.respostas_profissional THEN
        RETURN NEW;
    END IF;
    IF auth.uid() = OLD.cliente_id AND NOT public.pode_ver_prontuario(OLD.clinica_id, OLD.cliente_id)
       AND public.fn_ficha_fechada(OLD.clinica_id, OLD.cliente_id, OLD.agendamento_id, OLD.criado_em) THEN
        RAISE EXCEPTION '%', public.msg('ficha.fechada') USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.fichas_anamnese_versoes
        (ficha_id, clinica_id, cliente_id, respostas_cliente, respostas_profissional, valida_desde, alterado_por)
    VALUES (OLD.id, OLD.clinica_id, OLD.cliente_id, OLD.respostas_cliente, OLD.respostas_profissional,
            OLD.atualizado_em, auth.uid());
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_ficha_versao() FROM PUBLIC, anon, authenticated;

-- "trg_z": roda depois do guard, que devolve à cliente as respostas da equipe.
DROP TRIGGER IF EXISTS trg_z_ficha_versao ON public.fichas_anamnese;
CREATE TRIGGER trg_z_ficha_versao BEFORE UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fn_ficha_versao();
