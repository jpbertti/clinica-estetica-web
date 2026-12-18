-- ============================================================================
-- Etapa 6, item 11.2, PR C1: pagamento online do orçamento (banco).
--
-- A cliente aprovou o orçamento escolhendo pagar online (aguardando_pagamento).
-- Logada, ela paga o sinal (se o orçamento tiver) ou o total, por Pix ou
-- cartão (process-payment, com orcamentoId). Quando o Asaas confirma:
--   * o primeiro pagamento confirmado cria o contrato "Plano de tratamento"
--     (fn_orcamento_converter(id, 'online')) e o orçamento fica aprovado;
--   * o valor abate primeiro o plano de tratamento e só a sobra abate os
--     produtos, na ordem do orçamento (decisão de 17/12);
--   * plano pago por inteiro: o contrato fica pago e pago online, e o caixa
--     recebe a entrada pelo gatilho de sempre. Plano pago em parte (sinal):
--     o contrato guarda valor_pago_online, a entrada do sinal vai para o
--     financeiro na hora, e a clínica recebe só o restante no caixa;
--   * a parte dos produtos entra no financeiro na confirmação (decisão de
--     17/12). Na entrega, o produto já pago só baixa o estoque e conta a
--     comissão: sem forma de pagamento, sem caixa e sem nova entrada;
--   * o que passar do valor do orçamento, ou o pagamento de um orçamento
--     cancelado, fica marcado na transação como valor a devolver.
-- O estorno (ou chargeback) desfaz o que aquele pagamento aplicou e lança a
-- saída no financeiro. O orçamento continua aprovado.
--
-- Regras:
--   * só o servidor grava valor_pago_online (contrato, orçamento e itens) e
--     valor_pago_antes (venda);
--   * o preço do contrato com sinal online não fica abaixo do que já entrou;
--   * responder "online" só vale se a clínica recebe pagamento online.
--
-- Teste: supabase/tests/orcamento_pagamento_online.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS aplicacao    JSONB;
COMMENT ON COLUMN public.pagamentos_transacoes.aplicacao IS
    'Pagamento de orçamento: o que a confirmação aplicou (plano, produtos e valor a devolver). Usado no estorno.';
ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pgtx_um_alvo;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pgtx_um_alvo
    CHECK (num_nonnulls(agendamento_id, pacote_contratado_id, orcamento_id) <= 1);
CREATE INDEX IF NOT EXISTS idx_pgtx_orcamento ON public.pagamentos_transacoes(orcamento_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_orcamento_um_pix_pendente
    ON public.pagamentos_transacoes(orcamento_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND orcamento_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_orcamento_um_cartao_pendente
    ON public.pagamentos_transacoes(orcamento_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND orcamento_id IS NOT NULL;

ALTER TABLE public.pacotes_contratados
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.pacotes_contratados.valor_pago_online IS
    'Quanto do contrato entrou pelo pagamento online do orçamento (sinal ou total). Só o servidor grava.';

ALTER TABLE public.orcamentos
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.orcamentos.valor_pago_online IS
    'Quanto entrou pelo pagamento online deste orçamento (sem o valor a devolver). Só o servidor grava.';

ALTER TABLE public.orcamento_itens
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.orcamento_itens.valor_pago_online IS
    'Produto: quanto do item já foi pago online. Só o servidor grava.';

ALTER TABLE public.vendas_produtos
    ADD COLUMN IF NOT EXISTS valor_pago_antes NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.vendas_produtos.valor_pago_antes IS
    'Parte da venda que já entrou no financeiro antes (pagamento online do orçamento). Só o servidor grava.';
ALTER TABLE public.vendas_produtos
    DROP CONSTRAINT IF EXISTS chk_vendas_valor_pago_antes;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_valor_pago_antes CHECK (valor_pago_antes >= 0);
-- Venda sem caixa só quando já estava toda paga (produto pago online).
ALTER TABLE public.vendas_produtos ALTER COLUMN caixa_id DROP NOT NULL;
ALTER TABLE public.vendas_produtos
    DROP CONSTRAINT IF EXISTS chk_vendas_caixa_ou_pago_antes;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_caixa_ou_pago_antes
    CHECK (caixa_id IS NOT NULL OR valor_pago_antes >= valor_total);

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orcamento.sem_pagamento_online', 'Esta clínica não recebe pagamento online. Escolha pagar na clínica.'),
    ('venda.produto_outra_clinica', 'Produto não é desta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Travas ───────────────────────────────────────────────────────────────
-- Contrato: a de antes, mais o valor pago online do orçamento.
CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.pago_online := false;
        NEW.valor_pago_online := 0;
        RETURN NEW;
    END IF;

    IF NEW.pago_online IS DISTINCT FROM OLD.pago_online
       OR NEW.valor_pago_online IS DISTINCT FROM OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;
    IF NEW.pagamento_escolha IS DISTINCT FROM OLD.pagamento_escolha THEN
        RAISE EXCEPTION '%', public.msg('pagamento.escolha_fixa');
    END IF;
    IF OLD.pago_online AND (
           NEW.pago IS DISTINCT FROM OLD.pago
        OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
        OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
        OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
        OR NEW.pago_em IS DISTINCT FROM OLD.pago_em) THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    -- Sinal online: o restante pode ser recebido na clínica, mas o preço do
    -- contrato não fica abaixo do que já entrou.
    IF OLD.valor_pago_online > 0 AND COALESCE(NEW.valor_pago, 0) < OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_pacote() FROM PUBLIC, anon, authenticated;

-- Venda: pelo app, valor_pago_antes é sempre 0 e não muda.
CREATE OR REPLACE FUNCTION public.fn_trava_venda_pago_antes()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_requisicao_do_app() THEN
        NEW.valor_pago_antes := CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.valor_pago_antes END;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_trava_venda_pago_antes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ab_trava_venda_pago_antes ON public.vendas_produtos;
CREATE TRIGGER trg_ab_trava_venda_pago_antes
    BEFORE INSERT OR UPDATE ON public.vendas_produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_venda_pago_antes();

-- ── 4. Entrada no financeiro ────────────────────────────────────────────────
-- Pacote pago: lança no caixa só o que ainda não entrou (o sinal online já
-- entrou; um estorno anterior volta a contar). Antes, qualquer entrada do
-- pacote fazia pular o lançamento inteiro.
CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
    v_lancado NUMERIC;
    v_resto   NUMERIC;
BEGIN
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
      INTO v_lancado
      FROM public.contas
     WHERE clinica_id = NEW.clinica_id
       AND categoria IN ('pacote', 'estorno')
       AND (metadata->>'pacote_contratado_id') = NEW.id::text;
    v_resto := COALESCE(NEW.valor_pago, 0) - v_lancado;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    IF v_resto > 0 THEN
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
            'Pagamento de pacote. Cliente: ' || COALESCE(v_cliente, 'N/A') ||
                CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
            v_resto, 'receber', 'pacote',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
            NEW.cliente_id, NEW.profissional_id,
            jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
        );
    END IF;

    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    IF v_resto > 0 THEN
        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
            'R$ ' || v_resto || ' de ' || COALESCE(v_cliente, 'Cliente') ||
                ' (' || COALESCE(v_titulo, 'Pacote') || ')',
            jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', v_resto),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Venda de produto: lança no caixa só a parte que não foi paga antes.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_produto TEXT;
    v_estoque INT;
    v_minimo INT;
    v_pct DECIMAL;
    v_com DECIMAL;
    v_net DECIMAL;
    v_receber DECIMAL;
BEGIN
    SELECT nome, estoque_atual, estoque_minimo, comissao_percentual
        INTO v_produto, v_estoque, v_minimo, v_pct
    FROM public.produtos WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('venda.produto_outra_clinica');
    END IF;

    IF NEW.profissional_id IS NOT NULL THEN
        v_com := (NEW.valor_total * COALESCE(v_pct, 0)) / 100;
        v_net := NEW.valor_total - v_com;
    ELSE
        v_com := 0; v_net := NEW.valor_total;
    END IF;

    UPDATE public.vendas_produtos
        SET valor_comissao_bruta = v_com, valor_comissao_liquida = v_net
        WHERE id = NEW.id;

    UPDATE public.produtos
        SET estoque_atual = COALESCE(estoque_atual, 0) - NEW.quantidade
        WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;

    INSERT INTO public.historico_estoque (
        produto_id, clinica_id, tipo_movimentacao, quantidade, motivo, criado_por
    ) VALUES (
        NEW.produto_id, NEW.clinica_id, 'saida', NEW.quantidade,
        'Venda direta (Ref: ' || NEW.id || ')', NEW.profissional_id
    );

    v_receber := NEW.valor_total - COALESCE(NEW.valor_pago_antes, 0);
    IF v_receber > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
            categoria, forma_pagamento, cliente_id, profissional_id,
            data_vencimento, data_pagamento, caixa_id, metadata
        ) VALUES (
            NEW.clinica_id,
            'Venda: ' || COALESCE(v_produto, 'Produto'),
            'Venda de ' || NEW.quantidade || ' unid. (comissão ' || COALESCE(v_pct, 0) || '%)',
            v_receber, 'receber', 'pago', 'venda_produto',
            NEW.forma_pagamento, NEW.cliente_id, NEW.profissional_id,
            CURRENT_DATE, now(), NEW.caixa_id,
            jsonb_build_object('venda_id', NEW.id, 'tipo', 'venda_produto', 'produto_id', NEW.produto_id)
        );
    END IF;

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'venda', 'Venda',
        'Produto ' || COALESCE(v_produto, 'Indefinido') || ' vendido por R$ ' || NEW.valor_total,
        jsonb_build_object('venda_id', NEW.id, 'produto', v_produto)
    );

    IF (v_estoque - NEW.quantidade <= v_minimo) THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Estoque baixo!',
            'O produto ' || v_produto || ' atingiu estoque crítico (' ||
            (v_estoque - NEW.quantidade) || ' un).',
            'estoque_baixo'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ── 5. A clínica recebe online? ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_pagamento_online_disponivel(p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.pagamentos_config c
                    WHERE c.clinica_id = p_clinica AND c.ativo AND c.provedor = 'asaas'
                      AND (c.aceita_pix OR c.aceita_cartao));
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_online_disponivel(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_online_disponivel(UUID) TO service_role;

-- ── 6. Aplicar o pagamento confirmado ───────────────────────────────────────
-- Chamada por fn_pagamento_confirmar. Idempotente: a transação guarda o que
-- foi aplicado. Devolve false quando o valor todo fica para devolver.
CREATE OR REPLACE FUNCTION public.fn_orcamento_aplicar_pagamento(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx        public.pagamentos_transacoes;
    v_orc       public.orcamentos;
    v_pc        public.pacotes_contratados;
    v_contrato  UUID;
    v_resto     NUMERIC;
    v_falta     NUMERIC := 0;
    v_plano     NUMERIC := 0;
    v_parte     NUMERIC;
    v_soma_prod NUMERIC := 0;
    v_produtos  JSONB := '[]'::jsonb;
    v_cliente   TEXT;
    r           RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.orcamento_id IS NULL THEN
        RETURN false;
    END IF;
    IF v_tx.aplicacao IS NOT NULL THEN
        RETURN COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true);
    END IF;

    SELECT * INTO v_orc FROM public.orcamentos
     WHERE id = v_tx.orcamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    -- Só o orçamento que a cliente aprovou para pagar online. Cancelado ou
    -- recusado: nada muda e o valor fica para devolver.
    IF NOT FOUND OR v_orc.pagamento_escolha IS DISTINCT FROM 'online'
       OR v_orc.status NOT IN ('aguardando_pagamento', 'vencido', 'aprovado') THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem  = 'Orçamento cancelado quando o pagamento foi confirmado. Valor a devolver.',
               aplicacao = jsonb_build_object('ok', false, 'plano', 0, 'produtos', '[]'::jsonb, 'devolver', v_tx.valor)
         WHERE id = v_tx.id;
        RETURN false;
    END IF;

    -- O contrato nasce no primeiro pagamento confirmado (o dinheiro entrou,
    -- mesmo que a validade tenha passado enquanto o Pix era pago).
    IF v_orc.status = 'aprovado' THEN
        v_contrato := v_orc.pacote_contratado_id;
    ELSE
        v_contrato := public.fn_orcamento_converter(v_orc.id, 'online');
    END IF;

    v_resto := v_tx.valor;

    -- 1º o plano de tratamento.
    IF v_contrato IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados WHERE id = v_contrato FOR UPDATE;
        IF FOUND AND v_pc.status = 'ativo' AND NOT COALESCE(v_pc.pago, false) THEN
            v_falta := GREATEST(COALESCE(v_pc.valor_pago, 0) - v_pc.valor_pago_online, 0);
            v_plano := LEAST(v_resto, v_falta);
        END IF;
    END IF;
    IF v_plano > 0 THEN
        PERFORM set_config('app.pagamento_gateway', 'on', true);
        IF v_plano >= v_falta THEN
            -- Pago por inteiro: o gatilho do pacote lança o que falta no caixa.
            UPDATE public.pacotes_contratados
               SET pago              = true,
                   pago_online       = true,
                   pago_em           = now(),
                   forma_pagamento   = v_tx.metodo,
                   parcelas          = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
                   valor_pago_online = valor_pago_online + v_plano
             WHERE id = v_pc.id;
        ELSE
            UPDATE public.pacotes_contratados
               SET valor_pago_online = valor_pago_online + v_plano
             WHERE id = v_pc.id;
            SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_pc.cliente_id;
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, profissional_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Pacote: Plano de tratamento (sinal online)',
                'Sinal pago online do orçamento. Cliente: ' || COALESCE(v_cliente, 'N/A'),
                v_plano, 'receber', 'pacote',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
                v_pc.cliente_id, v_pc.profissional_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'orcamento_id', v_orc.id,
                                   'transacao_id', v_tx.id, 'origem', 'sinal_online')
            );
        END IF;
        PERFORM set_config('app.pagamento_gateway', 'off', true);
        v_resto := v_resto - v_plano;
    END IF;

    -- 2º os produtos ainda não entregues, na ordem do orçamento.
    FOR r IN
        SELECT i.id, i.valor_final, i.valor_pago_online
          FROM public.orcamento_itens i
         WHERE i.orcamento_id = v_orc.id AND i.tipo = 'produto'
           AND i.entregue_em IS NULL AND i.valor_final > i.valor_pago_online
         ORDER BY i.ordem
           FOR UPDATE
    LOOP
        EXIT WHEN v_resto <= 0;
        v_parte := LEAST(v_resto, r.valor_final - r.valor_pago_online);
        UPDATE public.orcamento_itens SET valor_pago_online = valor_pago_online + v_parte WHERE id = r.id;
        v_produtos := v_produtos || jsonb_build_array(jsonb_build_object('item', r.id, 'valor', v_parte));
        v_soma_prod := v_soma_prod + v_parte;
        v_resto := v_resto - v_parte;
    END LOOP;
    IF v_soma_prod > 0 THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            v_orc.clinica_id, 'Venda: produtos do orçamento (pago online)',
            'Produtos pagos online, a entregar. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            v_soma_prod, 'receber', 'venda_produto',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
            v_orc.cliente_id, v_orc.profissional_id,
            jsonb_build_object('orcamento_id', v_orc.id, 'transacao_id', v_tx.id, 'origem', 'orcamento_online')
        );
    END IF;

    UPDATE public.orcamentos
       SET valor_pago_online = valor_pago_online + (v_tx.valor - v_resto),
           atualizado_em     = now()
     WHERE id = v_orc.id;

    UPDATE public.pagamentos_transacoes
       SET aplicacao = jsonb_build_object('ok', true, 'plano', v_plano, 'produtos', v_produtos, 'devolver', v_resto),
           mensagem  = CASE WHEN v_resto > 0
                            THEN 'Parte do pagamento passou do valor do orçamento. Valor a devolver: R$ '
                                 || translate(to_char(v_resto, 'FM999,999,990.00'), ',.', '.,') || '.'
                            ELSE mensagem END
     WHERE id = v_tx.id;

    IF v_orc.profissional_id IS NOT NULL AND v_resto < v_tx.valor THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_orc.profissional_id, v_orc.clinica_id, 'Pagamento do orçamento confirmado',
                COALESCE(v_cliente, 'A cliente') || ' pagou online R$ '
                    || translate(to_char(v_tx.valor - v_resto, 'FM999,999,990.00'), ',.', '.,')
                    || ' do orçamento.',
                'orcamento',
                jsonb_build_object('orcamentoId', v_orc.id, 'status', 'aprovado'));
    END IF;
    RETURN v_resto < v_tx.valor;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_aplicar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_aplicar_pagamento(UUID) TO service_role;

-- ── 7. Desfazer no estorno ──────────────────────────────────────────────────
-- Chamada por fn_pagamento_estornar, só para transação que estava confirmada.
-- Desfaz o que a aplicação gravou. O plano volta a não pago (a clínica recebe
-- de novo o que faltar); o produto já entregue fica como estava, e a
-- transação avisa o valor a cobrar na clínica.
CREATE OR REPLACE FUNCTION public.fn_orcamento_estornar_pagamento(p_transacao UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx        public.pagamentos_transacoes;
    v_orc       public.orcamentos;
    v_pc        public.pacotes_contratados;
    v_plano     NUMERIC;
    v_prod      NUMERIC := 0;
    v_entregue  NUMERIC := 0;
    v_pontos    INT;
    p           RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.aplicacao IS NULL OR NOT COALESCE((v_tx.aplicacao ->> 'ok')::boolean, false) THEN
        RETURN;
    END IF;
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = v_tx.orcamento_id FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    v_plano := COALESCE((v_tx.aplicacao ->> 'plano')::numeric, 0);
    IF v_plano > 0 AND v_orc.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados WHERE id = v_orc.pacote_contratado_id FOR UPDATE;
        IF FOUND THEN
            PERFORM set_config('app.pagamento_gateway', 'on', true);
            UPDATE public.pacotes_contratados
               SET valor_pago_online = GREATEST(valor_pago_online - v_plano, 0),
                   pago = false, pago_online = false, pago_em = NULL,
                   forma_pagamento = NULL, parcelas = 1
             WHERE id = v_pc.id;
            IF COALESCE(v_pc.pago, false) THEN
                UPDATE public.agendamentos
                   SET pago = false, data_pagamento = NULL
                 WHERE pacote_contratado_id = v_pc.id
                   AND pago
                   AND COALESCE(valor_pago_online, 0) = 0
                   AND caixa_id IS NULL;
            END IF;
            PERFORM set_config('app.pagamento_gateway', 'off', true);

            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Estorno de pagamento online',
                'Estorno ou chargeback do pagamento do orçamento (plano de tratamento).',
                v_plano, 'pagar', 'estorno',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_pc.cliente_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'orcamento_id', v_orc.id,
                                   'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
            );

            IF COALESCE(v_pc.pago, false) THEN
                SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
                  FROM public.fidelidade_transacoes
                 WHERE origem = 'pacote' AND ref_id = v_pc.id;
                IF v_pontos > 0 THEN
                    INSERT INTO public.fidelidade_transacoes
                        (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
                    VALUES (v_pc.clinica_id, v_pc.cliente_id, -v_pontos, 'ajuste', 'pacote', v_pc.id,
                            'Estorno do pagamento do plano de tratamento');
                END IF;
            END IF;
        END IF;
    END IF;

    FOR p IN
        SELECT (x ->> 'item')::uuid AS item, (x ->> 'valor')::numeric AS valor
          FROM jsonb_array_elements(COALESCE(v_tx.aplicacao -> 'produtos', '[]'::jsonb)) x
    LOOP
        v_prod := v_prod + p.valor;
        IF EXISTS (SELECT 1 FROM public.orcamento_itens WHERE id = p.item AND entregue_em IS NOT NULL) THEN
            v_entregue := v_entregue + p.valor;
        ELSE
            UPDATE public.orcamento_itens
               SET valor_pago_online = GREATEST(valor_pago_online - p.valor, 0)
             WHERE id = p.item;
        END IF;
    END LOOP;
    IF v_prod > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_orc.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback do pagamento do orçamento (produtos).',
            v_prod, 'pagar', 'estorno',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_orc.cliente_id,
            jsonb_build_object('orcamento_id', v_orc.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    UPDATE public.orcamentos
       SET valor_pago_online = GREATEST(valor_pago_online - (v_plano + v_prod), 0),
           atualizado_em     = now()
     WHERE id = v_orc.id;

    IF v_entregue > 0 THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem = 'Estornado com produto já entregue. Cobrar R$ '
                          || translate(to_char(v_entregue, 'FM999,999,990.00'), ',.', '.,') || ' na clínica.'
         WHERE id = v_tx.id;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_estornar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_estornar_pagamento(UUID) TO service_role;

-- ── 8. Confirmar e estornar (as de antes, mais o orçamento) ─────────────────
CREATE OR REPLACE FUNCTION public.fn_pagamento_confirmar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx public.pagamentos_transacoes;
    v_ag public.agendamentos;
    v_pc public.pacotes_contratados;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;

    UPDATE public.pagamentos_transacoes SET status = 'confirmado'
     WHERE id = v_tx.id AND status <> 'confirmado';

    -- Orçamento (pagamento online do plano e dos produtos).
    IF v_tx.orcamento_id IS NOT NULL THEN
        RETURN public.fn_orcamento_aplicar_pagamento(v_tx.id);
    END IF;

    -- Contrato de pacote.
    IF v_tx.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados
         WHERE id = v_tx.pacote_contratado_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
        IF NOT FOUND THEN RETURN false; END IF;
        IF v_pc.pago_online THEN RETURN true; END IF;
        -- Cancelado ou já pago na clínica: não marca de novo; a clínica devolve.
        IF v_pc.status <> 'ativo' OR v_pc.pago THEN
            UPDATE public.pagamentos_transacoes
               SET mensagem = 'Pacote cancelado ou já pago quando o pagamento foi confirmado. Valor a devolver.'
             WHERE id = v_tx.id;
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
        RETURN true;
    END IF;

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

    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos
       SET valor_pago         = GREATEST(COALESCE(valor_pago, 0) - v_tx.valor, 0),
           valor_pago_online  = GREATEST(COALESCE(valor_pago_online, 0) - v_tx.valor, 0),
           pago               = CASE WHEN v_tx.tipo = 'total' THEN false ELSE pago END,
           status             = CASE WHEN v_tx.tipo = 'total' AND status = 'confirmado'
                                     THEN 'pendente' ELSE status END,
           data_pagamento     = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE data_pagamento END,
           forma_pagamento    = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE forma_pagamento END,
           reembolso_pendente = false
     WHERE id = v_ag.id;
    PERFORM set_config('app.pagamento_gateway', 'off', true);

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

-- ── 9. Entregar o produto (a do PR B, mais o produto pago online) ──────────
-- Já pago online por inteiro: só baixa o estoque e conta a comissão; a forma
-- de pagamento e o caixa não são pedidos (p_forma é ignorado). Pago em parte:
-- cobra o restante no caixa aberto, na forma escolhida.
CREATE OR REPLACE FUNCTION public.entregar_produto_orcamento(
    p_item     UUID,
    p_forma    TEXT,
    p_parcelas INT DEFAULT 1
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item      public.orcamento_itens;
    v_orc       public.orcamentos;
    v_caixa     UUID;
    v_estoque   INT;
    v_prof      UUID;
    v_venda     UUID;
    v_pago_antes NUMERIC;
    v_forma     TEXT := p_forma;
    v_parcelas  INT;
BEGIN
    SELECT * INTO v_item FROM public.orcamento_itens WHERE id = p_item FOR UPDATE;
    IF FOUND THEN
        SELECT * INTO v_orc FROM public.orcamentos WHERE id = v_item.orcamento_id;
    END IF;
    IF v_orc.id IS NULL OR auth.uid() IS NULL OR NOT public.is_clinic_member(v_orc.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_orc.clinica_id, 'vender_produtos') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_item.tipo <> 'produto' OR v_orc.status <> 'aprovado' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF v_item.entregue_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.ja_entregue') USING ERRCODE = 'check_violation';
    END IF;

    v_pago_antes := LEAST(v_item.valor_pago_online, v_item.valor_final);
    IF v_pago_antes >= v_item.valor_final THEN
        -- Pago online: a forma é a do último pagamento confirmado do orçamento.
        SELECT t.metodo INTO v_forma FROM public.pagamentos_transacoes t
         WHERE t.orcamento_id = v_orc.id AND t.status = 'confirmado'
         ORDER BY t.criado_em DESC LIMIT 1;
        v_forma := COALESCE(v_forma, 'pix');
        v_parcelas := 1;
    ELSE
        IF p_forma IS NULL OR p_forma NOT IN ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia') THEN
            RAISE EXCEPTION '%', public.msg('orcamento.forma_invalida') USING ERRCODE = 'check_violation';
        END IF;
        SELECT c.id INTO v_caixa FROM public.caixas c
         WHERE c.clinica_id = v_orc.clinica_id AND c.status = 'aberto'
         ORDER BY c.aberto_em DESC LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('orcamento.caixa_fechado') USING ERRCODE = 'check_violation';
        END IF;
        v_parcelas := CASE WHEN p_forma = 'cartao_credito' THEN LEAST(GREATEST(COALESCE(p_parcelas, 1), 1), 12) ELSE 1 END;
    END IF;

    SELECT COALESCE(p.estoque_atual, 0) INTO v_estoque FROM public.produtos p
     WHERE p.id = v_item.produto_id AND p.clinica_id = v_orc.clinica_id
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('orcamento.produto_removido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_estoque < v_item.quantidade THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_estoque', v_item.nome) USING ERRCODE = 'check_violation';
    END IF;

    -- A comissão vai para a responsável, se ainda atende na clínica.
    v_prof := CASE WHEN v_orc.profissional_id IS NOT NULL
                        AND public.fn_profissional_atende(v_orc.profissional_id, v_orc.clinica_id)
                   THEN v_orc.profissional_id END;

    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, usuario_id,
                                        quantidade, valor_unitario, valor_total, forma_pagamento, parcelas,
                                        valor_pago_antes)
    VALUES (v_orc.clinica_id, v_item.produto_id, v_caixa, v_orc.cliente_id, v_prof, auth.uid(),
            v_item.quantidade, round(v_item.valor_final / v_item.quantidade, 2), v_item.valor_final, v_forma,
            v_parcelas, v_pago_antes)
    RETURNING id INTO v_venda;

    UPDATE public.orcamento_itens
       SET entregue_em = now(), entregue_por = auth.uid(), venda_id = v_venda
     WHERE id = v_item.id;
    RETURN v_venda;
END;
$$;
REVOKE ALL ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) TO authenticated, service_role;

-- ── 10. A cliente pelo link: pago online e se a clínica recebe online ──────
CREATE OR REPLACE FUNCTION public.orcamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'id', o.id,
        'status', CASE WHEN o.status IN ('enviado', 'aguardando_pagamento') AND o.validade < public.fn_hoje_sp()
                       THEN 'vencido' ELSE o.status END,
        'clinica', jsonb_build_object('nome', cl.nome_comercial, 'slug', cl.slug, 'logo', cl.logo_url),
        'cliente_primeiro_nome', split_part(btrim(COALESCE(cli.nome_completo, '')), ' ', 1),
        'profissional', pr.nome_completo,
        'validade', o.validade,
        'enviado_em', o.enviado_em,
        'respondido_em', o.respondido_em,
        'subtotal', o.subtotal,
        'desconto_tipo', o.desconto_tipo,
        'desconto_valor', o.desconto_valor,
        'total', o.total,
        'sinal_percentual', o.sinal_percentual,
        'valor_sinal', CASE WHEN o.sinal_percentual IS NOT NULL
                            THEN round(o.total * o.sinal_percentual / 100, 2) END,
        'observacoes', o.observacoes,
        'pagamento_escolha', o.pagamento_escolha,
        'pagamento_online', public.fn_pagamento_online_disponivel(o.clinica_id),
        'valor_pago_online', o.valor_pago_online,
        'sou_a_cliente', COALESCE(auth.uid() = o.cliente_id, false),
        'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                     'tipo', i.tipo, 'nome', i.nome, 'quantidade', i.quantidade,
                     'valor_unitario', i.valor_unitario, 'valor_bruto', i.valor_bruto,
                     'servicos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nome', s ->> 'nome',
                                                                              'sessoes', (s ->> 'sessoes')::int)), '[]'::jsonb)
                                    FROM jsonb_array_elements(i.servicos) s))
                     ORDER BY i.ordem)
                   FROM public.orcamento_itens i WHERE i.orcamento_id = o.id), '[]'::jsonb)
    )
      FROM public.orcamentos o
      JOIN public.clinicas cl ON cl.id = o.clinica_id
      LEFT JOIN public.perfis cli ON cli.id = o.cliente_id
      LEFT JOIN public.perfis pr ON pr.id = o.profissional_id
     WHERE o.token = p_token AND o.status <> 'rascunho';
$$;
REVOKE ALL ON FUNCTION public.orcamento_por_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.orcamento_por_token(UUID) TO anon, authenticated, service_role;

-- Aprovar ou recusar (a do PR A; "online" só se a clínica recebe online).
CREATE OR REPLACE FUNCTION public.responder_orcamento(
    p_token     UUID,
    p_aprovar   BOOLEAN,
    p_nome      TEXT DEFAULT NULL,
    p_pagamento TEXT DEFAULT NULL,
    p_motivo    TEXT DEFAULT NULL
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc     public.orcamentos;
    v_nome    TEXT := regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g');
    v_escolha TEXT;
    v_ip      TEXT;
    v_status  TEXT;
    v_cliente TEXT;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE token = p_token FOR UPDATE;
    IF NOT FOUND OR v_orc.status = 'rascunho' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.link_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF v_orc.respondido_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.ja_respondido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_orc.status = 'vencido' OR (v_orc.status = 'enviado' AND v_orc.validade < public.fn_hoje_sp()) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.vencido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_orc.status <> 'enviado' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF p_aprovar IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.indisponivel') USING ERRCODE = 'check_violation';
    END IF;

    v_ip := left(split_part(COALESCE(public.fn_requisicao_cabecalho('cf-connecting-ip'),
                                     public.fn_requisicao_cabecalho('x-forwarded-for'),
                                     public.fn_requisicao_cabecalho('x-real-ip'), ''), ',', 1), 64);

    IF NOT p_aprovar THEN
        IF char_length(COALESCE(p_motivo, '')) > 500 THEN
            RAISE EXCEPTION '%', public.msg('orcamento.motivo_longo') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.orcamentos
           SET status = 'recusado', respondido_em = now(),
               recusa_motivo = public.fn_texto_ou_nulo(p_motivo),
               aceite_ip = NULLIF(btrim(v_ip), ''),
               aceite_navegador = left(public.fn_requisicao_cabecalho('user-agent'), 300),
               atualizado_em = now()
         WHERE id = v_orc.id;
        v_status := 'recusado';
    ELSE
        IF char_length(v_nome) < 3 OR char_length(v_nome) > 120 OR position(' ' IN v_nome) = 0 THEN
            RAISE EXCEPTION '%', public.msg('orcamento.nome_aceite') USING ERRCODE = 'check_violation';
        END IF;
        IF (p_pagamento IS NOT NULL AND p_pagamento NOT IN ('online', 'clinica'))
           OR (p_pagamento IS NULL AND v_orc.sinal_percentual IS NOT NULL) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.escolha_pagamento') USING ERRCODE = 'check_violation';
        END IF;
        v_escolha := COALESCE(p_pagamento, 'clinica');
        IF v_escolha = 'online' AND NOT public.fn_pagamento_online_disponivel(v_orc.clinica_id) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.sem_pagamento_online') USING ERRCODE = 'check_violation';
        END IF;

        UPDATE public.orcamentos
           SET respondido_em = now(),
               aceite_nome = v_nome,
               aceite_ip = NULLIF(btrim(v_ip), ''),
               aceite_navegador = left(public.fn_requisicao_cabecalho('user-agent'), 300),
               aceite_hash = v_orc.conteudo_hash,
               pagamento_escolha = v_escolha,
               atualizado_em = now()
         WHERE id = v_orc.id;

        IF v_escolha = 'online' THEN
            UPDATE public.orcamentos SET status = 'aguardando_pagamento' WHERE id = v_orc.id;
            v_status := 'aguardando_pagamento';
        ELSE
            PERFORM public.fn_orcamento_converter(v_orc.id, 'clinica');
            v_status := 'aprovado';
        END IF;
    END IF;

    -- Aviso para a responsável.
    IF v_orc.profissional_id IS NOT NULL THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_orc.profissional_id, v_orc.clinica_id,
                CASE WHEN v_status = 'recusado' THEN 'Orçamento recusado' ELSE 'Orçamento aprovado' END,
                COALESCE(v_cliente, 'A cliente')
                    || CASE v_status
                           WHEN 'recusado' THEN ' recusou o orçamento de '
                           WHEN 'aguardando_pagamento' THEN ' aprovou o orçamento de '
                           ELSE ' aprovou o orçamento de ' END
                    || 'R$ ' || translate(to_char(v_orc.total, 'FM999,999,990.00'), ',.', '.,')
                    || CASE WHEN v_status = 'aguardando_pagamento' THEN ' e vai pagar online.' ELSE '.' END,
                'orcamento',
                jsonb_build_object('orcamentoId', v_orc.id, 'status', v_status));
    END IF;
    RETURN v_status;
END;
$$;
REVOKE ALL ON FUNCTION public.responder_orcamento(UUID, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.responder_orcamento(UUID, BOOLEAN, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
