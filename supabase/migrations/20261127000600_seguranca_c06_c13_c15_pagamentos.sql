-- ============================================================================
-- Segurança C06, C13 e C15: resgate pelo caixa e pagamento online coerente
-- ----------------------------------------------------------------------------
-- C06: fidelidade_resgatar aceitava qualquer membro da clínica. Como roda
--      como dono, a regra do caixa da guarda não valia: um profissional sem
--      caixa gastava pontos do cliente e dava desconto no agendamento dele.
-- C13: o pagamento online (cartão na hora ou PIX pelo webhook) gravava
--      pago=true e status='confirmado' sem olhar o status atual, e voltava
--      a confirmar agendamento cancelado, ausente ou concluído.
-- C15: estorno ou chargeback no Asaas só marcava a transação. O agendamento
--      seguia pago, com a entrada no caixa e os pontos de fidelidade.
--
-- Correção:
-- 1. fidelidade_resgatar: em nome de outra pessoa, só com permissão de caixa.
-- 2. fn_pagamento_confirmar(transação): só confirma agendamento pendente ou
--    confirmado; nos outros casos não mexe no status e marca
--    reembolso_pendente. Idempotente.
-- 3. fn_pagamento_estornar(transação): marca a transação estornada, desfaz o
--    pagamento do agendamento, lança o estorno no caixa e tira os pontos do
--    atendimento. Idempotente.
-- 4. O caixa do agendamento (pagamento final e sinal) desconta estornos, para
--    um novo pagamento depois do estorno voltar a lançar.
-- As duas funções novas são só das Edge Functions (service_role).
-- Testes: supabase/tests/seguranca_c06_c13_c15_pagamentos.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Resgate (corpo de 20261127000400 com a nova regra de permissão)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
BEGIN
    -- O próprio cliente resgata; em nome dele, só quem tem caixa.
    IF NOT (auth.uid() = p_cliente
            OR public.has_permissao(p_clinica, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));
    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;
        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
           OR COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            WHEN 'produto_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Confirmação do pagamento online
-- ----------------------------------------------------------------------------
-- Devolve true quando o agendamento ficou com o pagamento; false quando o
-- agendamento não estava ativo (fica marcado para a clínica devolver).
CREATE OR REPLACE FUNCTION public.fn_pagamento_confirmar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx public.pagamentos_transacoes;
    v_ag public.agendamentos;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada.'; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'confirmado'
     WHERE id = v_tx.id AND status <> 'confirmado';
    IF v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;

    -- Já aplicado (reenvio do webhook ou chamada repetida).
    IF (v_tx.tipo = 'total' AND COALESCE(v_ag.pago, false))
       OR (v_tx.tipo = 'sinal' AND COALESCE(v_ag.valor_pago, 0) >= v_tx.valor) THEN
        RETURN true;
    END IF;

    -- Agendamento encerrado: não volta a confirmar; a clínica devolve o valor.
    IF v_ag.status NOT IN ('pendente', 'confirmado') THEN
        UPDATE public.agendamentos SET reembolso_pendente = true WHERE id = v_ag.id;
        UPDATE public.pagamentos_transacoes
           SET mensagem = 'Agendamento não estava ativo quando o pagamento foi confirmado. Valor a devolver.'
         WHERE id = v_tx.id;
        RETURN false;
    END IF;

    UPDATE public.agendamentos
       SET forma_pagamento = v_tx.metodo,
           parcelas        = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
           data_pagamento  = now(),
           valor_pago      = v_tx.valor,
           pagamento_tipo  = v_tx.tipo,
           pago            = CASE WHEN v_tx.tipo = 'total' THEN true ELSE pago END,
           status          = CASE WHEN v_tx.tipo = 'total' THEN 'confirmado' ELSE status END
     WHERE id = v_ag.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_confirmar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_confirmar(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Estorno ou chargeback
-- ----------------------------------------------------------------------------
-- Devolve true quando estornou agora; false se a transação já estava estornada.
CREATE OR REPLACE FUNCTION public.fn_pagamento_estornar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx       public.pagamentos_transacoes;
    v_ag       public.agendamentos;
    v_liquido  NUMERIC;
    v_estorno  NUMERIC;
    v_pontos   INT;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada.'; END IF;
    IF v_tx.status = 'estornado' THEN RETURN false; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'estornado' WHERE id = v_tx.id;
    -- Só desfaz o agendamento se o dinheiro tinha entrado.
    IF v_tx.status <> 'confirmado' OR v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN true; END IF;

    UPDATE public.agendamentos
       SET valor_pago         = GREATEST(COALESCE(valor_pago, 0) - v_tx.valor, 0),
           pago               = CASE WHEN v_tx.tipo = 'total' THEN false ELSE pago END,
           status             = CASE WHEN v_tx.tipo = 'total' AND status = 'confirmado'
                                     THEN 'pendente' ELSE status END,
           data_pagamento     = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE data_pagamento END,
           forma_pagamento    = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE forma_pagamento END,
           reembolso_pendente = false
     WHERE id = v_ag.id;

    -- Caixa: lança a saída do estorno até o que entrou por este agendamento.
    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
      INTO v_liquido
      FROM public.contas
     WHERE clinica_id = v_ag.clinica_id
       AND categoria IN ('procedimento', 'estorno')
       AND (metadata ->> 'agendamento_id') = v_ag.id::text;
    v_estorno := LEAST(v_tx.valor, v_liquido);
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

-- ----------------------------------------------------------------------------
-- 4. Caixa do agendamento desconta estornos
--    (corpos de 20261122030000_textos_sem_travessao.sql; muda só o que já
--    entrou: procedimento menos estorno)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente   TEXT;
    v_servico   TEXT;
    v_ja        NUMERIC;
    v_restante  NUMERIC;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0) INTO v_ja
        FROM public.contas
        WHERE categoria IN ('procedimento', 'estorno')
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento. Cliente: ' || COALESCE(v_cliente, 'N/A')
                || CASE WHEN v_ja > 0 THEN ' (restante após sinal)' ELSE '' END,
            v_restante, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || v_restante || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', v_restante),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
    v_ja      NUMERIC;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        -- Já há sinal no caixa (descontados os estornos): não lança de novo.
        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0) INTO v_ja
        FROM public.contas
        WHERE categoria IN ('procedimento', 'estorno')
          AND (metadata->>'agendamento_id') = NEW.id::text;
        IF v_ja > 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NULL,
            'Sinal: ' || COALESCE(v_servico, 'Serviço'),
            'Sinal pago online. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_pago, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'sinal')
        );
    END IF;
    RETURN NEW;
END;
$function$;
