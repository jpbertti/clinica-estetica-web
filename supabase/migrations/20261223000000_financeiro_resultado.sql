-- ============================================================================
-- Financeiro, PR B3 (item 11.1.4): resultado do mês, pela data em que o
-- dinheiro entrou ou saiu (regime de caixa, decisão de 15/12). Devolve cada
-- linha do resultado no mês pedido e no anterior:
--   receita_servicos   lançamentos pagos de atendimento (inclui sinal)
--   receita_pacotes    pacotes pagos
--   receita_produtos   vendas de produtos
--   receita_outras     outras entradas (avulsas do caixa)
--   estornos           devoluções e chargebacks
--   custo_produtos     produtos vendidos no mês × preço de custo atual
--   comissoes          comissão dos atendimentos pagos no mês e dos produtos
--                      vendidos no mês (mesma conta do relatório de comissões)
--   despesa_<categoria> despesas pagas no mês, uma linha por categoria
--   saidas_caixa       outras saídas do caixa (sem sangria nem retirada)
-- Só com a permissão 'financeiro'.
--
-- Teste: supabase/tests/financeiro_resultado.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.financeiro_resultado(p_clinica UUID, p_mes DATE)
RETURNS TABLE (chave TEXT, mes NUMERIC, anterior NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ini   DATE := date_trunc('month', p_mes)::date;
    v_fim   DATE := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
    v_ini_a DATE := (date_trunc('month', p_mes) - interval '1 month')::date;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_mes IS NULL THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    WITH lanc AS (
        -- Lançamentos pagos dos dois meses, com a chave da linha do resultado.
        SELECT CASE
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'procedimento'  THEN 'receita_servicos'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'pacote'        THEN 'receita_pacotes'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'venda_produto' THEN 'receita_produtos'
                   WHEN c.tipo_conta = 'receber'                                   THEN 'receita_outras'
                   WHEN c.categoria = 'estorno'                                    THEN 'estornos'
                   WHEN c.despesa                                                  THEN 'despesa_' || c.categoria
                   ELSE 'saidas_caixa'
               END AS k,
               (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               c.valor
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.data_pagamento IS NOT NULL
           AND COALESCE(c.categoria, '') NOT IN ('sangria', 'retirada')
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    vendas AS (
        SELECT (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               v.quantidade * COALESCE(pr.preco_custo, 0) AS custo,
               COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0) AS comissao
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    atend AS (
        SELECT (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               COALESCE(a.valor_comissao, 0) AS comissao
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento IS NOT NULL
           AND (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    linhas AS (
        SELECT k, atual, valor AS v FROM lanc
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'custo_produtos', 'comissoes',
            'despesa_aluguel', 'despesa_insumos', 'despesa_pessoal', 'despesa_impostos',
            'despesa_marketing', 'despesa_outros', 'saidas_caixa'
        ]) AS k
    )
    SELECT ch.k,
           COALESCE(sum(l.v) FILTER (WHERE l.atual), 0)::NUMERIC,
           COALESCE(sum(l.v) FILTER (WHERE NOT l.atual), 0)::NUMERIC
      FROM chaves ch
      LEFT JOIN linhas l ON l.k = ch.k
     GROUP BY ch.k;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_resultado(UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_resultado(UUID, DATE) TO authenticated, service_role;
