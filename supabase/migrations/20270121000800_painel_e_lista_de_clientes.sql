-- ============================================================================
-- Auditoria de dezembro: P-24 (último atendimento) e P-19 (consultas do painel)
-- ----------------------------------------------------------------------------
-- P-24  "Último atendimento" usava a maior data, com horários futuros e cancelados.
--       Agora é o último concluído, e o próximo marcado vem à parte.
-- P-19  Os primeiros passos do painel baixavam a lista de serviços, a equipe e mais três
--       tabelas só para saber se havia algo nelas. Vira uma consulta.
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('clientes.sem_permissao', 'Você não tem permissão para ver os clientes desta clínica.'),
    ('super.clientes_sem_permissao', 'Só o super admin vê a lista geral de clientes.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- O retorno ganhou uma coluna: o Postgres pede para apagar e criar de novo.
DROP FUNCTION IF EXISTS public.listar_clientes_clinica(UUID);
CREATE OR REPLACE FUNCTION public.listar_clientes_clinica(p_clinica UUID)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT, cargo TEXT,
               avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ,
               ultimo_agendamento TIMESTAMPTZ, tem_concluido BOOLEAN, proximo_agendamento TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('clientes.sem_permissao') USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH ag AS (
        SELECT a.cliente_id,
               max(a.data_hora) FILTER (WHERE a.status = 'concluido') AS ultimo,
               min(a.data_hora) FILTER (WHERE a.status IN ('pendente', 'confirmado') AND a.data_hora >= now()) AS proximo
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id IS NOT NULL
         GROUP BY a.cliente_id
    )
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.cargo, p.avatar_url,
           p.ativo, p.criado_em, ag.ultimo, ag.ultimo IS NOT NULL, ag.proximo
      FROM public.clinica_clientes cc
      JOIN public.perfis p ON p.id = cc.cliente_id
      LEFT JOIN ag ON ag.cliente_id = cc.cliente_id
     WHERE cc.clinica_id = p_clinica AND p.tipo = 'cliente'
     ORDER BY p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_clinica(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.super_admin_clientes(p_busca text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_busca  text := NULLIF(btrim(p_busca), '');
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION '%', public.msg('super.clientes_sem_permissao') USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.criado_em DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      p.id,
      p.nome_completo,
      p.email,
      p.telefone,
      p.cpf,
      p.ativo,
      p.avatar_url,
      p.criado_em,
      p.ultimo_login,
      COALESCE(ag.total, 0)    AS total_agendamentos,
      COALESCE(ag.clinicas, 0) AS clinicas_distintas,
      ag.ultimo                AS ultimo_agendamento,
      COALESCE(ag.gasto, 0)    AS total_gasto
    FROM public.perfis p
    LEFT JOIN LATERAL (
      SELECT
        count(*)                                              AS total,
        count(DISTINCT a.clinica_id)                          AS clinicas,
        max(a.data_hora) FILTER (WHERE a.status = 'concluido') AS ultimo,
        COALESCE(sum(a.valor_pago) FILTER (WHERE a.pago), 0)  AS gasto
      FROM public.agendamentos a
      WHERE a.cliente_id = p.id
    ) ag ON true
    WHERE p.tipo = 'cliente'
      AND (
        v_busca IS NULL
        OR p.nome_completo ILIKE '%' || v_busca || '%'
        OR p.email         ILIKE '%' || v_busca || '%'
        OR p.telefone      ILIKE '%' || v_busca || '%'
        OR p.cpf           ILIKE '%' || v_busca || '%'
      )
  ) c;

  RETURN v_result;
END;
$$;

-- Sem SECURITY DEFINER: cada pessoa só enxerga o que as regras das tabelas já deixam.
CREATE OR REPLACE FUNCTION public.clinica_primeiros_passos(p_clinica UUID)
RETURNS JSONB
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'servico',      EXISTS (SELECT 1 FROM public.servicos WHERE clinica_id = p_clinica AND ativo),
        'profissional', EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                                  JOIN public.perfis p ON p.id = pc.profissional_id
                                 WHERE pc.clinica_id = p_clinica AND pc.ativo AND pc.papel = 'profissional'),
        'horario',      EXISTS (SELECT 1 FROM public.horarios_clinica WHERE clinica_id = p_clinica),
        'pagamento',    EXISTS (SELECT 1 FROM public.pagamentos_config WHERE clinica_id = p_clinica AND ativo),
        'identidade',   EXISTS (SELECT 1 FROM public.configuracoes_clinica WHERE clinica_id = p_clinica AND COALESCE(logo_url, '') <> '')
    );
$$;
REVOKE ALL ON FUNCTION public.clinica_primeiros_passos(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clinica_primeiros_passos(UUID) TO authenticated, service_role;
