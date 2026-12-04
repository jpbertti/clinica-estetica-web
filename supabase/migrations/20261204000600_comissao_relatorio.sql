-- ============================================================================
-- Fase 2, item 2.6 (Banca 28/11, S12): comissão numa RPC única
-- ----------------------------------------------------------------------------
-- O relatório de comissão da profissional somava valor_comissao (gravado pelos
-- triggers) e, para o "a receber", fazia no navegador valor_total × % atual.
-- Na sessão de pacote o banco paga valor do contrato ÷ sessões × %, e o
-- navegador mostrava R$ 0. Duas regras para a mesma conta.
--
-- relatorio_comissao_profissional devolve o relatório pronto; o app só mostra.
-- A previsão usa a mesma conta dos triggers fn_recalcular_comissao_agendamento
-- (avulso) e fn_atualizar_sessao_pacote (sessão de pacote).
--
-- Quem vê: a própria profissional, quem tem "caixa" na clínica (admin
-- incluso) e o super admin.
--
-- Teste: supabase/tests/comissao_relatorio.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.relatorio_comissao_profissional(
    p_clinica UUID,
    p_profissional UUID,
    p_inicio TIMESTAMPTZ,
    p_fim TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pct_at  NUMERIC;
    v_pct_pr  NUMERIC;
    v_at      NUMERIC;
    v_qtd     INT;
    v_dia     JSONB;
    v_serv    JSONB;
    v_prod    NUMERIC;
    v_porprod JSONB;
    v_rec     NUMERIC;
    v_rec_qtd INT;
BEGIN
    IF auth.uid() IS NULL OR NOT (
           (p_profissional = auth.uid() AND public.is_clinic_member(p_clinica))
        OR public.has_permissao(p_clinica, 'caixa')
        OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(p.comissao_agendamentos_percentual, 0), COALESCE(p.comissao_produtos_percentual, 0)
      INTO v_pct_at, v_pct_pr
      FROM public.perfis p WHERE p.id = p_profissional;

    -- Atendimentos pagos no período: a comissão gravada pelos triggers.
    WITH pagos AS (
        SELECT COALESCE(a.valor_comissao, 0) AS comissao, a.data_pagamento,
               COALESCE(s.nome, 'Outros') AS servico
          FROM public.agendamentos a
          LEFT JOIN public.servicos s ON s.id = a.servico_id
         WHERE a.clinica_id = p_clinica
           AND a.profissional_id = p_profissional
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento >= p_inicio AND a.data_pagamento <= p_fim
    ),
    dia AS (
        SELECT to_char((data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d,
               SUM(comissao) AS v
          FROM pagos GROUP BY 1
    ),
    serv AS (
        SELECT servico, SUM(comissao) AS v FROM pagos GROUP BY 1
    )
    SELECT (SELECT COALESCE(SUM(comissao), 0) FROM pagos),
           (SELECT count(*)::INT FROM pagos),
           (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d), '[]'::jsonb) FROM dia),
           (SELECT COALESCE(jsonb_object_agg(servico, v), '{}'::jsonb) FROM serv)
      INTO v_at, v_qtd, v_dia, v_serv;

    -- Produtos vendidos no período.
    WITH vendas AS (
        SELECT COALESCE(pr.nome, 'Outros') AS produto,
               SUM(COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)) AS v
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND v.profissional_id = p_profissional
           AND v.criado_em >= p_inicio AND v.criado_em <= p_fim
         GROUP BY 1
    )
    SELECT COALESCE(SUM(v), 0), COALESCE(jsonb_object_agg(produto, v), '{}'::jsonb)
      INTO v_prod, v_porprod
      FROM vendas;

    -- Previsto: marcados a partir do início do período e ainda não pagos, com
    -- o % atual e a mesma conta dos triggers.
    SELECT count(*)::INT,
           COALESCE(SUM(CASE
               WHEN a.pacote_contratado_id IS NOT NULL AND COALESCE(pc.sessoes_totais, 0) > 0
                   THEN ROUND((COALESCE(pc.valor_pago, 0) / pc.sessoes_totais * v_pct_at / 100)::numeric, 2)
               ELSE ROUND((COALESCE(a.valor_total, 0) * v_pct_at / 100)::numeric, 2)
           END), 0)
      INTO v_rec_qtd, v_rec
      FROM public.agendamentos a
      LEFT JOIN public.pacotes_contratados pc ON pc.id = a.pacote_contratado_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND NOT COALESCE(a.pago, false)
       AND a.status IN ('pendente', 'confirmado', 'concluido')
       AND a.data_hora >= p_inicio;

    RETURN jsonb_build_object(
        'pct_atendimentos',   v_pct_at,
        'pct_produtos',       v_pct_pr,
        'atendimentos',       v_at,
        'atendimentos_pagos', v_qtd,
        'por_dia',            v_dia,
        'por_servico',        v_serv,
        'produtos',           v_prod,
        'por_produto',        v_porprod,
        'total',              v_at + v_prod,
        'a_receber',          v_rec,
        'a_receber_qtd',      v_rec_qtd);
END;
$$;
REVOKE ALL ON FUNCTION public.relatorio_comissao_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.relatorio_comissao_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
