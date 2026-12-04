-- ============================================================================
-- Fase 2, itens 2.1 (Banca 28/11, C2) e 2.5 (Avaliação geral, H4): resgate de
-- pontos seguro
-- ----------------------------------------------------------------------------
-- 2.1: o checkout e o pagamento no balcão resgatavam a recompensa (gastando os
--      pontos e aplicando o desconto) antes de cobrar. Se o cartão era recusado,
--      os pontos sumiam; e a nova tentativa batia em "já tem desconto".
-- 2.5: a recompensa "produto grátis" zerava o valor do serviço, e "serviço
--      grátis" zerava qualquer serviço, mesmo um diferente do da recompensa.
--
-- Correção:
--   - fidelidade_resgatar é idempotente por agendamento: se o mesmo resgate já
--     está ativo nele, devolve a recompensa sem gastar pontos de novo.
--   - fidelidade_desfazer_resgate(agendamento): devolve os pontos e tira o
--     desconto, enquanto o agendamento não foi pago. As telas chamam quando a
--     cobrança falha.
--   - No agendamento, o valor só muda com desconto (percentual ou em reais) e
--     com o serviço grátis do próprio serviço. Produto grátis e brinde são
--     entregues na clínica: o resgate fica registrado, o valor não muda.
--
-- Um resgate é "ativo" no agendamento enquanto a soma dos lançamentos de
-- origem 'resgate' dele for negativa (o desfazer lança os pontos de volta).
--
-- Teste: supabase/tests/fidelidade_resgate_seguro.sql
-- ============================================================================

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
    v_ativo    UUID;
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

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;

        -- Nova tentativa do mesmo resgate (cobrança anterior falhou ou a tela
        -- recarregou): não gasta pontos de novo (2.1).
        v_ativo := public.fn_resgate_ativo_no_agendamento(p_agendamento);
        IF v_ativo IS NOT NULL THEN
            IF v_ativo = p_recompensa THEN
                RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
                RETURN;
            END IF;
            RAISE EXCEPTION 'Este agendamento já tem outra recompensa aplicada.';
        END IF;

        -- Serviço grátis só zera o próprio serviço da recompensa (2.5).
        IF v_rec.tipo = 'servico_gratis' AND v_rec.servico_id IS NOT NULL
           AND v_rec.servico_id IS DISTINCT FROM v_ag.servico_id THEN
            RAISE EXCEPTION 'Esta recompensa vale só para outro serviço.';
        END IF;

        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        -- Produto grátis e brinde não mexem no valor; os demais não se somam a
        -- outro desconto.
        IF v_rec.tipo IN ('desconto_percentual', 'credito_reais', 'servico_gratis')
           AND COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
    END IF;

    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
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
-- Recompensa com resgate ativo no agendamento (NULL se não há).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_resgate_ativo_no_agendamento(p_agendamento UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT t.recompensa_id
      FROM public.fidelidade_transacoes t
     WHERE t.agendamento_id = p_agendamento AND t.origem = 'resgate'
     GROUP BY t.recompensa_id
    HAVING SUM(t.pontos) < 0
     LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_resgate_ativo_no_agendamento(UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Desfaz o resgate do agendamento ainda não pago: devolve os pontos e tira o
-- desconto. Devolve true quando desfez; false quando não havia resgate ativo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_desfazer_resgate(p_agendamento UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag    public.agendamentos;
    v_rec   UUID;
    v_pts   INT;
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agendamento não encontrado.'; END IF;
    IF NOT (auth.uid() = v_ag.cliente_id
            OR public.has_permissao(v_ag.clinica_id, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para desfazer o resgate.';
    END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || v_ag.clinica_id::text || ':' || v_ag.cliente_id::text, 0));

    v_rec := public.fn_resgate_ativo_no_agendamento(p_agendamento);
    IF v_rec IS NULL THEN
        RETURN false;
    END IF;
    IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
        RAISE EXCEPTION 'O agendamento já foi pago; o resgate não pode ser desfeito.';
    END IF;

    SELECT -SUM(t.pontos)::INT INTO v_pts
      FROM public.fidelidade_transacoes t
     WHERE t.agendamento_id = p_agendamento AND t.origem = 'resgate' AND t.recompensa_id = v_rec;

    -- Tira o desconto que o resgate aplicou.
    IF COALESCE(v_ag.desconto_valor, 0) > 0 THEN
        UPDATE public.agendamentos
           SET valor_total     = COALESCE(valor_original, valor_total + desconto_valor),
               desconto_valor  = 0,
               desconto_tipo   = NULL,
               desconto_motivo = NULL,
               desconto_aplicado_em = NULL
         WHERE id = v_ag.id;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (v_ag.clinica_id, v_ag.cliente_id, v_pts, 'ajuste', 'resgate', p_agendamento, v_rec, auth.uid(),
            'Resgate desfeito: a cobrança não foi concluída');
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fidelidade_desfazer_resgate(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fidelidade_desfazer_resgate(UUID) TO authenticated;
