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

-- ---------- Excluir minha conta (desativação) ----------
-- Desativa o acesso da conta (ativo=false) e cancela agendamentos futuros. Os
-- DADOS do cliente são PRESERVADOS para a clínica (controladora) — o cliente
-- continua aparecendo na base, apenas marcado como INATIVO. Após isso o cliente
-- não consegue mais logar (bloqueado por ativo=false no app).
-- Restrito a contas do tipo 'cliente'.
CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
RETURNS VOID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_tipo  TEXT;
    v_email TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Não autenticado.';
    END IF;

    SELECT tipo, email INTO v_tipo, v_email FROM public.perfis WHERE id = v_uid;
    IF v_tipo IS DISTINCT FROM 'cliente' THEN
        RAISE EXCEPTION 'Apenas contas de cliente podem usar a autoexclusão.';
    END IF;

    -- Cancela agendamentos futuros ainda em aberto.
    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE cliente_id = v_uid
       AND data_hora > now()
       AND status NOT IN ('cancelado','concluido');

    -- Apenas desativa o acesso (mantém os dados do cliente).
    UPDATE public.perfis SET ativo = false WHERE id = v_uid;

    -- Registra a solicitação (auditoria).
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '1', 'autoexclusao_cliente');
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.excluir_meus_dados() TO authenticated;
