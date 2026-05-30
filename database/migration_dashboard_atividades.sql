-- ============================================================================
-- MIGRATION — Atividades do painel admin (sino de notificações)
-- ----------------------------------------------------------------------------
-- Sintoma: o sino do admin não mostra nenhuma notificação/atividade.
--
-- Causas possíveis (esta migration cobre todas, é IDEMPOTENTE):
--   1. Tabela `dashboard_atividades` sem a coluna `is_lida`.
--   2. RPC `registrar_atividade_dashboard` ou triggers de agendamento ausentes
--      (logo, novos agendamentos não geram atividade).
--   3. Tabela vazia porque os agendamentos antigos foram criados antes das
--      triggers existirem → fazemos BACKFILL ao final.
--
-- Rode no SQL Editor do Supabase. Pode rodar várias vezes.
-- ============================================================================

-- 1) Coluna de leitura por atividade -----------------------------------------
ALTER TABLE public.dashboard_atividades
    ADD COLUMN IF NOT EXISTS is_lida BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.dashboard_atividades
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 2) RLS: membros da clínica leem e gerenciam --------------------------------
ALTER TABLE public.dashboard_atividades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Dash: membro lê" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro lê" ON public.dashboard_atividades
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Dash: membro gerencia" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro gerencia" ON public.dashboard_atividades
    FOR ALL TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- 3) RPC que registra a atividade (SECURITY DEFINER, ignora RLS na escrita) ---
CREATE OR REPLACE FUNCTION public.registrar_atividade_dashboard(
    p_clinica   UUID,
    p_tipo      TEXT,
    p_titulo    TEXT,
    p_descricao TEXT,
    p_metadata  JSONB DEFAULT '{}'::jsonb,
    p_user_id   UUID DEFAULT NULL
) RETURNS void AS $$
BEGIN
    INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, metadata, user_id)
    VALUES (p_clinica, p_tipo, p_titulo, p_descricao, p_metadata, COALESCE(p_user_id, auth.uid()));
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'registrar_atividade_dashboard: %', SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4) Trigger: todo novo agendamento gera atividade + notificação -------------
CREATE OR REPLACE FUNCTION public.fn_notificar_novo_agendamento()
    RETURNS TRIGGER AS $$
    DECLARE
        v_servico TEXT;
        v_cliente TEXT;
        v_profissional TEXT;
        v_duracao INT;
        v_data TEXT;
    BEGIN
        SELECT nome, duracao_minutos INTO v_servico, v_duracao FROM public.servicos WHERE id = NEW.servico_id;
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome_completo INTO v_profissional FROM public.perfis WHERE id = NEW.profissional_id;
        v_data := to_char(NEW.data_hora, 'DD/MM/YYYY "às" HH24:MI');

        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Novo Agendamento',
            COALESCE(v_cliente, 'Cliente') || ' agendou ' || COALESCE(v_servico, 'um serviço') || ' para ' || v_data,
            'agendamento',
            jsonb_build_object('agendamento_id', NEW.id)
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'agendamento', 'Novo Agendamento',
            COALESCE(v_cliente, 'Cliente') || ' agendou ' || COALESCE(v_servico, 'um serviço'),
            jsonb_build_object(
                'agendamento_id', NEW.id,
                'data_hora', NEW.data_hora,
                'duracao_minutos', COALESCE(v_duracao, 60),
                'cliente', COALESCE(v_cliente, 'Cliente'),
                'profissional', COALESCE(v_profissional, 'Profissional'),
                'procedimento', COALESCE(v_servico, 'Serviço')
            )
        );
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notificar_novo_agendamento ON public.agendamentos;
CREATE TRIGGER trg_notificar_novo_agendamento
    AFTER INSERT ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_notificar_novo_agendamento();

-- Remove a trigger duplicada antiga (gerava 2 atividades por agendamento).
DROP TRIGGER IF EXISTS trg_log_novo_agendamento ON public.agendamentos;

-- 5) BACKFILL — cria atividades para agendamentos já existentes que ainda não
--    têm atividade registrada (para o sino não ficar vazio agora).
INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, metadata, user_id, criado_em)
SELECT
    a.clinica_id,
    'agendamento',
    'Novo Agendamento',
    COALESCE(pc.nome_completo, 'Cliente') || ' agendou ' || COALESCE(s.nome, 'um serviço'),
    jsonb_build_object(
        'agendamento_id', a.id,
        'data_hora', a.data_hora,
        'duracao_minutos', COALESCE(s.duracao_minutos, 60),
        'cliente', COALESCE(pc.nome_completo, 'Cliente'),
        'profissional', COALESCE(pp.nome_completo, 'Profissional'),
        'procedimento', COALESCE(s.nome, 'Serviço')
    ),
    a.cliente_id,
    a.criado_em
FROM public.agendamentos a
LEFT JOIN public.servicos s ON s.id = a.servico_id
LEFT JOIN public.perfis  pc ON pc.id = a.cliente_id
LEFT JOIN public.perfis  pp ON pp.id = a.profissional_id
WHERE NOT EXISTS (
    SELECT 1 FROM public.dashboard_atividades d
    WHERE d.tipo = 'agendamento'
      AND (d.metadata->>'agendamento_id') = a.id::text
);
