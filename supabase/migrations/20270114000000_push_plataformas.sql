-- ============================================================================
-- Avisos por push, PR A (banco). Escopo aprovado em 22/12/2026.
--
-- Toda notificação do sino (cliente, profissional e admin) já chamava a
-- send-push pelo gatilho trg_notificacao_push. Este PR:
--   * prepara o app nativo do futuro: push_subscriptions ganha `plataforma`
--     ('web', 'android', 'ios') e `token` (o token do FCM no aparelho). A linha
--     web segue com endpoint + p256dh + auth; a nativa só com o token.
--     A RPC registrar_push (web) não muda; registrar_push_nativo é a nova.
--   * o gatilho passa a mandar o tipo, o id da notificação e o número de não
--     lidas (número no ícone do app), e o link só quando a notificação traz
--     um (metadata.url ou metadata.link, sempre caminho do próprio app). Sem
--     link, o aparelho abre /aviso/<id>, que escolhe a tela pela área de quem
--     está logado (PR B).
--   * quem não tem aparelho inscrito não gera chamada HTTP nenhuma.
-- Teste: supabase/tests/push_plataformas.sql
-- ============================================================================

ALTER TABLE public.push_subscriptions
    ADD COLUMN IF NOT EXISTS plataforma TEXT NOT NULL DEFAULT 'web',
    ADD COLUMN IF NOT EXISTS token      TEXT;

ALTER TABLE public.push_subscriptions
    ALTER COLUMN endpoint DROP NOT NULL,
    ALTER COLUMN p256dh   DROP NOT NULL,
    ALTER COLUMN auth     DROP NOT NULL;

ALTER TABLE public.push_subscriptions
    DROP CONSTRAINT IF EXISTS chk_push_plataforma,
    ADD CONSTRAINT chk_push_plataforma CHECK (plataforma IN ('web', 'android', 'ios'));

-- Web: endpoint e chaves, sem token. Nativo: só o token.
ALTER TABLE public.push_subscriptions
    DROP CONSTRAINT IF EXISTS chk_push_dados,
    ADD CONSTRAINT chk_push_dados CHECK (
        (plataforma = 'web' AND endpoint IS NOT NULL AND p256dh IS NOT NULL AND auth IS NOT NULL AND token IS NULL)
        OR (plataforma <> 'web' AND token IS NOT NULL AND endpoint IS NULL AND p256dh IS NULL AND auth IS NULL)
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_subscriptions_token
    ON public.push_subscriptions(token) WHERE token IS NOT NULL;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('push.sessao_obrigatoria', 'Entre na sua conta para ativar os avisos.'),
    ('push.inscricao_invalida', 'Não foi possível ativar os avisos neste aparelho.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- App nativo (Android ou iPhone): o aparelho manda o token do FCM. Como na web,
-- o aparelho fica com a conta logada agora (o token é único).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_push_nativo(
    p_plataforma TEXT,
    p_token      TEXT,
    p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION '%', public.msg('push.sessao_obrigatoria') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_plataforma IS NULL OR p_plataforma NOT IN ('android', 'ios')
       OR p_token IS NULL OR length(p_token) < 20 OR length(p_token) > 4096 OR p_token ~ '\s' THEN
        RAISE EXCEPTION '%', public.msg('push.inscricao_invalida') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.push_subscriptions (user_id, plataforma, token, user_agent, ultimo_uso)
    VALUES (v_uid, p_plataforma, p_token, left(p_user_agent, 512), now())
    ON CONFLICT (token) WHERE token IS NOT NULL DO UPDATE
       SET user_id    = EXCLUDED.user_id,
           plataforma = EXCLUDED.plataforma,
           user_agent = EXCLUDED.user_agent,
           ultimo_uso = EXCLUDED.ultimo_uso;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_push_nativo(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_push_nativo(TEXT, TEXT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- Link do aviso: metadata.url (já limpa pelo fn_guard_notificacao) ou, sem
-- ela, metadata.link, desde que seja caminho do próprio app. NULL sem link.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_link_do_aviso(p_metadata JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN jsonb_typeof(p_metadata->'url') = 'string'
             AND left(p_metadata->>'url', 1) = '/'
             AND left(p_metadata->>'url', 2) NOT IN ('//', '/' || chr(92))
            THEN p_metadata->>'url'
        WHEN jsonb_typeof(p_metadata->'link') = 'string'
             AND left(p_metadata->>'link', 1) = '/'
             AND left(p_metadata->>'link', 2) NOT IN ('//', '/' || chr(92))
             AND length(p_metadata->>'link') <= 500
            THEN p_metadata->>'link'
    END;
$$;

REVOKE ALL ON FUNCTION public.fn_link_do_aviso(JSONB) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- O que vai para a send-push numa notificação. NULL quando a pessoa não tem
-- aparelho inscrito (não há para quem mandar). Separado do gatilho para o
-- teste conferir o conteúdo sem a chamada HTTP.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_push_da_notificacao(p_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
               'userId',        n.user_id,
               'title',         n.titulo,
               'body',          n.mensagem,
               'url',           public.fn_link_do_aviso(n.metadata),
               'tipo',          n.tipo,
               'notificacaoId', n.id,
               'naoLidas',      (SELECT count(*) FROM public.notificacoes x
                                  WHERE x.user_id = n.user_id AND x.is_lida IS NOT TRUE)
           )
      FROM public.notificacoes n
     WHERE n.id = p_id
       AND EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = n.user_id);
$$;

REVOKE ALL ON FUNCTION public.fn_push_da_notificacao(UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Push automático de toda notificação. Falha de push nunca bloqueia o INSERT.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notificacao_push()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_corpo JSONB;
BEGIN
    BEGIN
        v_corpo := public.fn_push_da_notificacao(NEW.id);
        IF v_corpo IS NOT NULL THEN
            PERFORM public.invoke_edge_function('send-push', v_corpo);
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_notificacao_push: %', SQLERRM;
    END;
    RETURN NEW;
END;
$$;
