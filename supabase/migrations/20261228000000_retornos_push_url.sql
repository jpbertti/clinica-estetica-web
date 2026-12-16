-- ============================================================================
-- Retornos (12.1 e 12.2), PR C: o push da notificação de retorno abre o serviço
-- (ou a clínica). O gatilho do push lê metadata.url; a notificação só gravava
-- metadata.link, e o toque no celular abria a página inicial.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_retorno_enviar(p_contato UUID, p_app BOOLEAN, p_email BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c RECORD;
    v_texto TEXT;
    v_link TEXT;
    v_email BOOLEAN := false;
BEGIN
    SELECT rc.id, rc.clinica_id, rc.cliente_id, rc.tipo, rc.servico_id, rc.agendamento_id,
           p.nome_completo, p.email AS cliente_email,
           cl.nome_comercial, cl.slug, s.nome AS servico_nome,
           (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date + COALESCE(s.retorno_dias, 0) AS data_retorno,
           COALESCE(cfg.texto_retorno,
                    '{{clinica}}: oi, {{cliente}}! Já está na hora do retorno de {{servico}}. Quer agendar? {{link}}') AS t_ret,
           COALESCE(cfg.texto_sumida,
                    '{{clinica}}: oi, {{cliente}}! Sentimos sua falta. Que tal marcar um horário? {{link}}') AS t_sum
      INTO c
      FROM public.retornos_contatos rc
      JOIN public.perfis p ON p.id = rc.cliente_id
      JOIN public.clinicas cl ON cl.id = rc.clinica_id
      JOIN public.agendamentos a ON a.id = rc.agendamento_id
      LEFT JOIN public.servicos s ON s.id = rc.servico_id
      LEFT JOIN public.retornos_config cfg ON cfg.clinica_id = rc.clinica_id
     WHERE rc.id = p_contato;
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_texto := public.fn_retorno_texto(CASE WHEN c.tipo = 'retorno' THEN c.t_ret ELSE c.t_sum END,
                                       c.nome_completo, c.servico_nome, c.nome_comercial, c.data_retorno);
    v_link := '/c/' || c.slug
              || CASE WHEN c.tipo = 'retorno' AND c.servico_id IS NOT NULL
                      THEN '/servico-detalhes?id=' || c.servico_id ELSE '' END;

    IF p_app THEN
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (c.cliente_id, c.clinica_id,
                CASE WHEN c.tipo = 'retorno' THEN 'Hora do retorno' ELSE 'Sentimos sua falta' END,
                v_texto, 'retorno',
                jsonb_build_object('link', v_link, 'url', v_link, 'contatoId', c.id, 'servicoId', c.servico_id,
                                   'clinicaSlug', c.slug, 'tipoRetorno', c.tipo));
    END IF;

    IF p_email AND c.cliente_email IS NOT NULL AND c.cliente_email NOT LIKE '%@importado.invalid' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa', 'retorno_cliente', 'contatoId', c.id));
            v_email := true;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_retorno_enviar: %', SQLERRM;
        END;
        UPDATE public.retornos_contatos SET email = v_email WHERE id = c.id;
    END IF;
    RETURN v_email;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_retorno_enviar(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
