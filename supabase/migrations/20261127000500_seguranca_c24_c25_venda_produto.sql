-- ============================================================================
-- Segurança C24 e C25: venda de produto presa à clínica, ao estoque e ao preço
-- ----------------------------------------------------------------------------
-- C24: a policy de INSERT em vendas_produtos só olhava a clinica_id da venda.
--      O gatilho fn_processar_venda_produto mexia no estoque pelo produto_id,
--      então o admin de qualquer clínica baixava ou subia o estoque de produto
--      de outra clínica.
-- C25: quantidade e valor_total vinham do navegador sem checagem. Quantidade
--      negativa subia o estoque e valor_total inventado dava pontos de
--      fidelidade por esse valor.
--
-- Correção:
-- 1. Guarda BEFORE INSERT (pedidos do app):
--    * produto, caixa e profissional precisam ser da clínica da venda;
--    * quantidade entre 1 e o estoque atual (linha do produto travada);
--    * valor_unitario é o preco_venda do cadastro e valor_total é
--      quantidade x valor_unitario (o que a tela já fazia);
--    * usuario_id é quem registrou e criado_em é a hora da gravação.
-- 2. O gatilho de processamento só mexe no produto da própria clínica.
-- 3. CHECKs de quantidade e valores (NOT VALID: não reprova dados antigos).
-- Testes: supabase/tests/seguranca_c24_c25_venda_produto.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Guarda
-- ----------------------------------------------------------------------------
-- Lê e trava a linha do produto (quem vende não tem UPDATE em produtos).
CREATE OR REPLACE FUNCTION public.fn_produto_para_venda(p_produto UUID)
RETURNS TABLE (clinica_id UUID, preco_venda NUMERIC, estoque_atual INT)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.clinica_id, p.preco_venda, COALESCE(p.estoque_atual, 0)
      FROM public.produtos p WHERE p.id = p_produto
       FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION public.fn_produto_para_venda(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_produto_para_venda(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_caixa_da_clinica(p_caixa UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.caixas WHERE id = p_caixa AND clinica_id = p_clinica);
$$;
REVOKE ALL ON FUNCTION public.fn_caixa_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_caixa_da_clinica(UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_venda_produto()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_prod RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_prod FROM public.fn_produto_para_venda(NEW.produto_id);
    IF NOT FOUND OR v_prod.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
        RAISE EXCEPTION 'Produto não é desta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.fn_caixa_da_clinica(NEW.caixa_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Caixa não é desta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.profissional_id IS NOT NULL
       AND NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.quantidade IS NULL OR NEW.quantidade < 1 OR NEW.quantidade > v_prod.estoque_atual THEN
        RAISE EXCEPTION 'Quantidade inválida para o estoque deste produto.' USING ERRCODE = 'check_violation';
    END IF;

    NEW.valor_unitario := v_prod.preco_venda;
    NEW.valor_total    := ROUND(NEW.quantidade * v_prod.preco_venda, 2);
    NEW.usuario_id     := auth.uid();
    NEW.criado_em      := now();
    NEW.comissao_aplicada      := 0;
    NEW.valor_comissao_bruta   := 0;
    NEW.valor_comissao_liquida := 0;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_venda_produto ON public.vendas_produtos;
CREATE TRIGGER trg_aa_guard_venda_produto
    BEFORE INSERT ON public.vendas_produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_venda_produto();

-- ----------------------------------------------------------------------------
-- 2. Processamento: só o produto da própria clínica
--    (corpo do baseline com o filtro clinica_id nas leituras e no UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_venda_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_produto TEXT;
    v_estoque INT;
    v_minimo INT;
    v_pct DECIMAL;
    v_com DECIMAL;
    v_net DECIMAL;
BEGIN
    SELECT nome, estoque_atual, estoque_minimo, comissao_percentual
        INTO v_produto, v_estoque, v_minimo, v_pct
    FROM public.produtos WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produto não é desta clínica.';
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

    INSERT INTO public.contas (
        clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
        categoria, forma_pagamento, cliente_id, profissional_id,
        data_vencimento, data_pagamento, caixa_id, metadata
    ) VALUES (
        NEW.clinica_id,
        'Venda: ' || COALESCE(v_produto, 'Produto'),
        'Venda de ' || NEW.quantidade || ' unid. (comissão ' || COALESCE(v_pct, 0) || '%)',
        NEW.valor_total, 'receber', 'pago', 'venda_produto',
        NEW.forma_pagamento, NEW.cliente_id, NEW.profissional_id,
        CURRENT_DATE, now(), NEW.caixa_id,
        jsonb_build_object('venda_id', NEW.id, 'tipo', 'venda_produto', 'produto_id', NEW.produto_id)
    );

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

-- ----------------------------------------------------------------------------
-- 3. CHECKs
-- ----------------------------------------------------------------------------
ALTER TABLE public.vendas_produtos DROP CONSTRAINT IF EXISTS chk_vendas_quantidade;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_quantidade CHECK (quantidade > 0) NOT VALID;
ALTER TABLE public.vendas_produtos DROP CONSTRAINT IF EXISTS chk_vendas_valores;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_valores CHECK (valor_unitario >= 0 AND valor_total >= 0) NOT VALID;
