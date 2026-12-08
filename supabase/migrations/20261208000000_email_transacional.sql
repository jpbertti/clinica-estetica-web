-- ============================================================================
-- Item 5.1: e-mails transacionais que o banco dispara
-- ----------------------------------------------------------------------------
-- Os dois chamam a Edge Function send-email pelo invoke_edge_function (Vault:
-- functions_url, anon_key e cron_secret). A função lê os dados de novo e manda
-- pelo Resend; sem RESEND_API_KEY ela responde 503 e nada sai.
--
--   * trg_email_agendamento_confirmado: o status vira 'confirmado' (ou o
--     horário muda já confirmado) num horário futuro → e-mail para a cliente.
--     O pg_net só chama depois do COMMIT; falha nunca bloqueia o agendamento.
--   * cron email_trial_acabando, 1x por dia → aviso de fim do teste (3 e 1 dia
--     antes), para os admins de quem ainda não escolheu plano.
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
            OR OLD.status IS DISTINCT FROM 'confirmado'
            OR OLD.data_hora IS DISTINCT FROM NEW.data_hora) THEN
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

DROP TRIGGER IF EXISTS trg_email_agendamento_confirmado ON public.agendamentos;
CREATE TRIGGER trg_email_agendamento_confirmado
    AFTER INSERT OR UPDATE OF status, data_hora ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_agendamento_confirmado();

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email_trial_acabando') THEN
        PERFORM cron.unschedule('email_trial_acabando');
    END IF;
END $$;

-- 12:00 UTC = 09:00 em Brasília.
SELECT cron.schedule('email_trial_acabando', '0 12 * * *',
    $$SELECT public.invoke_edge_function('send-email', '{"tarefa":"trial_acabando"}'::jsonb);$$);
