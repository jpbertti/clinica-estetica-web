-- ============================================================================
-- LGPD — Direitos do titular: exportar meus dados e excluir (anonimizar) conta.
-- RPCs SECURITY DEFINER que operam SEMPRE sobre o usuário autenticado (auth.uid()).
-- Idempotente.
-- ============================================================================

-- ---------- Exportar meus dados (acesso/portabilidade) ----------
CREATE OR REPLACE FUNCTION public.exportar_meus_dados()
RETURNS JSONB
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_out JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Não autenticado.';
    END IF;

    SELECT jsonb_build_object(
        'gerado_em', now(),
        'perfil', (
            SELECT to_jsonb(p) - 'comissao_produtos_percentual' - 'comissao_agendamentos_percentual'
            FROM public.perfis p WHERE p.id = v_uid
        ),
        'agendamentos', (
            SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
            FROM public.agendamentos a WHERE a.cliente_id = v_uid
        ),
        'avaliacoes', (
            SELECT COALESCE(jsonb_agg(to_jsonb(av)), '[]'::jsonb)
            FROM public.avaliacoes av WHERE av.cliente_id = v_uid
        ),
        'fichas_anamnese', (
            SELECT COALESCE(jsonb_agg(to_jsonb(f)), '[]'::jsonb)
            FROM public.fichas_anamnese f WHERE f.cliente_id = v_uid
        ),
        'termos_assinados', (
            SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            FROM public.termos_assinados t WHERE t.cliente_id = v_uid
        ),
        'fotos_sessoes', (
            SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
            FROM public.fotos_sessoes s WHERE s.cliente_id = v_uid
        ),
        'pacotes_contratados', (
            SELECT COALESCE(jsonb_agg(to_jsonb(pc)), '[]'::jsonb)
            FROM public.pacotes_contratados pc WHERE pc.cliente_id = v_uid
        ),
        'consentimentos', (
            SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
            FROM public.consentimentos c WHERE c.user_id = v_uid
        )
    ) INTO v_out;

    RETURN v_out;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.exportar_meus_dados() TO authenticated;

-- ---------- Excluir minha conta (desativação + liberação do e-mail) ----------
-- Desativa o acesso da conta (ativo=false) e cancela agendamentos futuros. Os
-- DADOS do cliente são PRESERVADOS para a clínica (controladora) — o cliente
-- continua aparecendo na base (nome + histórico), apenas marcado como INATIVO.
--
-- Além disso, LIBERA o e-mail original (troca por um placeholder único no perfil
-- antigo, no auth.users e na auth.identities). Assim, se a pessoa quiser voltar,
-- pode se cadastrar DO ZERO com o MESMO e-mail e isso cria uma conta nova
-- (novo auth.user + novo perfil), sem mexer no registro histórico antigo.
-- Restrito a contas do tipo 'cliente'.
CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
RETURNS VOID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_tipo  TEXT;
    v_email TEXT;
    v_freed TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Não autenticado.';
    END IF;

    SELECT tipo, email INTO v_tipo, v_email FROM public.perfis WHERE id = v_uid;
    IF v_tipo IS DISTINCT FROM 'cliente' THEN
        RAISE EXCEPTION 'Apenas contas de cliente podem usar a autoexclusão.';
    END IF;

    -- Placeholder único que libera o e-mail real para um novo cadastro.
    v_freed := 'encerrada+' || v_uid::text || '@conta-encerrada.local';

    -- Cancela agendamentos futuros ainda em aberto.
    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE cliente_id = v_uid
       AND data_hora > now()
       AND status NOT IN ('cancelado','concluido');

    -- Desativa o acesso e libera o e-mail no perfil (mantém nome + histórico).
    UPDATE public.perfis
       SET ativo = false,
           email = v_freed
     WHERE id = v_uid;

    -- Libera o e-mail também no Auth (a conta antiga não loga mais; o e-mail
    -- fica disponível para um novo signup que criará um novo usuário/perfil).
    UPDATE auth.users
       SET email = v_freed,
           email_change = '',
           email_change_token_new = ''
     WHERE id = v_uid;

    UPDATE auth.identities
       SET identity_data = jsonb_set(
               COALESCE(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_freed), true),
           provider_id = CASE WHEN provider_id = v_email THEN v_freed ELSE provider_id END
     WHERE user_id = v_uid AND provider = 'email';

    -- Registra a solicitação (auditoria) com o e-mail REAL.
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '1', 'autoexclusao_cliente');
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.excluir_meus_dados() TO authenticated;
