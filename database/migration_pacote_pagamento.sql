-- migration_pacote_pagamento.sql
-- Pagamento de PACOTE na contratação (cobrança única, à vista ou parcelada).
-- Modelo:
--   • A clínica "recebe o pagamento do pacote" uma única vez (valor total).
--   • Todas as sessões do contrato passam a contar como PAGAS (herdam do contrato).
--   • Entra UMA linha no caixa atual (categoria 'pacote') — sem cobrar por sessão.
--   • Comissão é distribuída POR SESSÃO concluída (valor ÷ nº sessões × %).
-- Idempotente. Depende de: pacotes_contratados, agendamentos, contas, caixas.

-- 1) Campos de pagamento no contrato -----------------------------------------
ALTER TABLE public.pacotes_contratados
  ADD COLUMN IF NOT EXISTS forma_pagamento TEXT,
  ADD COLUMN IF NOT EXISTS parcelas        INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pago            BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pago_em         TIMESTAMPTZ;

-- 2) Pagamento do pacote → lança no caixa e marca sessões como pagas ----------
CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
BEGIN
    -- Só age na transição "não pago" → "pago".
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;

    -- Evita duplicar a entrada financeira (re-execução / reprocesso).
    IF EXISTS (
        SELECT 1 FROM public.contas
        WHERE categoria = 'pacote'
          AND (metadata->>'pacote_contratado_id') = NEW.id::text
    ) THEN
        RETURN NEW;
    END IF;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    INSERT INTO public.contas (
        clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
        forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
        cliente_id, profissional_id, metadata
    ) VALUES (
        NEW.clinica_id, NEW.caixa_id,
        'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
        'Pagamento de pacote — Cliente: ' || COALESCE(v_cliente, 'N/A') ||
            CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
        NEW.valor_pago, 'receber', 'pacote',
        COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
        COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
        NEW.cliente_id, NEW.profissional_id,
        jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
    );

    -- Todas as sessões já agendadas herdam o "pago".
    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
        'R$ ' || NEW.valor_pago || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_titulo, 'Pacote') || ')',
        jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', NEW.valor_pago),
        NEW.profissional_id
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_pagamento_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_pagamento_pacote
AFTER UPDATE ON public.pacotes_contratados
FOR EACH ROW
WHEN (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
EXECUTE FUNCTION public.fn_processar_pagamento_pacote();

-- 3) Novas sessões herdam o "pago" do contrato já pago ------------------------
CREATE OR REPLACE FUNCTION public.fn_agendamento_herda_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_pago BOOLEAN;
BEGIN
    IF NEW.pacote_contratado_id IS NOT NULL AND (NEW.pago = false OR NEW.pago IS NULL) THEN
        SELECT pago INTO v_pago FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF v_pago THEN
            NEW.pago := true;
            NEW.data_pagamento := COALESCE(NEW.data_pagamento, now());
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_ag_herda_pag_pacote ON public.agendamentos;
CREATE TRIGGER trg_ag_herda_pag_pacote
BEFORE INSERT ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_agendamento_herda_pagamento_pacote();

-- 4) Sessão de pacote NÃO gera lançamento próprio (já pago no contrato) -------
--    Recria fn_processar_venda_agendamento com o "guard" de pacote.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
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
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento — Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_total, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || NEW.valor_total || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', NEW.valor_total),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5) Comissão por sessão concluída (pacote) -----------------------------------
--    Recria fn_atualizar_sessao_pacote: além de contar a sessão, credita a
--    comissão proporcional ao profissional que atendeu aquela sessão.
CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF (OLD.status != 'concluido' AND NEW.status = 'concluido' AND NEW.pacote_contratado_id IS NOT NULL) THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa).
        SELECT valor_pago, sessoes_totais, COALESCE(comissao_percentual, 0)
            INTO v_valor, v_total, v_pct
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;

        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND((v_valor / v_total) * v_pct / 100, 2)
            WHERE id = NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
