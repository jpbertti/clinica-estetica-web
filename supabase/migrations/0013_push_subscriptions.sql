-- 0013_push_subscriptions.sql
-- Web Push (PWA): guarda as inscrições de push do navegador por usuário.
-- Cada navegador/dispositivo gera uma subscription (endpoint + chaves p256dh/auth).
-- O envio é feito pela Edge Function `send-push` usando service_role (ignora RLS).

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL UNIQUE,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    user_agent  TEXT,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo_uso  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
    ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- O usuário gerencia apenas as próprias inscrições. O envio (service_role) ignora RLS.
DROP POLICY IF EXISTS "Push: ver proprias" ON public.push_subscriptions;
CREATE POLICY "Push: ver proprias" ON public.push_subscriptions
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: criar proprias" ON public.push_subscriptions;
CREATE POLICY "Push: criar proprias" ON public.push_subscriptions
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: atualizar proprias" ON public.push_subscriptions;
CREATE POLICY "Push: atualizar proprias" ON public.push_subscriptions
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: excluir proprias" ON public.push_subscriptions;
CREATE POLICY "Push: excluir proprias" ON public.push_subscriptions
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Disparo automático: ao inserir uma notificação, chama a Edge Function
-- `send-push` (via pg_net) para entregar o push ao dono da notificação.
-- É BEST-EFFORT: se a extensão pg_net ou as configurações não existirem, a
-- exceção é engolida e o INSERT da notificação segue normalmente.
--
-- Configure (uma vez, como admin do projeto) para ativar o disparo:
--   ALTER DATABASE postgres SET app.settings.functions_url    = 'https://<ref>.functions.supabase.co';
--   ALTER DATABASE postgres SET app.settings.service_role_key = '<SERVICE_ROLE_KEY>';
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notificacao_push()
RETURNS TRIGGER AS $$
DECLARE
    base_url TEXT;
    svc_key  TEXT;
BEGIN
    BEGIN
        base_url := current_setting('app.settings.functions_url', true);
        svc_key  := current_setting('app.settings.service_role_key', true);
        IF base_url IS NULL OR svc_key IS NULL OR base_url = '' OR svc_key = '' THEN
            RETURN NEW; -- não configurado: não tenta enviar
        END IF;

        PERFORM net.http_post(
            url     := base_url || '/send-push',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || svc_key
            ),
            body    := jsonb_build_object(
                'userId', NEW.user_id,
                'title',  NEW.titulo,
                'body',   NEW.mensagem,
                'url',    COALESCE(NEW.metadata->>'url', '/')
            )
        );
    EXCEPTION WHEN OTHERS THEN
        -- pg_net ausente / configuração inválida / etc.: não quebra o INSERT.
        NULL;
    END;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_notificacao_push ON public.notificacoes;
CREATE TRIGGER trg_notificacao_push
    AFTER INSERT ON public.notificacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_notificacao_push();
