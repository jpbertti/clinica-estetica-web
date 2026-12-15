-- ============================================================================
-- Financeiro, PR B2 (item 11.1.3): fluxo de caixa. Uma linha por dia do
-- período, no fuso de São Paulo:
--   entradas            lançamentos a receber pagos (atendimento, sinal,
--                       produto, pacote, entradas manuais);
--   saidas              lançamentos a pagar pagos (despesas, saídas do caixa,
--                       estornos). Sangria e retirada não contam: são dinheiro
--                       saindo da gaveta, não gasto da clínica;
--   entradas_previstas  o que falta receber dos atendimentos marcados
--                       (pendente ou confirmado, fora de pacote), de hoje em diante;
--   saidas_previstas    despesas a vencer, de hoje em diante.
-- Período de até 400 dias. Só com a permissão 'financeiro'.
--
-- Teste: supabase/tests/financeiro_fluxo.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('financeiro.periodo_invalido', 'Escolha um período de até 400 dias, com o início antes do fim.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.financeiro_fluxo(p_clinica UUID, p_de DATE, p_ate DATE)
RETURNS TABLE (
    dia                DATE,
    entradas           NUMERIC,
    saidas             NUMERIC,
    entradas_previstas NUMERIC,
    saidas_previstas   NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_de IS NULL OR p_ate IS NULL OR p_ate < p_de OR p_ate - p_de > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    WITH dias AS (
        SELECT g::date AS d FROM generate_series(p_de, p_ate, interval '1 day') g
    ),
    realizado AS (
        SELECT (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date AS d,
               sum(c.valor) FILTER (WHERE c.tipo_conta = 'receber') AS ent,
               sum(c.valor) FILTER (WHERE c.tipo_conta = 'pagar'
                                      AND COALESCE(c.categoria, '') NOT IN ('sangria', 'retirada')) AS sai
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.data_pagamento IS NOT NULL
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate
         GROUP BY 1
    ),
    a_receber AS (
        SELECT (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS d,
               sum(a.valor_total - COALESCE(a.valor_pago, 0)) AS ent
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica
           AND a.status IN ('pendente', 'confirmado')
           AND a.pacote_contratado_id IS NULL
           AND NOT COALESCE(a.pago, false)
           AND COALESCE(a.valor_total, 0) > COALESCE(a.valor_pago, 0)
           AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN GREATEST(p_de, v_hoje) AND p_ate
         GROUP BY 1
    ),
    a_pagar AS (
        SELECT c.data_vencimento AS d, sum(c.valor) AS sai
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.despesa
           AND c.status_pagamento = 'pendente'
           AND c.data_vencimento BETWEEN GREATEST(p_de, v_hoje) AND p_ate
         GROUP BY 1
    )
    SELECT dias.d,
           COALESCE(r.ent, 0)::NUMERIC,
           COALESCE(r.sai, 0)::NUMERIC,
           COALESCE(ar.ent, 0)::NUMERIC,
           COALESCE(ap.sai, 0)::NUMERIC
      FROM dias
      LEFT JOIN realizado r  ON r.d  = dias.d
      LEFT JOIN a_receber ar ON ar.d = dias.d
      LEFT JOIN a_pagar   ap ON ap.d = dias.d
     ORDER BY dias.d;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_fluxo(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_fluxo(UUID, DATE, DATE) TO authenticated, service_role;
