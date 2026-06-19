-- ============================================================================
-- Migration: RPC super_admin_clientes  (aba "Clientes" do super admin)
-- ----------------------------------------------------------------------------
-- Lista TODOS os clientes (perfis.tipo = 'cliente') cadastrados na plataforma,
-- com dados de cadastro + agregados de uso (agendamentos, clínicas que
-- frequentou, último agendamento, total gasto).
--
-- Clientes são GLOBAIS (perfis sem clinica_id); por isso a agregação cruza
-- `agendamentos`. SECURITY DEFINER + guarda is_super_admin() para agregar com
-- segurança através das clínicas (ignora RLS, mas só o super admin chama).
--
-- Idempotente.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.super_admin_clientes(p_busca text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_busca  text := NULLIF(btrim(p_busca), '');
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden';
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
        max(a.data_hora)                                      AS ultimo,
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

GRANT EXECUTE ON FUNCTION public.super_admin_clientes(text) TO authenticated;
