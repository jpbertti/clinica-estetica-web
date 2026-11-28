-- ============================================================================
-- Segurança C21 e C22: avisos e push
-- ----------------------------------------------------------------------------
-- C21: o link do aviso (metadata.url) vai para o push e é aberto no clique.
--      Agora só fica gravado caminho do próprio app ("/..."); link de outro
--      site, "//site" ou "javascript:" é retirado na gravação.
-- C22: a inscrição de push (uma por navegador, endpoint único) ficava presa à
--      conta que ativou primeiro; a RLS impedia a conta seguinte de assumir.
--      A RPC registrar_push passa o aparelho para quem está logado agora.
-- Teste: supabase/tests/seguranca_c21_c22_push.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_guard_notificacao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_url TEXT;
BEGIN
    -- Link do aviso só dentro do app, venha de onde vier (C21).
    IF TG_OP = 'INSERT' AND NEW.metadata ? 'url' THEN
        v_url := NEW.metadata->>'url';
        IF jsonb_typeof(NEW.metadata->'url') <> 'string'
           OR left(v_url, 1) <> '/'
           OR left(v_url, 2) IN ('//', '/' || chr(92)) THEN
            NEW.metadata := NEW.metadata - 'url';
        END IF;
    END IF;

    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.remetente_id := auth.uid();
        NEW.data_criacao := now();
        NEW.is_lida      := false;
    ELSE
        -- O destinatário só marca como lida; o conteúdo não muda.
        NEW.user_id      := OLD.user_id;
        NEW.remetente_id := OLD.remetente_id;
        NEW.clinica_id   := OLD.clinica_id;
        NEW.titulo       := OLD.titulo;
        NEW.mensagem     := OLD.mensagem;
        NEW.tipo         := OLD.tipo;
        NEW.data_criacao := OLD.data_criacao;
        NEW.metadata     := OLD.metadata;
    END IF;
    RETURN NEW;
END;
$$;

-- O aparelho (endpoint) fica com a conta logada agora (C22).
CREATE OR REPLACE FUNCTION public.registrar_push(
    p_endpoint   TEXT,
    p_p256dh     TEXT,
    p_auth       TEXT,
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
        RAISE EXCEPTION 'Sessão obrigatória.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR length(p_endpoint) > 2048
       OR COALESCE(p_p256dh, '') = '' OR length(p_p256dh) > 512
       OR COALESCE(p_auth, '') = '' OR length(p_auth) > 512 THEN
        RAISE EXCEPTION 'Inscrição de push inválida.' USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, ultimo_uso)
    VALUES (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 512), now())
    ON CONFLICT (endpoint) DO UPDATE
       SET user_id    = EXCLUDED.user_id,
           p256dh     = EXCLUDED.p256dh,
           auth       = EXCLUDED.auth,
           user_agent = EXCLUDED.user_agent,
           ultimo_uso = EXCLUDED.ultimo_uso;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT, TEXT) TO authenticated;
