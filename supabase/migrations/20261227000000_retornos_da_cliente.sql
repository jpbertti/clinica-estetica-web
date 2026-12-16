-- ============================================================================
-- Retornos (12.1), PR B: os retornos em aberto de uma cliente, para a ficha
-- dela no painel ("Próximo retorno"). Um por serviço: o do último atendimento
-- concluído (os anteriores já são "voltou"). Fora os dispensados. Mesma
-- permissão das listas (clientes).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.retornos_da_cliente(p_clinica UUID, p_cliente UUID)
RETURNS TABLE (
    agendamento_id  UUID,
    servico_id      UUID,
    servico_nome    TEXT,
    feito_em        TIMESTAMPTZ,
    data_retorno    DATE,
    situacao        TEXT,
    agendado_em     TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT r.agendamento_id, r.servico_id, s.nome, r.feito_em, r.data_retorno, r.situacao, r.agendado_em
      FROM public.fn_retornos(p_clinica) r
      JOIN public.servicos s ON s.id = r.servico_id
     WHERE r.cliente_id = p_cliente
       AND r.situacao IN ('atrasado', 'vence_logo', 'a_vencer', 'agendado')
     ORDER BY r.data_retorno;
END;
$$;
REVOKE ALL ON FUNCTION public.retornos_da_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retornos_da_cliente(UUID, UUID) TO authenticated;
