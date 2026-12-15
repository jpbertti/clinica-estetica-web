-- ============================================================================
-- Financeiro, PR B1 (item 11.1.2): a receber. O que as clientes devem à
-- clínica, sem tabela nova:
--   - atendimento concluído sem pagamento (o valor todo);
--   - atendimento com sinal pago e o resto em aberto (o que falta);
--   - pacote contratado e ainda não pago (o valor do contrato).
-- Fica de fora: atendimento futuro sem nada pago (é previsto, entra no fluxo
-- de caixa), cancelado ou ausente, sessão de pacote (o valor está no pacote).
-- Só quem tem a permissão 'financeiro' na clínica.
--
-- Teste: supabase/tests/financeiro_a_receber.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.financeiro_a_receber(p_clinica UUID)
RETURNS TABLE (
    origem       TEXT,
    id           UUID,
    cliente_id   UUID,
    cliente_nome TEXT,
    descricao    TEXT,
    data         TIMESTAMPTZ,
    valor_total  NUMERIC,
    valor_pago   NUMERIC,
    saldo        NUMERIC,
    situacao     TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN QUERY
    SELECT 'agendamento'::TEXT,
           a.id,
           a.cliente_id,
           c.nome_completo::TEXT,
           s.nome::TEXT,
           a.data_hora,
           a.valor_total::NUMERIC,
           COALESCE(a.valor_pago, 0)::NUMERIC,
           (a.valor_total - COALESCE(a.valor_pago, 0))::NUMERIC,
           CASE WHEN COALESCE(a.valor_pago, 0) > 0 THEN 'sinal_pago' ELSE 'atendido_sem_pagamento' END
      FROM public.agendamentos a
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
     WHERE a.clinica_id = p_clinica
       AND a.pacote_contratado_id IS NULL
       AND NOT COALESCE(a.pago, false)
       AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
       AND COALESCE(a.valor_total, 0) > COALESCE(a.valor_pago, 0)
       AND (a.status = 'concluido' OR (a.pagamento_tipo = 'sinal' AND COALESCE(a.valor_pago, 0) > 0))
    UNION ALL
    SELECT 'pacote'::TEXT,
           k.id,
           k.cliente_id,
           c.nome_completo::TEXT,
           COALESCE(t.titulo, 'Pacote')::TEXT,
           k.criado_em,
           k.valor_pago::NUMERIC,
           0::NUMERIC,
           k.valor_pago::NUMERIC,
           'pacote_em_aberto'::TEXT
      FROM public.pacotes_contratados k
      LEFT JOIN public.perfis            c ON c.id = k.cliente_id
      LEFT JOIN public.pacotes_templates t ON t.id = k.template_id
     WHERE k.clinica_id = p_clinica
       AND NOT k.pago
       AND k.status <> 'cancelado'
       AND k.valor_pago > 0
     ORDER BY 6;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_a_receber(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_a_receber(UUID) TO authenticated, service_role;
