-- ============================================================================
-- Reagendar volta para "aguardando" (24/12)
-- ----------------------------------------------------------------------------
-- Quando a cliente reagenda um agendamento já confirmado, ele volta para
-- pendente (aguardando): o horário é outro, então a confirmação vale de novo.
-- A presença confirmada já é zerada pelo gatilho trg_presenca_agendamento
-- (20270117000000) quando a data muda, e o app volta a pedir a confirmação.
--
-- cliente_reagendar_agendamento (versão de 20261207000100) com o status no
-- UPDATE e o retorno com o status novo; o resto é igual.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cliente_reagendar_agendamento(p_agendamento UUID, p_nova_data TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
    IF p_nova_data IS NULL OR p_nova_data <= now() THEN RAISE EXCEPTION 'data_invalida'; END IF;
    IF date_trunc('minute', p_nova_data) = date_trunc('minute', a.data_hora) THEN
        RAISE EXCEPTION 'mesmo_horario';
    END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);

    -- Bloqueios de agenda do profissional (dia todo ou faixa de horário).
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = a.servico_id;
    v_local := p_nova_data AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    IF EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = a.clinica_id
           AND (b.profissional_id = a.profissional_id OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    ) THEN
        RAISE EXCEPTION 'horario_bloqueado';
    END IF;

    -- Conflito com outro atendimento e almoço: os triggers existentes
    -- (trg_check_disponibilidade, trg_check_almoco) validam no UPDATE.
    -- Confirmado volta para pendente: no horário novo a cliente confirma de novo.
    UPDATE public.agendamentos
       SET data_hora = p_nova_data,
           status = CASE WHEN status = 'confirmado' THEN 'pendente' ELSE status END
     WHERE id = a.id
    RETURNING * INTO a;

    RETURN jsonb_build_object('status', a.status, 'data_hora', p_nova_data);
END;
$$;
