-- ============================================================================
-- Auditoria de dezembro, P-05: pagamento em dobro da cliente
-- ----------------------------------------------------------------------------
-- A cliente gera um Pix, troca para o cartão e paga os dois. O segundo
-- pagamento era dado como "já aplicado": ninguém ficava sabendo que havia
-- dinheiro a devolver. E devolver qualquer um dos dois marcava o atendimento
-- (ou o pacote) como não pago, mesmo com o outro valendo.
-- Agora, para agendamento e pacote, como já era nos links e orçamentos:
--   - pagamentos_transacoes.aplicacao diz se o pagamento valeu ('ok') e quanto
--     a clínica deve devolver ('devolver');
--   - o segundo pagamento marca o agendamento com reembolso pendente e avisa
--     os admins (também nos links e orçamentos, que só guardavam a mensagem);
--   - devolver um dos dois deixa o outro valendo.
--
-- Teste: supabase/tests/pagamento_em_dobro.sql
-- ============================================================================

-- Pagamentos já confirmados: ficam como estão ('valeu'), menos os que já
-- estavam marcados para devolver.
UPDATE public.pagamentos_transacoes
   SET aplicacao = CASE WHEN mensagem LIKE '%Valor a devolver%'
                        THEN jsonb_build_object('ok', false, 'devolver', valor)
                        ELSE jsonb_build_object('ok', true, 'devolver', 0) END
 WHERE status = 'confirmado' AND aplicacao IS NULL
   AND (agendamento_id IS NOT NULL OR pacote_contratado_id IS NOT NULL);

-- Avisa os admins do valor a devolver de uma transação (se houver).
CREATE OR REPLACE FUNCTION public.fn_pagamento_avisar_devolucao(p_transacao UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx  public.pagamentos_transacoes;
    v_dev NUMERIC;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao;
    v_dev := COALESCE((v_tx.aplicacao ->> 'devolver')::numeric, 0);
    -- Um aviso por transação, mesmo com o webhook repetido.
    IF v_dev <= 0 OR EXISTS (
        SELECT 1 FROM public.notificacoes n
         WHERE n.clinica_id = v_tx.clinica_id AND n.tipo = 'reembolso_pendente'
           AND n.metadata ->> 'transacaoId' = v_tx.id::text) THEN
        RETURN;
    END IF;
    PERFORM public.notificar_admins(
        v_tx.clinica_id, 'Valor a devolver',
        COALESCE((SELECT p.nome_completo FROM public.perfis p WHERE p.id = v_tx.cliente_id) || ': ', '')
        || 'R$ ' || translate(to_char(v_dev, 'FM999,999,990.00'), ',.', '.,') || ' no '
        || CASE v_tx.metodo WHEN 'pix' THEN 'Pix' ELSE 'cartão' END || '. '
        || COALESCE(v_tx.mensagem, '') || ' Faça a devolução na sua conta do Asaas.',
        'reembolso_pendente',
        jsonb_build_object('transacaoId', v_tx.id, 'agendamentoId', v_tx.agendamento_id, 'valor', v_dev));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_avisar_devolucao(UUID) FROM PUBLIC, anon, authenticated;

-- Marca quanto devolver de um pagamento de agendamento ou pacote.
CREATE OR REPLACE FUNCTION public.fn_pagamento_marcar_devolucao(
    p_transacao UUID, p_ok BOOLEAN, p_valor NUMERIC, p_mensagem TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.pagamentos_transacoes
       SET aplicacao = jsonb_build_object('ok', p_ok, 'devolver', p_valor), mensagem = p_mensagem
     WHERE id = p_transacao;
    UPDATE public.agendamentos a SET reembolso_pendente = true
      FROM public.pagamentos_transacoes t
     WHERE t.id = p_transacao AND a.id = t.agendamento_id;
    PERFORM public.fn_pagamento_avisar_devolucao(p_transacao);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_marcar_devolucao(UUID, BOOLEAN, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;

-- Depois de uma devolução: ainda há algo para devolver neste agendamento?
CREATE OR REPLACE FUNCTION public.fn_pagamento_rever_reembolso(p_agendamento UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag   public.agendamentos;
    v_pago NUMERIC;
BEGIN
    IF p_agendamento IS NULL THEN RETURN; END IF;
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    -- O que sobrou já cabe no total: o pagamento que valeu não deve mais troco.
    SELECT COALESCE(SUM(valor), 0) INTO v_pago FROM public.pagamentos_transacoes
     WHERE agendamento_id = v_ag.id AND status = 'confirmado';
    IF v_pago <= COALESCE(v_ag.valor_total, 0) THEN
        UPDATE public.pagamentos_transacoes
           SET aplicacao = aplicacao || jsonb_build_object('devolver', 0), mensagem = NULL
         WHERE agendamento_id = v_ag.id AND status = 'confirmado'
           AND (aplicacao ->> 'ok')::boolean AND (aplicacao ->> 'devolver')::numeric > 0;
    END IF;

    -- Cancelado com pagamento que valeu continua pendente de devolução.
    UPDATE public.agendamentos
       SET reembolso_pendente = EXISTS (
               SELECT 1 FROM public.pagamentos_transacoes t
                WHERE t.agendamento_id = v_ag.id AND t.status = 'confirmado'
                  AND (t.aplicacao ->> 'devolver')::numeric > 0)
           OR (v_ag.reembolso_pendente AND v_ag.status = 'cancelado' AND COALESCE(v_ag.valor_pago_online, 0) > 0)
     WHERE id = v_ag.id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_rever_reembolso(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_pagamento_confirmar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx public.pagamentos_transacoes;
    v_ag public.agendamentos;
    v_pc public.pacotes_contratados;
    v_sobra NUMERIC;
    v_ok BOOLEAN;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;

    UPDATE public.pagamentos_transacoes SET status = 'confirmado'
     WHERE id = v_tx.id AND status <> 'confirmado';

    -- Orçamento (pagamento online do plano e dos produtos).
    IF v_tx.orcamento_id IS NOT NULL THEN
        v_ok := public.fn_orcamento_aplicar_pagamento(v_tx.id);
        PERFORM public.fn_pagamento_avisar_devolucao(v_tx.id);
        RETURN v_ok;
    END IF;

    -- Link de pagamento avulso.
    IF v_tx.cobranca_avulsa_id IS NOT NULL THEN
        v_ok := public.fn_cobranca_aplicar_pagamento(v_tx.id);
        PERFORM public.fn_pagamento_avisar_devolucao(v_tx.id);
        RETURN v_ok;
    END IF;

    -- Agendamento e pacote: esta transação já foi tratada (reenvio do webhook).
    IF v_tx.aplicacao IS NOT NULL THEN
        RETURN COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true);
    END IF;

    -- Contrato de pacote.
    IF v_tx.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados
         WHERE id = v_tx.pacote_contratado_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
        IF NOT FOUND THEN RETURN false; END IF;
        -- Cancelado ou já pago (na clínica ou por outra cobrança online): não
        -- marca de novo; a clínica devolve.
        IF v_pc.status <> 'ativo' OR v_pc.pago THEN
            PERFORM public.fn_pagamento_marcar_devolucao(
                v_tx.id, false, v_tx.valor,
                CASE WHEN v_pc.pago THEN 'Este pacote já estava pago. Valor a devolver.'
                     ELSE 'Pacote cancelado quando o pagamento foi confirmado. Valor a devolver.' END);
            RETURN false;
        END IF;
        PERFORM set_config('app.pagamento_gateway', 'on', true);
        UPDATE public.pacotes_contratados
           SET pago            = true,
               pago_online     = true,
               pago_em         = now(),
               forma_pagamento = v_tx.metodo,
               parcelas        = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END
         WHERE id = v_pc.id;
        PERFORM set_config('app.pagamento_gateway', 'off', true);
        UPDATE public.pagamentos_transacoes SET aplicacao = jsonb_build_object('ok', true, 'devolver', 0) WHERE id = v_tx.id;
        RETURN true;
    END IF;

    IF v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;

    -- Já pago por outra cobrança (Pix substituído que acabou pago, cartão e Pix,
    -- ou pago na clínica): o segundo pagamento não entra; a clínica devolve.
    IF COALESCE(v_ag.pago, false)
       OR (v_tx.tipo = 'sinal' AND COALESCE(v_ag.valor_pago, 0) >= v_tx.valor) THEN
        PERFORM public.fn_pagamento_marcar_devolucao(
            v_tx.id, false, v_tx.valor, 'Este agendamento já estava pago. Valor a devolver.');
        RETURN false;
    END IF;

    -- Agendamento encerrado: não volta a confirmar; a clínica devolve o valor.
    IF v_ag.status NOT IN ('pendente', 'confirmado') THEN
        PERFORM public.fn_pagamento_marcar_devolucao(
            v_tx.id, false, v_tx.valor,
            'Agendamento não estava ativo quando o pagamento foi confirmado. Valor a devolver.');
        RETURN false;
    END IF;

    -- Valor cheio pago depois do sinal: o que passou do total volta para a cliente.
    v_sobra := CASE WHEN COALESCE(v_ag.valor_pago, 0) > 0
                    THEN GREATEST(v_ag.valor_pago + v_tx.valor - GREATEST(COALESCE(v_ag.valor_total, 0), v_tx.valor), 0)
                    ELSE 0 END;

    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos
       SET forma_pagamento   = v_tx.metodo,
           parcelas          = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
           data_pagamento    = now(),
           valor_pago        = v_tx.valor,
           valor_pago_online = COALESCE(valor_pago_online, 0) + v_tx.valor,
           pagamento_tipo    = v_tx.tipo,
           pago              = CASE WHEN v_tx.tipo = 'total' THEN true ELSE pago END,
           status            = CASE WHEN v_tx.tipo = 'total' THEN 'confirmado' ELSE status END
     WHERE id = v_ag.id;
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    IF v_sobra > 0 THEN
        PERFORM public.fn_pagamento_marcar_devolucao(
            v_tx.id, true, v_sobra,
            'O sinal já estava pago e o valor cheio foi pago depois. Valor a devolver: R$ '
            || translate(to_char(v_sobra, 'FM999,999,990.00'), ',.', '.,') || '.');
    ELSE
        UPDATE public.pagamentos_transacoes SET aplicacao = jsonb_build_object('ok', true, 'devolver', 0) WHERE id = v_tx.id;
    END IF;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_confirmar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_confirmar(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_pagamento_estornar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx       public.pagamentos_transacoes;
    v_ag       public.agendamentos;
    v_pc       public.pacotes_contratados;
    v_liquido  NUMERIC;
    v_estorno  NUMERIC;
    v_pontos   INT;
    v_outra    UUID;
    v_online   NUMERIC;
    v_total    NUMERIC;
    v_ok       BOOLEAN;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;
    IF v_tx.status = 'estornado' THEN RETURN false; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'estornado' WHERE id = v_tx.id;
    -- Só desfaz se o dinheiro tinha entrado.
    IF v_tx.status <> 'confirmado' THEN RETURN true; END IF;

    -- Orçamento.
    IF v_tx.orcamento_id IS NOT NULL THEN
        PERFORM public.fn_orcamento_estornar_pagamento(v_tx.id);
        RETURN true;
    END IF;

    -- Link de pagamento avulso.
    IF v_tx.cobranca_avulsa_id IS NOT NULL THEN
        PERFORM public.fn_cobranca_estornar_pagamento(v_tx.id);
        RETURN true;
    END IF;

    -- Este pagamento valeu ou era um segundo pagamento, só para devolver?
    v_ok := COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true);
    UPDATE public.pagamentos_transacoes
       SET aplicacao = COALESCE(aplicacao, '{}'::jsonb) || jsonb_build_object('devolver', 0)
     WHERE id = v_tx.id;

    -- Devolveram o que valia e existe outro igual, pago em dobro: o outro
    -- passa a ser o pagamento. Nada muda no caixa nem no atendimento.
    IF v_ok THEN
        SELECT t.id INTO v_outra
          FROM public.pagamentos_transacoes t
         WHERE t.id <> v_tx.id
           AND t.status = 'confirmado'
           AND (t.aplicacao ->> 'ok')::boolean = false
           AND t.valor = v_tx.valor
           AND t.tipo = v_tx.tipo
           AND t.clinica_id = v_tx.clinica_id
           AND ((v_tx.agendamento_id IS NOT NULL AND t.agendamento_id = v_tx.agendamento_id
                 AND EXISTS (SELECT 1 FROM public.agendamentos a
                              WHERE a.id = v_tx.agendamento_id AND a.status <> 'cancelado'))
             OR (v_tx.pacote_contratado_id IS NOT NULL AND t.pacote_contratado_id = v_tx.pacote_contratado_id
                 AND EXISTS (SELECT 1 FROM public.pacotes_contratados p
                              WHERE p.id = v_tx.pacote_contratado_id AND p.status <> 'cancelado' AND p.pago_online)))
         ORDER BY t.criado_em
         LIMIT 1
           FOR UPDATE;
        IF v_outra IS NOT NULL THEN
            UPDATE public.pagamentos_transacoes
               SET aplicacao = jsonb_build_object('ok', true, 'devolver', 0), mensagem = NULL
             WHERE id = v_outra;
            PERFORM public.fn_pagamento_rever_reembolso(v_tx.agendamento_id);
            RETURN true;
        END IF;
    ELSE
        PERFORM public.fn_pagamento_rever_reembolso(v_tx.agendamento_id);
        RETURN true;
    END IF;

    -- Contrato de pacote.
    IF v_tx.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados
         WHERE id = v_tx.pacote_contratado_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
        -- Só desfaz o que este pagamento online fez.
        IF NOT FOUND OR NOT v_pc.pago_online THEN RETURN true; END IF;

        PERFORM set_config('app.pagamento_gateway', 'on', true);
        UPDATE public.pacotes_contratados
           SET pago = false, pago_online = false, pago_em = NULL,
               forma_pagamento = NULL, parcelas = 1
         WHERE id = v_pc.id;
        -- Sessões que ficaram pagas pelo pacote.
        UPDATE public.agendamentos
           SET pago = false, data_pagamento = NULL
         WHERE pacote_contratado_id = v_pc.id
           AND pago
           AND COALESCE(valor_pago_online, 0) = 0
           AND caixa_id IS NULL;
        PERFORM set_config('app.pagamento_gateway', 'off', true);

        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
          INTO v_liquido
          FROM public.contas
         WHERE clinica_id = v_pc.clinica_id
           AND categoria IN ('pacote', 'estorno')
           AND (metadata ->> 'pacote_contratado_id') = v_pc.id::text;
        v_estorno := LEAST(v_tx.valor, v_liquido);
        IF v_estorno > 0 THEN
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Estorno de pagamento online',
                'Estorno ou chargeback do pacote no gateway de pagamento.',
                v_estorno, 'pagar', 'estorno',
                v_tx.metodo, 'pago', CURRENT_DATE, now(), v_pc.cliente_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'transacao_id', v_tx.id,
                                   'origem', 'estorno_gateway')
            );
        END IF;

        SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
          FROM public.fidelidade_transacoes
         WHERE origem = 'pacote' AND ref_id = v_pc.id;
        IF v_pontos > 0 THEN
            INSERT INTO public.fidelidade_transacoes
                (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
            VALUES (v_pc.clinica_id, v_pc.cliente_id, -v_pontos, 'ajuste', 'pacote', v_pc.id,
                    'Estorno do pagamento do pacote');
        END IF;
        RETURN true;
    END IF;

    IF v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN true; END IF;

    -- O que sobra pago: o sinal continua valendo quando só o valor cheio volta.
    v_online := GREATEST(COALESCE(v_ag.valor_pago_online, 0) - v_tx.valor, 0);
    v_total  := GREATEST(COALESCE(v_ag.valor_pago, 0) - v_tx.valor,
                         LEAST(v_online, COALESCE(v_ag.valor_pago, 0)), 0);

    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos
       SET valor_pago         = v_total,
           valor_pago_online  = v_online,
           pago               = CASE WHEN v_tx.tipo = 'total' THEN false ELSE pago END,
           status             = CASE WHEN v_tx.tipo = 'total' AND status = 'confirmado'
                                     THEN 'pendente' ELSE status END,
           data_pagamento     = CASE WHEN v_total <= 0 THEN NULL ELSE data_pagamento END,
           forma_pagamento    = CASE WHEN v_total <= 0 THEN NULL ELSE forma_pagamento END,
           reembolso_pendente = false
     WHERE id = v_ag.id;
    PERFORM set_config('app.pagamento_gateway', 'off', true);

    PERFORM public.fn_pagamento_rever_reembolso(v_ag.id);

    -- Caixa: lança a saída do estorno até o que entrou por este agendamento.
    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
      INTO v_liquido
      FROM public.contas
     WHERE clinica_id = v_ag.clinica_id
       AND categoria IN ('procedimento', 'estorno')
       AND (metadata ->> 'agendamento_id') = v_ag.id::text;
    v_estorno := LEAST(v_tx.valor, v_liquido - v_total);
    IF v_estorno > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_ag.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback no gateway de pagamento.',
            v_estorno, 'pagar', 'estorno',
            v_tx.metodo, 'pago', CURRENT_DATE, now(), v_ag.cliente_id,
            jsonb_build_object('agendamento_id', v_ag.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    -- Fidelidade: tira os pontos que o atendimento deu.
    SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
      FROM public.fidelidade_transacoes
     WHERE agendamento_id = v_ag.id AND origem = 'agendamento';
    IF v_pontos > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, descricao)
        VALUES (v_ag.clinica_id, v_ag.cliente_id, -v_pontos, 'ajuste', 'agendamento', v_ag.id,
                'Estorno do pagamento do atendimento');
    END IF;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_estornar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_estornar(UUID) TO service_role;
