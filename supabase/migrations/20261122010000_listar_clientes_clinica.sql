-- Lista de clientes da clínica com as estatísticas já calculadas no banco.
-- Antes o app baixava TODOS os agendamentos da clínica para descobrir o último
-- atendimento de cada cliente; acima de 1.000 agendamentos o PostgREST corta a
-- resposta e clientes sumiam da lista. Aqui vem uma linha por cliente.
CREATE OR REPLACE FUNCTION public.listar_clientes_clinica(p_clinica UUID)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT, cargo TEXT,
               avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ,
               ultimo_agendamento TIMESTAMPTZ, tem_concluido BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH ag AS (
        SELECT a.cliente_id,
               max(a.data_hora)                 AS ultimo,
               bool_or(a.status = 'concluido')  AS concluido
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id IS NOT NULL
         GROUP BY a.cliente_id
    )
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.cargo, p.avatar_url,
           p.ativo, p.criado_em, ag.ultimo, COALESCE(ag.concluido, false)
      FROM ag
      JOIN public.perfis p ON p.id = ag.cliente_id
     WHERE p.tipo = 'cliente'
     ORDER BY p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_clinica(UUID) TO authenticated, service_role;
