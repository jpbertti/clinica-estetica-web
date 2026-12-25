-- ============================================================================
-- Auditoria de dezembro, P-10 e P-11: baixar e excluir meus dados
-- ----------------------------------------------------------------------------
-- P-10: "Baixar meus dados" trazia 8 assuntos. Faltavam evoluções, orientações,
-- fidelidade, compras, lista de espera, orçamentos, pagamentos, notas fiscais...
-- A lista agora é uma função só, e o teste falha quando nasce uma tabela com
-- cliente_id que não está nela.
-- P-11: a exclusão da conta deixava a data de nascimento e as sessões abertas.
--
-- Teste: supabase/tests/lgpd_exportacao_e_exclusao.sql
-- ============================================================================

-- Uma linha por tabela com dados da cliente.
--   ocultar: segredo (tokens) ou dado que é da clínica (comissão, caixa, quem lançou);
--   fora:    quando não nulo, a tabela não entra no arquivo, e este é o motivo.
CREATE OR REPLACE FUNCTION public.fn_exportacao_tabelas()
RETURNS TABLE (tabela TEXT, coluna TEXT, ocultar TEXT[], fora TEXT)
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    VALUES
    ('agendamentos', 'cliente_id', ARRAY['acao_token','valor_comissao','caixa_id','desconto_aplicado_por','liberado_por'], NULL::TEXT),
    ('aniversarios_envios', 'cliente_id', ARRAY['criado_por'], NULL),
    ('auditoria_acesso', 'cliente_id', ARRAY['usuario_id'], NULL),
    ('avaliacoes', 'cliente_id', '{}', NULL),
    ('avaliacoes_convites', 'cliente_id', '{}', NULL),
    ('clinica_cliente_notas', 'cliente_id', '{}', 'anotação interna da equipe'),
    ('clinica_cliente_pedidos', 'cliente_id', ARRAY['solicitado_por'], NULL),
    ('clinica_clientes', 'cliente_id', ARRAY['retorno_token'], NULL),
    ('clinicas_favoritas', 'cliente_id', '{}', NULL),
    ('clinicas_visitadas', 'cliente_id', '{}', NULL),
    ('cobrancas_avulsas', 'cliente_id', ARRAY['token','criado_por','cancelado_por'], NULL),
    ('consentimentos', 'user_id', '{}', NULL),
    ('contas', 'cliente_id', '{}', 'livro-caixa da clínica; os pagamentos da cliente saem em pagamentos_transacoes e vendas_produtos'),
    ('cupons_clinica', 'cliente_id', ARRAY['criado_por'], NULL),
    ('cupons_clinica_usos', 'cliente_id', ARRAY['aplicado_por'], NULL),
    ('evolucoes', 'cliente_id', ARRAY['criado_por'], NULL),
    ('faltas_liberacoes', 'cliente_id', ARRAY['liberada_por'], NULL),
    ('faltas_ocorrencias', 'cliente_id', ARRAY['taxa_resolvida_por','desconsiderada_por','conta_id'], NULL),
    ('fichas_anamnese', 'cliente_id', '{}', NULL),
    ('fichas_anamnese_versoes', 'cliente_id', '{}', NULL),
    ('fidelidade_transacoes', 'cliente_id', ARRAY['criado_por'], NULL),
    ('fotos_sessoes', 'cliente_id', '{}', NULL),
    ('lista_espera', 'cliente_id', ARRAY['criado_por'], NULL),
    ('nfse_notas', 'cliente_id', ARRAY['criado_por'], NULL),
    ('notificacoes', 'user_id', ARRAY['remetente_id'], NULL),
    ('orcamentos', 'cliente_id', ARRAY['token','nota_interna','criado_por'], NULL),
    ('orientacoes_enviadas', 'cliente_id', ARRAY['enviado_por'], NULL),
    ('pacotes_contratados', 'cliente_id', ARRAY['caixa_id','comissao_percentual'], NULL),
    ('pagamentos_transacoes', 'cliente_id', '{}', NULL),
    ('push_subscriptions', 'user_id', ARRAY['endpoint','p256dh','auth','token'], NULL),
    ('retornos_contatos', 'cliente_id', ARRAY['criado_por'], NULL),
    ('retornos_dispensados', 'cliente_id', ARRAY['criado_por'], NULL),
    ('termos_assinados', 'cliente_id', ARRAY['invalidado_por'], NULL),
    ('vendas_produtos', 'cliente_id', ARRAY['caixa_id','usuario_id','comissao_aplicada','valor_comissao_bruta','valor_comissao_liquida'], NULL);
$$;
REVOKE ALL ON FUNCTION public.fn_exportacao_tabelas() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exportar_meus_dados()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_out    JSONB;
    v_linhas JSONB;
    r        RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION '%', public.msg('conta.nao_autenticado') USING ERRCODE = '42501';
    END IF;
    SELECT jsonb_build_object('gerado_em', now(),
               'perfil', to_jsonb(p) - 'comissao_produtos_percentual' - 'comissao_agendamentos_percentual')
      INTO v_out FROM public.perfis p WHERE p.id = v_uid;

    FOR r IN SELECT * FROM public.fn_exportacao_tabelas() t WHERE t.fora IS NULL LOOP
        EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(x) - $2), ''[]''::jsonb) FROM public.%I x WHERE x.%I = $1',
                       r.tabela, r.coluna)
           INTO v_linhas USING v_uid, r.ocultar;
        v_out := v_out || jsonb_build_object(r.tabela, v_linhas);
    END LOOP;

    -- Itens que não têm a cliente na própria linha.
    RETURN v_out || jsonb_build_object(
        'evolucao_produtos', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM public.evolucao_produtos x
                               JOIN public.evolucoes e ON e.id = x.evolucao_id WHERE e.cliente_id = v_uid),
        'evolucao_adendos', (SELECT COALESCE(jsonb_agg(to_jsonb(x) - 'autor_id'), '[]'::jsonb) FROM public.evolucao_adendos x
                               JOIN public.evolucoes e ON e.id = x.evolucao_id WHERE e.cliente_id = v_uid),
        'fotos_arquivos', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM public.fotos_arquivos x
                               JOIN public.fotos_sessoes s ON s.id = x.sessao_id WHERE s.cliente_id = v_uid),
        'orcamento_itens', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM public.orcamento_itens x
                               JOIN public.orcamentos o ON o.id = x.orcamento_id WHERE o.cliente_id = v_uid),
        'cobranca_avulsa_itens', (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM public.cobranca_avulsa_itens x
                               JOIN public.cobrancas_avulsas c ON c.id = x.cobranca_id WHERE c.cliente_id = v_uid));
END;
$$;
REVOKE ALL ON FUNCTION public.exportar_meus_dados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exportar_meus_dados() TO authenticated, service_role;

-- Ficha de conta encerrada não devolve a data de nascimento ao perfil.
CREATE OR REPLACE FUNCTION public.fn_anamnese_nascimento()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v DATE := public.fn_nascimento_de_texto(NEW.respostas_cliente->>'data_nascimento');
BEGIN
    IF v IS NOT NULL THEN
        UPDATE public.perfis SET data_nascimento = v
         WHERE id = NEW.cliente_id AND data_nascimento IS NULL
           AND email NOT LIKE 'encerrada+%@conta-encerrada.local';
    END IF;
    RETURN NULL;
END;
$$;

-- Quem já encerrou a conta também perde a data que tinha ficado.
UPDATE public.perfis SET data_nascimento = NULL
 WHERE email LIKE 'encerrada+%@conta-encerrada.local' AND data_nascimento IS NOT NULL;

CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
           telefone = NULL, cpf = NULL, avatar_url = NULL, data_nascimento = NULL
     WHERE p.id = v_uid;

    UPDATE auth.users u
       SET email = v_freed, email_change = '', email_change_token_new = '',
           phone = NULL, phone_change = '', raw_user_meta_data = '{}'::jsonb
     WHERE u.id = v_uid;
    UPDATE auth.identities i
       SET identity_data = jsonb_build_object('sub', v_uid::text, 'email', v_freed),
           provider_id = CASE WHEN i.provider_id = v_email THEN v_freed ELSE i.provider_id END
     WHERE i.user_id = v_uid AND i.provider = 'email';

    -- Encerra o login em todos os aparelhos (os refresh tokens caem junto).
    DELETE FROM auth.sessions s WHERE s.user_id = v_uid;

    -- Registro do pedido (base legal da exclusão), com o e-mail de antes.
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '2', 'autoexclusao_cliente');
END;
$function$;
