-- ============================================================================
-- Etapa 6, item 11.2, PR B: entrega dos produtos do orçamento aprovado.
--
-- Os produtos do orçamento aprovado ficam "a entregar". Quando a cliente leva
-- o produto, a equipe toca em Entregar: a venda entra no caixa aberto pelo
-- valor do orçamento (o item já com a parte dele no desconto), baixa o
-- estoque e conta a comissão da responsável, como qualquer venda.
--
-- Regras:
--   * entrega quem tem a permissão "vender_produtos" (o admin sempre);
--   * só o produto de um orçamento aprovado, uma vez só, com o caixa aberto e
--     estoque para a quantidade toda;
--   * o valor é o do orçamento, nunca o da tela nem o do catálogo de hoje;
--   * a entrega não muda o conteúdo do orçamento: a trava dos itens passa a
--     aceitar só a gravação da entrega (e nunca desfaz uma entrega).
--
-- Teste: supabase/tests/orcamento_entrega.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.orcamento_itens
    ADD COLUMN IF NOT EXISTS entregue_em  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS entregue_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS venda_id     UUID REFERENCES public.vendas_produtos(id) ON DELETE SET NULL;

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orcamento.entrega_sem_permissao', 'Você não tem permissão para vender produtos nesta clínica.'),
    ('orcamento.entrega_indisponivel', 'Só se entrega o produto de um orçamento aprovado.'),
    ('orcamento.ja_entregue', 'Este produto já foi entregue.'),
    ('orcamento.produto_removido', 'Este produto não está mais no cadastro da clínica.'),
    ('orcamento.caixa_fechado', 'Abra o caixa antes de entregar o produto.'),
    ('orcamento.sem_estoque', 'Não há estoque de "%" para a entrega.'),
    ('orcamento.forma_invalida', 'Escolha a forma de pagamento.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Trava dos itens (a do PR A, mais a entrega) ──────────────────────────
-- Itens só entram, mudam e saem no rascunho. A exclusão em cascata (cliente,
-- clínica) passa: vem do gatilho da chave estrangeira (pg_trigger_depth() > 1).
-- A chave zerada pelo banco (serviço, pacote ou produto apagado) também passa.
-- Novo: com o conteúdo igual, só a entrega muda (e uma entrega não se desfaz).
CREATE OR REPLACE FUNCTION public.trg_orcamento_itens_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_orc    UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.orcamento_id ELSE OLD.orcamento_id END;
    v_status TEXT;
BEGIN
    IF pg_trigger_depth() > 1 AND TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
       AND NEW.id = OLD.id AND NEW.orcamento_id = OLD.orcamento_id AND NEW.clinica_id = OLD.clinica_id
       AND NEW.ordem = OLD.ordem AND NEW.tipo = OLD.tipo AND NEW.nome = OLD.nome
       AND NEW.quantidade = OLD.quantidade AND NEW.valor_unitario = OLD.valor_unitario
       AND NEW.valor_bruto = OLD.valor_bruto AND NEW.valor_final = OLD.valor_final
       AND NEW.servicos = OLD.servicos
       AND NEW.entregue_em IS NOT DISTINCT FROM OLD.entregue_em
       AND (NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id OR NEW.servico_id IS NULL)
       AND (NEW.pacote_id  IS NOT DISTINCT FROM OLD.pacote_id  OR NEW.pacote_id  IS NULL)
       AND (NEW.produto_id IS NOT DISTINCT FROM OLD.produto_id OR NEW.produto_id IS NULL) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.id = OLD.id AND NEW.orcamento_id = OLD.orcamento_id AND NEW.clinica_id = OLD.clinica_id
       AND NEW.ordem = OLD.ordem AND NEW.tipo = OLD.tipo AND NEW.nome = OLD.nome
       AND NEW.quantidade = OLD.quantidade AND NEW.valor_unitario = OLD.valor_unitario
       AND NEW.valor_bruto = OLD.valor_bruto AND NEW.valor_final = OLD.valor_final
       AND NEW.servicos = OLD.servicos
       AND NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id
       AND NEW.pacote_id  IS NOT DISTINCT FROM OLD.pacote_id
       AND NEW.produto_id IS NOT DISTINCT FROM OLD.produto_id THEN
        -- Só a entrega mudou: do produto, uma vez, com o orçamento aprovado.
        IF NEW.entregue_em IS NOT DISTINCT FROM OLD.entregue_em
           AND (NEW.entregue_por IS NOT DISTINCT FROM OLD.entregue_por OR NEW.entregue_por IS NULL)
           AND (NEW.venda_id IS NOT DISTINCT FROM OLD.venda_id OR NEW.venda_id IS NULL) THEN
            RETURN NEW;
        END IF;
        SELECT o.status INTO v_status FROM public.orcamentos o WHERE o.id = v_orc;
        IF OLD.entregue_em IS NULL AND NEW.entregue_em IS NOT NULL
           AND NEW.tipo = 'produto' AND v_status = 'aprovado' THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    SELECT o.status INTO v_status FROM public.orcamentos o WHERE o.id = v_orc;
    IF NOT FOUND OR v_status <> 'rascunho' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.orcamento_id <> OLD.orcamento_id OR NEW.clinica_id <> OLD.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    -- No rascunho, a entrega não existe.
    IF TG_OP <> 'DELETE' AND (NEW.entregue_em IS NOT NULL OR NEW.venda_id IS NOT NULL OR NEW.entregue_por IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_orcamento_itens_trava() FROM PUBLIC, anon, authenticated;

-- ── 4. Entregar ─────────────────────────────────────────────────────────────
-- Lança a venda do produto no caixa aberto, pelo valor do orçamento, e marca
-- o item como entregue. p_forma: dinheiro, pix, cartao_credito, cartao_debito
-- ou transferencia; no crédito, p_parcelas de 1 a 12. Devolve o id da venda.
CREATE OR REPLACE FUNCTION public.entregar_produto_orcamento(
    p_item     UUID,
    p_forma    TEXT,
    p_parcelas INT DEFAULT 1
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item    public.orcamento_itens;
    v_orc     public.orcamentos;
    v_caixa   UUID;
    v_estoque INT;
    v_prof    UUID;
    v_venda   UUID;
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
    IF p_forma IS NULL OR p_forma NOT IN ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.forma_invalida') USING ERRCODE = 'check_violation';
    END IF;

    SELECT c.id INTO v_caixa FROM public.caixas c
     WHERE c.clinica_id = v_orc.clinica_id AND c.status = 'aberto'
     ORDER BY c.aberto_em DESC LIMIT 1;
    IF v_caixa IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.caixa_fechado') USING ERRCODE = 'check_violation';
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
                                        quantidade, valor_unitario, valor_total, forma_pagamento, parcelas)
    VALUES (v_orc.clinica_id, v_item.produto_id, v_caixa, v_orc.cliente_id, v_prof, auth.uid(),
            v_item.quantidade, round(v_item.valor_final / v_item.quantidade, 2), v_item.valor_final, p_forma,
            CASE WHEN p_forma = 'cartao_credito' THEN LEAST(GREATEST(COALESCE(p_parcelas, 1), 1), 12) ELSE 1 END)
    RETURNING id INTO v_venda;

    UPDATE public.orcamento_itens
       SET entregue_em = now(), entregue_por = auth.uid(), venda_id = v_venda
     WHERE id = v_item.id;
    RETURN v_venda;
END;
$$;
REVOKE ALL ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) TO authenticated, service_role;
