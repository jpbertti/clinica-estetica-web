-- ============================================================================
-- Auditoria de dezembro, P-12: estorno parcial, contestação e valor divergente
-- ----------------------------------------------------------------------------
-- Antes: pedir o estorno já contava como estornado, o estorno parcial passava
-- sem registro e um valor diferente do cobrado só ia para o log.
-- Agora o asaas-webhook separa "pedido" de "concluído" e usa daqui:
--   fn_pagamento_estornar_parte  lança no caixa a parte devolvida;
--   fn_pagamento_avisar_clinica  conta à clínica o que precisa de atenção.
--
-- Teste: supabase/tests/estorno_parcial.sql
-- ============================================================================

-- Um aviso por motivo e transação, mesmo com o webhook repetido.
CREATE OR REPLACE FUNCTION public.fn_pagamento_avisar_clinica(p_transacao UUID, p_motivo TEXT, p_valor NUMERIC DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx     public.pagamentos_transacoes;
    v_chave  TEXT := p_motivo || COALESCE(':' || p_valor::text, '');
    v_quem   TEXT;
    v_titulo TEXT;
    v_texto  TEXT;
    v_reais  TEXT := 'R$ ' || translate(to_char(COALESCE(p_valor, 0), 'FM999,999,990.00'), ',.', '.,');
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao;
    IF NOT FOUND OR EXISTS (
        SELECT 1 FROM public.notificacoes n
         WHERE n.clinica_id = v_tx.clinica_id AND n.tipo = 'pagamento_atencao'
           AND n.metadata ->> 'transacaoId' = v_tx.id::text AND n.metadata ->> 'chave' = v_chave) THEN
        RETURN;
    END IF;
    v_quem := COALESCE((SELECT p.nome_completo FROM public.perfis p WHERE p.id = v_tx.cliente_id) || ': ', '')
              || 'pagamento de R$ ' || translate(to_char(v_tx.valor, 'FM999,999,990.00'), ',.', '.,') || '. ';
    CASE p_motivo
        WHEN 'valor_divergente' THEN
            v_titulo := 'Pagamento com valor diferente';
            v_texto  := 'O Asaas recebeu ' || v_reais || ', então o app não marcou como pago. Confira na sua conta do Asaas.';
        WHEN 'contestacao' THEN
            v_titulo := 'Pagamento contestado no cartão';
            v_texto  := 'A cliente contestou a compra. Envie os documentos pelo Asaas dentro do prazo. O pagamento só sai do caixa se a contestação for aceita.';
        WHEN 'estorno_negado' THEN
            v_titulo := 'Estorno não concluído';
            v_texto  := 'O estorno pedido no Asaas foi negado ou cancelado. O pagamento continua valendo. Confira o motivo na sua conta do Asaas.';
        WHEN 'estorno_parcial' THEN
            v_titulo := 'Estorno de parte do pagamento';
            v_texto  := v_reais || ' voltaram para a cliente e saíram do caixa. O atendimento continua como pago.';
        WHEN 'estorno_parcial_manual' THEN
            v_titulo := 'Estorno de parte do pagamento';
            v_texto  := v_reais || ' voltaram para a cliente. Como este pagamento tem mais de um item, lance a saída no financeiro.';
        ELSE RETURN;
    END CASE;
    PERFORM public.notificar_admins(v_tx.clinica_id, v_titulo, v_quem || v_texto, 'pagamento_atencao',
        jsonb_build_object('transacaoId', v_tx.id, 'agendamentoId', v_tx.agendamento_id, 'chave', v_chave));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_avisar_clinica(UUID, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_avisar_clinica(UUID, TEXT, NUMERIC) TO service_role;

-- p_total: tudo o que já voltou desta cobrança, como o Asaas informa. Só a
-- diferença desde a última vez é lançada, então repetir o aviso não duplica.
CREATE OR REPLACE FUNCTION public.fn_pagamento_estornar_parte(p_transacao UUID, p_total NUMERIC)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx      public.pagamentos_transacoes;
    v_ag      public.agendamentos;
    v_novo    NUMERIC;
    v_troco   NUMERIC;
    v_resto   NUMERIC;
    v_liquido NUMERIC;
    v_chave   TEXT;
    v_alvo    UUID;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;
    IF v_tx.status <> 'confirmado' THEN RETURN false; END IF;

    v_novo := LEAST(p_total, v_tx.valor) - COALESCE((v_tx.aplicacao ->> 'estornado')::numeric, 0);
    IF v_novo IS NULL OR v_novo <= 0 THEN RETURN false; END IF;

    -- Primeiro abate o que já estava marcado para devolver (pagamento em dobro).
    v_troco := LEAST(COALESCE((v_tx.aplicacao ->> 'devolver')::numeric, 0), v_novo);
    v_resto := CASE WHEN COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true) THEN v_novo - v_troco ELSE 0 END;
    -- 'ok' fica explícito: sem ele, o orçamento e o link entendem "não aplicado".
    UPDATE public.pagamentos_transacoes
       SET aplicacao = CASE WHEN aplicacao IS NULL THEN '{"ok": true}'::jsonb ELSE aplicacao END
                       || jsonb_build_object('estornado', COALESCE((aplicacao ->> 'estornado')::numeric, 0) + v_novo)
                       || CASE WHEN v_troco > 0
                               THEN jsonb_build_object('devolver', (aplicacao ->> 'devolver')::numeric - v_troco)
                               ELSE '{}'::jsonb END
     WHERE id = v_tx.id;

    -- Orçamento e link somam vários itens: não dá para saber qual voltou.
    IF v_tx.orcamento_id IS NOT NULL OR v_tx.cobranca_avulsa_id IS NOT NULL THEN
        PERFORM public.fn_pagamento_avisar_clinica(v_tx.id, 'estorno_parcial_manual', v_novo);
        RETURN true;
    END IF;

    IF v_tx.agendamento_id IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos WHERE id = v_tx.agendamento_id FOR UPDATE;
        IF v_resto > 0 THEN
            PERFORM set_config('app.pagamento_gateway', 'on', true);
            UPDATE public.agendamentos
               SET valor_pago        = GREATEST(COALESCE(valor_pago, 0) - v_resto, 0),
                   valor_pago_online = GREATEST(COALESCE(valor_pago_online, 0) - v_resto, 0),
                   -- Cancelado com taxa: a clínica devolveu a parte dela.
                   reembolso_pendente = CASE WHEN status = 'cancelado' THEN false ELSE reembolso_pendente END
             WHERE id = v_ag.id;
            PERFORM set_config('app.pagamento_gateway', 'off', true);
        END IF;
        PERFORM public.fn_pagamento_rever_reembolso(v_ag.id);
        v_chave := 'agendamento_id'; v_alvo := v_ag.id;
    ELSIF v_tx.pacote_contratado_id IS NOT NULL THEN
        v_chave := 'pacote_contratado_id'; v_alvo := v_tx.pacote_contratado_id;
    END IF;

    IF v_resto > 0 AND v_alvo IS NOT NULL THEN
        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
          INTO v_liquido FROM public.contas
         WHERE clinica_id = v_tx.clinica_id AND categoria IN ('procedimento', 'pacote', 'estorno')
           AND (metadata ->> v_chave) = v_alvo::text;
        v_resto := LEAST(v_resto, v_liquido);
        IF v_resto > 0 THEN
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento, cliente_id, metadata
            ) VALUES (
                v_tx.clinica_id, 'Estorno parcial de pagamento online', 'Parte do pagamento devolvida pelo gateway.',
                v_resto, 'pagar', 'estorno',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_tx.cliente_id,
                jsonb_build_object(v_chave, v_alvo, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
            );
        END IF;
    END IF;
    PERFORM public.fn_pagamento_avisar_clinica(v_tx.id, 'estorno_parcial', v_novo);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_estornar_parte(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_estornar_parte(UUID, NUMERIC) TO service_role;
