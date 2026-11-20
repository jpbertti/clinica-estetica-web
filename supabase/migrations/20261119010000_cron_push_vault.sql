-- ============================================================================
-- Agendamentos (pg_cron), chamadas HTTP (pg_net) e segredos no Vault
-- ----------------------------------------------------------------------------
-- O banco chama Edge Functions em três casos:
--   * push a cada nova notificação  (trigger trg_notificacao_push → send-push)
--   * lembretes de WhatsApp de hora em hora (cron → send-whatsapp-reminders)
--   * transições de assinatura, 1x por dia (cron → função SQL, sem HTTP)
--
-- As credenciais ficam no Vault, nunca no SQL versionado. Segredos esperados
-- (criados fora das migrations, com vault.create_secret):
--   functions_url  https://<ref>.supabase.co/functions/v1
--   anon_key       JWT anon legado (público; só passa no verify_jwt do gateway)
--   cron_secret    mesmo valor do secret CRON_SECRET das Edge Functions
--
-- Usamos o CRON_SECRET em vez da service_role: se vazar, só dispara push e
-- lembretes, sem dar acesso ao banco.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- Helper: chama uma Edge Function com as credenciais do Vault.
-- Retorna o id da requisição do pg_net, ou NULL se faltar algum segredo.
-- Uso interno (triggers e cron): ninguém do app pode executar.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_url    TEXT;
    v_anon   TEXT;
    v_secret TEXT;
BEGIN
    SELECT decrypted_secret INTO v_url    FROM vault.decrypted_secrets WHERE name = 'functions_url';
    SELECT decrypted_secret INTO v_anon   FROM vault.decrypted_secrets WHERE name = 'anon_key';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret';

    IF v_url IS NULL OR v_anon IS NULL OR v_secret IS NULL THEN
        RAISE WARNING 'invoke_edge_function(%): segredos do Vault ausentes', p_name;
        RETURN NULL;
    END IF;

    RETURN net.http_post(
        url     := rtrim(v_url, '/') || '/' || p_name,
        headers := jsonb_build_object(
            'Content-Type',  'application/json',
            'Authorization', 'Bearer ' || v_anon,
            'x-cron-secret', v_secret
        ),
        body    := p_body
    );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_edge_function(TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Push automático: o trigger passa a usar o helper (antes lia app.settings.*,
-- que não pode ser definido no Supabase hospedado). Falha de push nunca
-- bloqueia o INSERT da notificação.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notificacao_push()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    BEGIN
        PERFORM public.invoke_edge_function('send-push', jsonb_build_object(
            'userId', NEW.user_id,
            'title',  NEW.titulo,
            'body',   NEW.mensagem,
            'url',    COALESCE(NEW.metadata->>'url', '/')
        ));
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_notificacao_push: %', SQLERRM;
    END;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- Jobs (horários em UTC; Brasília = UTC-3)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembretes_whatsapp') THEN
        PERFORM cron.unschedule('lembretes_whatsapp');
    END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'processar_assinaturas_vencidas') THEN
        PERFORM cron.unschedule('processar_assinaturas_vencidas');
    END IF;
END $$;

-- De hora em hora, no minuto 0 (casa com REMINDER_WINDOW_MINUTES=60).
SELECT cron.schedule('lembretes_whatsapp', '0 * * * *',
    $$SELECT public.invoke_edge_function('send-whatsapp-reminders');$$);

-- 03:07 UTC = 00:07 em Brasília.
SELECT cron.schedule('processar_assinaturas_vencidas', '7 3 * * *',
    $$SELECT public.fn_processar_assinaturas_vencidas();$$);
