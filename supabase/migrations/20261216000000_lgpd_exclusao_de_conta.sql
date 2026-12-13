-- ============================================================================
-- Auditoria 12/12, V5: "Excluir minha conta" apaga os dados pessoais (LGPD)
-- ----------------------------------------------------------------------------
-- Antes, a autoexclusão só trocava o e-mail e desligava a conta: nome,
-- telefone e CPF ficavam, a clínica seguia vendo a pessoa, e o telefone
-- continuava "em uso". Agora (decisão D4):
-- - nome vira "Cliente removida"; telefone, CPF e foto são apagados;
-- - os metadados do login (nome, telefone, CPF do cadastro) e o telefone do
--   Auth também;
-- - agendamentos futuros e a lista de espera são cancelados;
-- - o histórico (atendimentos, fichas, termos, fotos de sessão) fica com a
--   clínica pelo prazo legal, que limpar_dados_vencidos já aplica.
-- O arquivo da foto que a própria cliente enviou é apagado pela tela antes
-- desta chamada (o Storage só apaga pela API).
--
-- Teste: supabase/tests/seguranca_v5_exclusao_de_conta.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('conta.nao_autenticado', 'Não autenticado.'),
    ('conta.exclusao_so_cliente', 'Apenas contas de cliente podem usar a autoexclusão.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_tipo  TEXT;
    v_email TEXT;
    v_freed TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION '%', public.msg('conta.nao_autenticado') USING ERRCODE = '42501';
    END IF;
    SELECT p.tipo, p.email INTO v_tipo, v_email FROM public.perfis p WHERE p.id = v_uid;
    IF v_tipo IS DISTINCT FROM 'cliente' THEN
        RAISE EXCEPTION '%', public.msg('conta.exclusao_so_cliente') USING ERRCODE = '42501';
    END IF;
    -- Endereço único que libera o e-mail real para um cadastro novo.
    v_freed := 'encerrada+' || v_uid::text || '@conta-encerrada.local';

    UPDATE public.agendamentos a SET status = 'cancelado'
     WHERE a.cliente_id = v_uid AND a.data_hora > now() AND a.status NOT IN ('cancelado', 'concluido');
    UPDATE public.lista_espera le SET status = 'cancelado'
     WHERE le.cliente_id = v_uid AND le.status = 'aguardando';
    DELETE FROM public.push_subscriptions ps WHERE ps.user_id = v_uid;

    UPDATE public.perfis p
       SET ativo = false, email = v_freed, nome_completo = 'Cliente removida',
           telefone = NULL, cpf = NULL, avatar_url = NULL
     WHERE p.id = v_uid;

    UPDATE auth.users u
       SET email = v_freed, email_change = '', email_change_token_new = '',
           phone = NULL, phone_change = '', raw_user_meta_data = '{}'::jsonb
     WHERE u.id = v_uid;
    UPDATE auth.identities i
       SET identity_data = jsonb_build_object('sub', v_uid::text, 'email', v_freed),
           provider_id = CASE WHEN i.provider_id = v_email THEN v_freed ELSE i.provider_id END
     WHERE i.user_id = v_uid AND i.provider = 'email';

    -- Registro do pedido (base legal da exclusão), com o e-mail de antes.
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '2', 'autoexclusao_cliente');
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_meus_dados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_meus_dados() TO authenticated;
