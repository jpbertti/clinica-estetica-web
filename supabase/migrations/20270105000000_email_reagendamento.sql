-- ============================================================================
-- E-mail de reagendamento
-- ----------------------------------------------------------------------------
-- Quando o horário de um agendamento muda (pela clínica ou pela cliente), a
-- cliente recebe "Reagendamento realizado com sucesso", com a data anterior e
-- a nova. Antes, a troca de horário de um agendamento confirmado mandava outra
-- confirmação, sem dizer o que mudou.
--
--   * trg_email_agendamento_reagendado: o horário muda num agendamento em
--     aberto (reservado, pendente ou confirmado) para um horário futuro. Manda
--     a data anterior junto, porque depois do UPDATE o banco já não a tem.
--   * fn_email_agendamento_confirmado: a confirmação sai quando o status vira
--     'confirmado' sem troca de horário. A clínica reagenda e confirma no mesmo
--     UPDATE: sai só o e-mail do reagendamento.
--
-- Os dois chamam a send-email pelo invoke_edge_function; o pg_net só chama
-- depois do COMMIT e a falha nunca bloqueia o agendamento.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_confirmado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'confirmado'
       AND NEW.data_hora > now()
       AND (TG_OP = 'INSERT'
            OR (OLD.status IS DISTINCT FROM 'confirmado'
                AND OLD.data_hora IS NOT DISTINCT FROM NEW.data_hora)) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_confirmado',
                'agendamentoId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_confirmado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_confirmado() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_reagendado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.data_hora IS DISTINCT FROM NEW.data_hora
       AND NEW.status IN ('reservado', 'pendente', 'confirmado')
       AND NEW.data_hora > now() THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_reagendado',
                'agendamentoId', NEW.id,
                'anteriorEm',    OLD.data_hora
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_reagendado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_reagendado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_agendamento_reagendado ON public.agendamentos;
CREATE TRIGGER trg_email_agendamento_reagendado
    AFTER UPDATE OF data_hora ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_agendamento_reagendado();
