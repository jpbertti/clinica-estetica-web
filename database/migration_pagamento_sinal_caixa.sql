-- ============================================================================
-- Sinal (online) × caixa × faturamento por origem.
--
-- Problema: ao quitar na clínica um agendamento que já tinha SINAL pago online,
-- o caixa recebia o valor CHEIO (100%) e o "recebido online" ficava R$ 0 — o
-- sinal não era lançado como receita separada.
--
-- Correção — modelo proporcional (cada movimento vira uma entrada em `contas`):
--   1) Quando o SINAL é pago online (pago=false, pagamento_tipo='sinal'): lança
--      em `contas` o valor do sinal com `caixa_id = NULL` (receita ONLINE).
--   2) Quando o agendamento é QUITADO (pago=true): lança em `contas` apenas o
--      RESTANTE ainda não lançado (valor_total − já lançado), no caixa físico
--      vinculado. Sem sinal, lança o valor cheio (comportamento antigo).
--
-- Dedup robusto: o lançamento final usa `valor_total − SUM(já lançado)`, então
-- nunca duplica nem conta o sinal duas vezes.
--
-- Idempotente.
-- ============================================================================

-- ---------- 1) Lança o SINAL (online) em contas ----------
CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        -- Evita duplicar a fase 'sinal'.
        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
              AND (metadata->>'fase') = 'sinal'
        ) THEN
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
            'Sinal pago online — Cliente: ' || COALESCE(v_cliente, 'N/A'),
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_sinal_online ON public.agendamentos;
CREATE TRIGGER trg_sinal_online
AFTER UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_sinal_online();

-- ---------- 2) Quitação: lança apenas o RESTANTE em contas ----------
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
RETURNS TRIGGER AS $$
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

        -- Quanto já foi lançado para este agendamento (ex.: sinal online).
        SELECT COALESCE(SUM(valor), 0) INTO v_ja
        FROM public.contas
        WHERE categoria = 'procedimento'
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;  -- já totalmente lançado (ex.: pago 100% online).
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
            'Pagamento de agendamento — Cliente: ' || COALESCE(v_cliente, 'N/A')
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
