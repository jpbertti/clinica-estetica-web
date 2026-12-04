-- ============================================================================
-- Fase 3, item 3.2: duas reservas ao mesmo tempo no mesmo horário
-- Teste: supabase/tests/agenda_mesmo_horario.sql
-- ----------------------------------------------------------------------------
-- verificar_disponibilidade_agendamento contava os atendimentos sobrepostos
-- sem trava. Duas reservas da mesma vaga ao mesmo tempo não enxergavam uma à
-- outra (nenhuma estava gravada ainda) e as duas passavam.
--
-- Agora a função pega uma trava da agenda do profissional antes de contar.
-- A segunda reserva espera a primeira terminar e, com ela gravada, é recusada.
-- A trava é da transação (solta sozinha no fim) e só segura reservas do
-- mesmo profissional. O resto da função é o mesmo.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verificar_disponibilidade_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_dur INT;
    v_fim TIMESTAMPTZ;
    v_conf INT;
BEGIN
    IF NEW.status IN ('cancelado','ausente') THEN
        RETURN NEW;
    END IF;

    -- Uma reserva por vez na agenda deste profissional.
    PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || NEW.profissional_id::text, 0));

    SELECT duracao_minutos INTO v_dur FROM public.servicos WHERE id = NEW.servico_id;
    IF v_dur IS NULL THEN v_dur := 60; END IF;
    v_fim := NEW.data_hora + (v_dur || ' minutes')::interval;

    SELECT COUNT(*) INTO v_conf
    FROM public.agendamentos a
    JOIN public.servicos s ON a.servico_id = s.id
    WHERE a.profissional_id = NEW.profissional_id
      AND a.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND a.status NOT IN ('cancelado','ausente')
      AND a.data_hora < v_fim
      AND (a.data_hora + (COALESCE(s.duracao_minutos, 60) || ' minutes')::interval) > NEW.data_hora;

    IF v_conf > 0 THEN
        RAISE EXCEPTION 'Horário indisponível: este profissional já tem outro atendimento sobreposto (mesmo em clínica diferente).';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
