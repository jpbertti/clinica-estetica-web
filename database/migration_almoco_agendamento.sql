-- ============================================================================
-- Migration: bloquear agendamento sobre o intervalo de ALMOÇO do profissional
-- ----------------------------------------------------------------------------
-- Reforço server-side (defesa em profundidade) para a regra que já existe no
-- seletor de horários do app. Mesmo que algum fluxo (API, import, bug de UI)
-- tente gravar um agendamento que cai dentro do almoço do profissional naquela
-- clínica/dia-da-semana, o trigger rejeita.
--
-- Espelha o estilo de `verificar_disponibilidade_agendamento` (BEFORE INSERT/
-- UPDATE, SECURITY DEFINER). O almoço é armazenado por (profissional, clínica,
-- dia_semana) como TIME local; por isso convertemos `data_hora` (TIMESTAMPTZ)
-- para o fuso da clínica antes de extrair o dia da semana e a faixa de horário.
--
-- Idempotente: pode ser reaplicada sem efeitos colaterais.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verificar_almoco_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_dur     INT;
    v_tz      TEXT := 'America/Sao_Paulo';
    v_local   TIMESTAMP;     -- data/hora em horário local da clínica
    v_dow     INT;           -- 0=Dom .. 6=Sáb (local)
    v_ini_t   TIME;          -- início do atendimento (hora local)
    v_fim_t   TIME;          -- fim do atendimento (hora local)
    v_lunch   RECORD;
BEGIN
    -- Cancelados/ausentes não ocupam agenda → não precisam validar almoço.
    IF NEW.status IN ('cancelado','ausente') THEN
        RETURN NEW;
    END IF;

    SELECT duracao_minutos INTO v_dur FROM public.servicos WHERE id = NEW.servico_id;
    IF v_dur IS NULL THEN v_dur := 60; END IF;

    -- Converte o instante (UTC) para a hora de parede da clínica.
    v_local := NEW.data_hora AT TIME ZONE v_tz;
    v_dow   := EXTRACT(DOW FROM v_local)::INT;
    v_ini_t := v_local::time;
    v_fim_t := (v_local + (v_dur || ' minutes')::interval)::time;

    SELECT hora_inicio, hora_fim
      INTO v_lunch
      FROM public.horarios_almoco_profissional
     WHERE profissional_id = NEW.profissional_id
       AND clinica_id      = NEW.clinica_id
       AND dia_semana      = v_dow
       AND ativo           = true
     LIMIT 1;

    IF FOUND
       AND v_lunch.hora_inicio IS NOT NULL
       AND v_lunch.hora_fim   IS NOT NULL
       AND v_lunch.hora_fim > v_lunch.hora_inicio
    THEN
        -- Sobreposição de [início, fim) do atendimento com [almoço_ini, almoço_fim).
        -- Encostar nas bordas (terminar exatamente no início do almoço, ou começar
        -- exatamente no fim) é permitido.
        IF v_ini_t < v_lunch.hora_fim AND v_fim_t > v_lunch.hora_inicio THEN
            RAISE EXCEPTION 'Horário indisponível: este horário cai no intervalo de almoço do profissional.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_check_almoco ON public.agendamentos;
CREATE TRIGGER trg_check_almoco
BEFORE INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.verificar_almoco_agendamento();
