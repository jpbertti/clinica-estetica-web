-- ============================================================================
-- Teste de uso real de dezembro, bloco do dinheiro: T-09 a T-15
-- ----------------------------------------------------------------------------
-- T-09  "Não pago" e "Alterar pagamento" mudavam só o agendamento; o lançamento
--       do caixa ficava como estava. Agora o banco corrige o lançamento junto:
--       caixa aberto, apaga ou corrige; caixa já fechado, lança um estorno no
--       caixa de hoje. Os pontos de fidelidade acompanham.
-- T-10  Quem não tem a permissão Caixa recebia "sucesso" e o pagamento sumia.
--       Agora o banco recusa com mensagem.
-- T-11  Duas pessoas recebiam o mesmo atendimento. receber_atendimento e
--       receber_pacote travam a linha: a segunda lê "já foi pago".
-- T-12  O dinheiro de uma clínica podia entrar no caixa de outra.
-- T-13  A comissão de produtos da profissional nunca era usada.
-- T-14  Fim de promoção gravado à meia-noite UTC acabava um dia antes em São Paulo.
-- T-15  A clínica não sabia que a cliente cancelou um pacote pago.
-- T-36  Cupom, pontos e pagamento agora entram juntos ou nenhum entra.
--
-- Teste: supabase/tests/dinheiro_uso_real.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('pagamento.sem_permissao', 'Você não tem a permissão Caixa nesta clínica. Peça a quem cuida do caixa para lançar o pagamento.'),
    ('pagamento.ja_pago', 'Este atendimento já foi pago. Atualize a tela para ver o pagamento.'),
    ('pagamento.pacote_ja_pago', 'Este pacote já foi pago. Atualize a tela para ver o pagamento.'),
    ('pagamento.pacote_cancelado', 'Este pacote foi cancelado e não pode ser recebido.'),
    ('pagamento.atendimento_nao_encontrado', 'Atendimento não encontrado.'),
    ('pagamento.caixa_fechado', 'O caixa desta clínica está fechado. Abra o caixa para receber o pagamento.'),
    ('pagamento.lancado_em_caixa_fechado', 'O caixa deste pagamento já foi fechado. Para corrigir, marque como não pago e lance de novo.'),
    ('pagamento.estorno_sem_caixa', 'O caixa deste pagamento já foi fechado. Abra o caixa de hoje para registrar a devolução.'),
    ('pagamento.sessao_de_pacote', 'Esta sessão faz parte de um pacote pago. O pagamento é do pacote, não da sessão.'),
    ('pacote.sem_reembolso', 'Este pacote não tem devolução pendente.'),
    ('pacote.reembolso_online', 'O que falta devolver deste pacote foi pago online. Devolva pelo Asaas e o aviso sai sozinho.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ---------- T-10 e T-12: o que cada pessoa pode mudar no pagamento ----------
CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION '%', public.msg('agendamento.outra_clinica');
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff THEN
        -- Serviço e profissional precisam ser desta clínica.
        IF TG_OP = 'INSERT' OR NEW.servico_id IS DISTINCT FROM OLD.servico_id THEN
            SELECT clinica_id INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
            IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
                RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
            END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id THEN
            IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
                RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
            END IF;
        END IF;

        -- O cliente do atendimento não muda depois de criado.
        IF TG_OP = 'UPDATE' THEN
            NEW.cliente_id := OLD.cliente_id;
        END IF;

        -- Pacote só do mesmo cliente e da mesma clínica, e ativo.
        IF NEW.pacote_contratado_id IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id) THEN
            SELECT cliente_id, clinica_id, status INTO v_ctr
              FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
            IF NOT FOUND OR v_ctr.cliente_id IS DISTINCT FROM NEW.cliente_id
               OR v_ctr.clinica_id IS DISTINCT FROM NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
                RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
            END IF;
        END IF;

        IF v_caixa THEN
            -- T-12: o dinheiro entra sempre no caixa da clínica do atendimento.
            IF NEW.caixa_id IS NOT NULL
               AND (TG_OP = 'INSERT' OR NEW.caixa_id IS DISTINCT FROM OLD.caixa_id)
               AND NOT EXISTS (SELECT 1 FROM public.caixas c
                                WHERE c.id = NEW.caixa_id AND c.clinica_id = NEW.clinica_id) THEN
                RAISE EXCEPTION '%', public.msg('pagamento.caixa_fechado') USING ERRCODE = 'check_violation';
            END IF;
            RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            -- T-10: recusa com mensagem, em vez de desfazer o pagamento calado.
            IF COALESCE(NEW.pago, false) IS DISTINCT FROM COALESCE(OLD.pago, false) THEN
                RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'check_violation';
            END IF;
            NEW := public.fn_agendamento_mantem_pagamento(NEW, OLD);
        ELSE
            -- Sem caixa: o atendimento nasce aberto, com o preço do serviço.
            IF NEW.status IS NULL OR NEW.status NOT IN ('pendente', 'confirmado') THEN
                NEW.status := 'pendente';
            END IF;
            NEW.valor_total := CASE WHEN NEW.pacote_contratado_id IS NOT NULL THEN 0
                                    ELSE public.fn_preco_vigente_servico(NEW.servico_id) END;
            NEW := public.fn_agendamento_sem_pagamento(NEW);
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('agendamento.sem_permissao');
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW := public.fn_agendamento_sem_pagamento(NEW);
    RETURN NEW;
END;
$$;

-- ---------- T-09: o caixa acompanha o atendimento ----------
CREATE OR REPLACE FUNCTION public.fn_corrigir_pagamento_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_conta  public.contas;
    v_achou  BOOLEAN;
    v_pago   BOOLEAN := COALESCE(NEW.pago, false);
    v_outros NUMERIC;
    v_novo   NUMERIC;
    v_caixa  UUID;
BEGIN
    -- O estorno do pagamento online tem o próprio lançamento.
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NULL;
    END IF;
    IF NEW.pacote_contratado_id IS NOT NULL THEN
        IF NOT v_pago AND EXISTS (SELECT 1 FROM public.pacotes_contratados p
                                   WHERE p.id = NEW.pacote_contratado_id AND p.pago) THEN
            RAISE EXCEPTION '%', public.msg('pagamento.sessao_de_pacote') USING ERRCODE = 'check_violation';
        END IF;
        RETURN NULL;
    END IF;

    -- O que já foi estornado não é o pagamento atual: sem isso, desfazer pela
    -- segunda vez devolveria o mesmo dinheiro de novo.
    SELECT * INTO v_conta FROM public.contas c
     WHERE c.clinica_id = NEW.clinica_id
       AND c.categoria = 'procedimento'
       AND (c.metadata ->> 'agendamento_id') = NEW.id::text
       AND (c.metadata ->> 'fase') IS DISTINCT FROM 'sinal'
       AND NOT EXISTS (SELECT 1 FROM public.contas e
                        WHERE e.clinica_id = NEW.clinica_id
                          AND e.categoria = 'estorno'
                          AND (e.metadata ->> 'agendamento_id') = NEW.id::text
                          AND (e.metadata ->> 'conta_id') = c.id::text)
     ORDER BY c.criado_em DESC, c.id
     LIMIT 1
       FOR UPDATE;
    v_achou := FOUND;

    -- O resto do que entrou por este atendimento (sinal online, estornos).
    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0) INTO v_outros
      FROM public.contas
     WHERE clinica_id = NEW.clinica_id
       AND categoria IN ('procedimento', 'estorno')
       AND (metadata ->> 'agendamento_id') = NEW.id::text
       AND id IS DISTINCT FROM v_conta.id;
    v_novo := CASE WHEN v_pago THEN GREATEST(COALESCE(NEW.valor_total, 0) - v_outros, 0) ELSE 0 END;

    IF v_achou AND EXISTS (SELECT 1 FROM public.caixas WHERE id = v_conta.caixa_id AND status = 'fechado') THEN
        IF v_pago THEN
            RAISE EXCEPTION '%', public.msg('pagamento.lancado_em_caixa_fechado') USING ERRCODE = 'check_violation';
        END IF;
        -- O caixa conferido não muda: a devolução sai do caixa de hoje.
        SELECT id INTO v_caixa FROM public.caixas
         WHERE clinica_id = NEW.clinica_id AND status = 'aberto' LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('pagamento.estorno_sem_caixa') USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento, cliente_id, criado_por, metadata
        ) VALUES (
            NEW.clinica_id, v_caixa, 'Estorno: ' || v_conta.titulo,
            'Atendimento marcado como não pago depois do caixa fechado.',
            v_conta.valor, 'pagar', 'estorno',
            v_conta.forma_pagamento, 'pago', public.fn_hoje_sp(), now(), NEW.cliente_id, auth.uid(),
            jsonb_build_object('agendamento_id', NEW.id, 'conta_id', v_conta.id, 'origem', 'nao_pago')
        );
    ELSIF v_achou AND v_novo <= 0 THEN
        DELETE FROM public.contas WHERE id = v_conta.id;
    ELSIF v_achou THEN
        UPDATE public.contas
           SET valor = v_novo, forma_pagamento = COALESCE(NEW.forma_pagamento, forma_pagamento)
         WHERE id = v_conta.id;
    ELSIF v_novo > 0 THEN
        -- Saiu de graça (desconto de 100%) e passou a ter valor.
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento, cliente_id, criado_por, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE((SELECT nome FROM public.servicos WHERE id = NEW.servico_id), 'Serviço'),
            'Pagamento de agendamento corrigido.',
            v_novo, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago', public.fn_hoje_sp(), now(), NEW.cliente_id, auth.uid(),
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );
    END IF;

    -- Os pontos deste atendimento saem; se ele continua pago, o ganho entra de
    -- novo com o valor certo (trg_fidelidade_ganho_agendamento roda depois).
    IF NOT v_pago OR NEW.valor_total IS DISTINCT FROM OLD.valor_total THEN
        DELETE FROM public.fidelidade_transacoes
         WHERE agendamento_id = NEW.id AND tipo = 'ganho' AND origem = 'agendamento';
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_corrigir_pagamento_agendamento() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_corrigir_pagamento ON public.agendamentos;
CREATE TRIGGER trg_corrigir_pagamento
    AFTER UPDATE ON public.agendamentos
    FOR EACH ROW
    WHEN (OLD.pago AND (NEW.pago IS DISTINCT FROM true
                        OR NEW.valor_total IS DISTINCT FROM OLD.valor_total
                        OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento))
    EXECUTE FUNCTION public.fn_corrigir_pagamento_agendamento();

-- ---------- T-11, T-12 e T-36: receber em uma operação só ----------
-- SECURITY INVOKER: as políticas e os gatilhos de sempre continuam valendo.
CREATE OR REPLACE FUNCTION public.fn_conferir_recebimento(p_clinica UUID, p_caixa UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'check_violation';
    END IF;
    PERFORM 1 FROM public.caixas
      WHERE id = p_caixa AND clinica_id = p_clinica AND status = 'aberto' FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('pagamento.caixa_fechado') USING ERRCODE = 'check_violation';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_conferir_recebimento(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_conferir_recebimento(UUID, UUID) TO authenticated;

-- p_pagamento: forma_pagamento, parcelas, convenio_nome, observacoes e, sem
-- cupom, valor_original, desconto_valor, desconto_tipo, desconto_motivo e
-- valor_total. Com cupom, os valores são os que o cupom gravou.
CREATE OR REPLACE FUNCTION public.receber_atendimento(
    p_agendamento UUID,
    p_caixa       UUID,
    p_pagamento   JSONB,
    p_concluir    BOOLEAN DEFAULT false,
    p_cupom       TEXT DEFAULT NULL,
    p_recompensa  UUID DEFAULT NULL
) RETURNS NUMERIC
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v       public.agendamentos;
    v_valor BOOLEAN := p_cupom IS NULL AND p_pagamento ? 'valor_total';
    v_total NUMERIC;
BEGIN
    SELECT * INTO v FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('pagamento.atendimento_nao_encontrado') USING ERRCODE = 'check_violation';
    END IF;
    PERFORM public.fn_conferir_recebimento(v.clinica_id, p_caixa);

    SELECT * INTO v FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF COALESCE(v.pago, false) THEN
        RAISE EXCEPTION '%', public.msg('pagamento.ja_pago') USING ERRCODE = 'check_violation';
    END IF;

    IF p_cupom IS NOT NULL THEN
        PERFORM public.aplicar_cupom_clinica(p_agendamento, p_cupom);
    END IF;
    IF p_recompensa IS NOT NULL THEN
        PERFORM public.fidelidade_resgatar(v.clinica_id, v.cliente_id, p_recompensa, p_agendamento);
    END IF;

    UPDATE public.agendamentos
       SET pago             = true,
           data_pagamento   = now(),
           caixa_id         = p_caixa,
           forma_pagamento  = p_pagamento ->> 'forma_pagamento',
           parcelas         = GREATEST(COALESCE((p_pagamento ->> 'parcelas')::int, 1), 1),
           convenio_nome    = p_pagamento ->> 'convenio_nome',
           observacoes      = CASE WHEN p_pagamento ? 'observacoes' THEN p_pagamento ->> 'observacoes' ELSE observacoes END,
           valor_original   = CASE WHEN v_valor THEN (p_pagamento ->> 'valor_original')::numeric ELSE valor_original END,
           desconto_valor   = CASE WHEN v_valor THEN COALESCE((p_pagamento ->> 'desconto_valor')::numeric, 0) ELSE desconto_valor END,
           desconto_tipo    = CASE WHEN v_valor THEN p_pagamento ->> 'desconto_tipo' ELSE desconto_tipo END,
           desconto_motivo  = CASE WHEN v_valor THEN p_pagamento ->> 'desconto_motivo' ELSE desconto_motivo END,
           valor_total      = CASE WHEN v_valor THEN (p_pagamento ->> 'valor_total')::numeric ELSE valor_total END,
           desconto_aplicado_por = CASE WHEN v_valor AND (p_pagamento ->> 'desconto_valor')::numeric > 0
                                        THEN auth.uid() ELSE desconto_aplicado_por END,
           desconto_aplicado_em  = CASE WHEN v_valor AND (p_pagamento ->> 'desconto_valor')::numeric > 0
                                        THEN now() ELSE desconto_aplicado_em END,
           status           = CASE WHEN p_concluir THEN 'concluido' ELSE status END
     WHERE id = p_agendamento
    RETURNING valor_total INTO v_total;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'check_violation';
    END IF;
    RETURN v_total;
END;
$$;
REVOKE ALL ON FUNCTION public.receber_atendimento(UUID, UUID, JSONB, BOOLEAN, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receber_atendimento(UUID, UUID, JSONB, BOOLEAN, TEXT, UUID) TO authenticated;

-- O pacote é pago uma vez, no contrato; as sessões herdam. p_agendamento é a
-- sessão de onde a cobrança partiu (para concluir junto e para o resgate).
CREATE OR REPLACE FUNCTION public.receber_pacote(
    p_contrato    UUID,
    p_caixa       UUID,
    p_pagamento   JSONB,
    p_agendamento UUID DEFAULT NULL,
    p_concluir    BOOLEAN DEFAULT false,
    p_recompensa  UUID DEFAULT NULL
) RETURNS NUMERIC
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v       public.pacotes_contratados;
    v_total NUMERIC;
BEGIN
    SELECT * INTO v FROM public.pacotes_contratados WHERE id = p_contrato;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('pagamento.atendimento_nao_encontrado') USING ERRCODE = 'check_violation';
    END IF;
    PERFORM public.fn_conferir_recebimento(v.clinica_id, p_caixa);

    SELECT * INTO v FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF COALESCE(v.pago, false) OR v.caixa_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('pagamento.pacote_ja_pago') USING ERRCODE = 'check_violation';
    END IF;
    IF v.status = 'cancelado' THEN
        RAISE EXCEPTION '%', public.msg('pagamento.pacote_cancelado') USING ERRCODE = 'check_violation';
    END IF;

    IF p_recompensa IS NOT NULL THEN
        PERFORM public.fidelidade_resgatar(v.clinica_id, v.cliente_id, p_recompensa, p_agendamento);
    END IF;

    UPDATE public.pacotes_contratados
       SET pago = true, pago_em = now(), caixa_id = p_caixa,
           forma_pagamento = p_pagamento ->> 'forma_pagamento',
           parcelas        = GREATEST(COALESCE((p_pagamento ->> 'parcelas')::int, 1), 1),
           valor_pago      = COALESCE((p_pagamento ->> 'valor_total')::numeric, valor_pago)
     WHERE id = p_contrato
    RETURNING valor_pago INTO v_total;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'check_violation';
    END IF;

    IF p_concluir AND p_agendamento IS NOT NULL THEN
        UPDATE public.agendamentos SET status = 'concluido'
         WHERE id = p_agendamento AND pacote_contratado_id = p_contrato;
    END IF;
    RETURN v_total;
END;
$$;
REVOKE ALL ON FUNCTION public.receber_pacote(UUID, UUID, JSONB, UUID, BOOLEAN, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receber_pacote(UUID, UUID, JSONB, UUID, BOOLEAN, UUID) TO authenticated;

-- ---------- T-13: comissão de produtos ----------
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
    SELECT nome, estoque_atual, estoque_minimo
        INTO v_produto, v_estoque, v_minimo
    FROM public.produtos WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('venda.produto_outra_clinica');
    END IF;

    IF NEW.profissional_id IS NOT NULL THEN
        -- T-13: o percentual é o do vínculo da profissional com a clínica
        -- ("Comissão produtos", em Equipe). O do produto não tem tela.
        SELECT comissao_produtos_percentual INTO v_pct
          FROM public.profissional_clinicas
         WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id;
        v_com := ROUND(NEW.valor_total * COALESCE(v_pct, 0) / 100, 2);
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

-- ---------- T-14: promoções já gravadas ----------
-- A tela gravava só a data, e o banco guardava meia-noite UTC (21h do dia
-- anterior em São Paulo). Passa a valer do começo do primeiro dia ao fim do
-- último, no horário de São Paulo. Só mexe no que está exatamente em meia-noite UTC.
DO $$
DECLARE v_tabela TEXT;
BEGIN
    FOREACH v_tabela IN ARRAY ARRAY['servicos', 'pacotes_templates', 'produtos'] LOOP
        EXECUTE format($q$
            UPDATE public.%I SET
                data_inicio_promocao = CASE
                    WHEN (data_inicio_promocao AT TIME ZONE 'UTC')::time = '00:00'
                    THEN (data_inicio_promocao AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo'
                    ELSE data_inicio_promocao END,
                data_fim_promocao = CASE
                    WHEN (data_fim_promocao AT TIME ZONE 'UTC')::time = '00:00'
                    THEN ((data_fim_promocao AT TIME ZONE 'UTC') + interval '23 hours 59 minutes 59 seconds')
                         AT TIME ZONE 'America/Sao_Paulo'
                    ELSE data_fim_promocao END
             WHERE (data_inicio_promocao AT TIME ZONE 'UTC')::time = '00:00'
                OR (data_fim_promocao AT TIME ZONE 'UTC')::time = '00:00'
        $q$, v_tabela);
    END LOOP;
END $$;

-- ---------- T-15: a clínica sabe da devolução ----------
ALTER TABLE public.pacotes_contratados
    ADD COLUMN IF NOT EXISTS reembolso_pendente BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS reembolsado_em     TIMESTAMPTZ;

-- As duas colunas são do servidor: o app não grava direto.
-- A pendência sai quando as duas partes voltaram: a online e a do caixa.
CREATE OR REPLACE FUNCTION public.fn_reembolso_pacote_do_servidor()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_na_clinica NUMERIC := 0;
BEGIN
    IF public.fn_requisicao_do_app() THEN
        NEW.reembolso_pendente := CASE WHEN TG_OP = 'UPDATE' THEN OLD.reembolso_pendente ELSE false END;
        NEW.reembolsado_em     := CASE WHEN TG_OP = 'UPDATE' THEN OLD.reembolsado_em END;
    ELSIF TG_OP = 'UPDATE' AND OLD.reembolso_pendente AND NEW.valor_pago_online = 0
          AND ((OLD.pago_online AND NOT NEW.pago_online) OR OLD.valor_pago_online > 0) THEN
        -- O Asaas devolveu tudo o que era online. O lançamento do estorno entra
        -- depois deste update, então o que sobra além do online é o do caixa.
        IF OLD.valor_pago_online > 0 THEN
            SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
                   - OLD.valor_pago_online
              INTO v_na_clinica
              FROM public.contas
             WHERE clinica_id = NEW.clinica_id AND categoria IN ('pacote', 'estorno')
               AND (metadata ->> 'pacote_contratado_id') = NEW.id::text;
        END IF;
        IF v_na_clinica <= 0 THEN
            NEW.reembolso_pendente := false;
            NEW.reembolsado_em     := now();
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_af_reembolso_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_af_reembolso_pacote
    BEFORE INSERT OR UPDATE ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_reembolso_pacote_do_servidor();

CREATE OR REPLACE FUNCTION public.cliente_cancelar_pacote(p_contrato UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c         public.pacotes_contratados;
    v_pago    BOOLEAN;
    v_cliente TEXT;
    v_pacote  TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sem_login');
    END IF;

    SELECT * INTO c FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR c.cliente_id IS DISTINCT FROM auth.uid() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF c.status <> 'ativo' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', c.status);
    END IF;

    IF COALESCE(c.sessoes_realizadas, 0) > 0
       OR EXISTS (SELECT 1 FROM public.agendamentos
                   WHERE pacote_contratado_id = c.id AND status = 'concluido') THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sessoes_realizadas');
    END IF;

    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE pacote_contratado_id = c.id
       AND status IN ('reservado', 'pendente', 'confirmado');

    v_pago := COALESCE(c.pago, false) OR c.caixa_id IS NOT NULL OR COALESCE(c.valor_pago_online, 0) > 0;
    UPDATE public.pacotes_contratados
       SET status = 'cancelado', reembolso_pendente = v_pago
     WHERE id = c.id;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = c.cliente_id;
    SELECT titulo INTO v_pacote FROM public.pacotes_templates WHERE id = c.template_id;
    PERFORM public.notificar_admins(
        c.clinica_id,
        CASE WHEN v_pago THEN 'Pacote pago cancelado: devolução pendente' ELSE 'Pacote cancelado pela cliente' END,
        COALESCE(v_cliente, 'Cliente') || ' cancelou o pacote ' || COALESCE(v_pacote, 'contratado') || '.'
            || CASE WHEN v_pago THEN ' Ele já tinha pagamento. Combine a devolução e registre na ficha da cliente, aba Pacotes.'
                    ELSE '' END,
        'cancelamento',
        jsonb_build_object('pacote_contratado_id', c.id, 'cliente_id', c.cliente_id, 'reembolso_pendente', v_pago));

    RETURN jsonb_build_object('ok', true, 'pago', v_pago);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_cancelar_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_pacote(UUID) TO authenticated;

-- Registra que a clínica devolveu o dinheiro: sai do caixa aberto o que entrou
-- na clínica. O que foi pago online volta pelo Asaas, com o próprio lançamento.
CREATE OR REPLACE FUNCTION public.registrar_reembolso_pacote(p_contrato UUID)
RETURNS NUMERIC
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v         public.pacotes_contratados;
    v_caixa   UUID;
    v_valor   NUMERIC;
    v_pontos  INT;
BEGIN
    SELECT * INTO v FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR NOT public.has_permissao(v.clinica_id, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'check_violation';
    END IF;
    IF NOT v.reembolso_pendente THEN
        RAISE EXCEPTION '%', public.msg('pacote.sem_reembolso') USING ERRCODE = 'check_violation';
    END IF;
    IF COALESCE(v.pago_online, false) THEN
        RAISE EXCEPTION '%', public.msg('pacote.reembolso_online') USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
           - COALESCE(v.valor_pago_online, 0)
      INTO v_valor
      FROM public.contas
     WHERE clinica_id = v.clinica_id AND categoria IN ('pacote', 'estorno')
       AND (metadata ->> 'pacote_contratado_id') = v.id::text;
    IF v_valor <= 0 AND v.valor_pago_online > 0 THEN
        RAISE EXCEPTION '%', public.msg('pacote.reembolso_online') USING ERRCODE = 'check_violation';
    END IF;
    IF v_valor > 0 THEN
        SELECT id INTO v_caixa FROM public.caixas
         WHERE clinica_id = v.clinica_id AND status = 'aberto' LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('pagamento.caixa_fechado') USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento, cliente_id, criado_por, metadata
        ) VALUES (
            v.clinica_id, v_caixa,
            'Devolução: ' || COALESCE((SELECT titulo FROM public.pacotes_templates WHERE id = v.template_id), 'Pacote'),
            'Pacote cancelado pela cliente.',
            v_valor, 'pagar', 'estorno',
            COALESCE(v.forma_pagamento, 'outro'), 'pago', public.fn_hoje_sp(), now(), v.cliente_id, auth.uid(),
            jsonb_build_object('pacote_contratado_id', v.id, 'origem', 'reembolso_pacote')
        );
    END IF;

    -- Com parte paga online, a pendência continua até o Asaas devolver.
    IF v.valor_pago_online = 0 THEN
        UPDATE public.pacotes_contratados
           SET reembolso_pendente = false, reembolsado_em = now()
         WHERE id = v.id;
    END IF;

    SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
      FROM public.fidelidade_transacoes WHERE origem = 'pacote' AND ref_id = v.id;
    IF v_pontos > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, ref_id, criado_por, descricao)
        VALUES (v.clinica_id, v.cliente_id, -v_pontos, 'ajuste', 'pacote', v.id, auth.uid(),
                'Devolução do pagamento do pacote');
    END IF;
    RETURN GREATEST(v_valor, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_reembolso_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_reembolso_pacote(UUID) TO authenticated;
