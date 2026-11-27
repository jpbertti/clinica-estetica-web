-- ============================================================================
-- Segurança C05: resgates de pontos ao mesmo tempo não gastam além do saldo
-- ----------------------------------------------------------------------------
-- fidelidade_resgatar lia o saldo sem trava. Vários resgates em paralelo do
-- mesmo cliente liam o mesmo saldo, todos passavam e o saldo ficava negativo.
--
-- Correção: antes de ler o saldo, o resgate pega uma trava da transação
-- (advisory lock) do par clínica + cliente. O resto da função é o mesmo de
-- 20261120000000_fase1_blindar.sql.
-- Testes: supabase/tests/seguranca_c05_resgate_concorrente.sql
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
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    -- Um resgate por vez para o mesmo cliente nesta clínica: quem chega
    -- depois espera o primeiro terminar e já lê o saldo com o débito dele.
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
