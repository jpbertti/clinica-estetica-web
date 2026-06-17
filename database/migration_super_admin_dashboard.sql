-- ===========================================================================
-- migration_super_admin_dashboard.sql  (idempotente)
-- ---------------------------------------------------------------------------
-- Métricas da PLATAFORMA para o SUPER ADMIN, em uma única chamada:
--   • KPIs: nº de clínicas (total/ativas), clientes, profissionais, admins,
--     MRR (receita recorrente das assinaturas ativas), faturamento (GMV) das
--     clínicas no período, valor em risco (inadimplentes) e quebra por status.
--   • Série dos últimos 12 meses: novas clínicas + faturamento por mês.
--   • Lista de clínicas: assinatura (plano/status/ciclo/vencimento/valor),
--     faturamento no período e contagem de profissionais/clientes.
--
-- SECURITY DEFINER (agrega entre todas as clínicas, ignorando RLS) + guarda
-- explícita is_super_admin(). Pode rodar quantas vezes quiser (CREATE OR REPLACE).
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.super_admin_dashboard(p_desde timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kpis jsonb;
  v_serie jsonb;
  v_clinicas jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  -- ---------- KPIs ----------
  WITH ass AS (
    SELECT a.status,
           COALESCE(ppc.preco_mensal, pa.preco_mensal, 0) AS valor_mensal
    FROM public.assinaturas_clinicas a
    LEFT JOIN public.planos_assinatura pa ON pa.id = a.plano_id
    LEFT JOIN public.planos_precos_ciclo ppc
      ON ppc.plano_id = a.plano_id AND ppc.ciclo = a.ciclo AND ppc.ativo = true
  ),
  fat AS (
    SELECT SUM(v) AS faturamento FROM (
      SELECT COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos
      WHERE pago = true
        AND (p_desde IS NULL OR COALESCE(data_pagamento, criado_em) >= p_desde)
      UNION ALL
      SELECT COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
      WHERE (p_desde IS NULL OR criado_em >= p_desde)
    ) x
  )
  SELECT jsonb_build_object(
    'clinicas_total',      (SELECT count(*) FROM public.clinicas),
    'clinicas_ativas',     (SELECT count(*) FROM public.clinicas WHERE ativo),
    'clientes_total',      (SELECT count(*) FROM public.perfis WHERE tipo = 'cliente'),
    'profissionais_total', (SELECT count(DISTINCT profissional_id) FROM public.profissional_clinicas WHERE papel = 'profissional' AND ativo),
    'admins_total',        (SELECT count(DISTINCT profissional_id) FROM public.profissional_clinicas WHERE papel = 'admin' AND ativo),
    'mrr',                 (SELECT COALESCE(SUM(valor_mensal), 0) FROM ass WHERE status = 'ativa'),
    'inadimplentes_valor', (SELECT COALESCE(SUM(valor_mensal), 0) FROM ass WHERE status = 'inadimplente'),
    'faturamento_periodo', (SELECT COALESCE(faturamento, 0) FROM fat),
    'assinaturas', jsonb_build_object(
      'trial',        (SELECT count(*) FROM ass WHERE status = 'trial'),
      'ativa',        (SELECT count(*) FROM ass WHERE status = 'ativa'),
      'inadimplente', (SELECT count(*) FROM ass WHERE status = 'inadimplente'),
      'cancelada',    (SELECT count(*) FROM ass WHERE status = 'cancelada'),
      'expirada',     (SELECT count(*) FROM ass WHERE status = 'expirada')
    )
  ) INTO v_kpis;

  -- ---------- Série dos últimos 12 meses ----------
  WITH meses AS (
    SELECT date_trunc('month', (now() - (n || ' months')::interval)) AS mes
    FROM generate_series(0, 11) AS n
  ),
  novas AS (
    SELECT date_trunc('month', criado_em) AS mes, count(*) AS novas_clinicas
    FROM public.clinicas GROUP BY 1
  ),
  receita AS (
    SELECT date_trunc('month', d) AS mes, SUM(v) AS faturamento FROM (
      SELECT COALESCE(data_pagamento, criado_em) AS d, COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos WHERE pago = true
      UNION ALL
      SELECT criado_em AS d, COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
    ) y GROUP BY 1
  )
  SELECT jsonb_agg(jsonb_build_object(
    'mes',            to_char(m.mes, 'YYYY-MM'),
    'novas_clinicas', COALESCE(n.novas_clinicas, 0),
    'faturamento',    COALESCE(r.faturamento, 0)
  ) ORDER BY m.mes)
  INTO v_serie
  FROM meses m
  LEFT JOIN novas n   ON n.mes = m.mes
  LEFT JOIN receita r ON r.mes = m.mes;

  -- ---------- Lista de clínicas ----------
  WITH ass AS (
    SELECT a.clinica_id, a.status, a.ciclo, a.trial_ate, a.proximo_vencimento,
           COALESCE(ppc.preco_mensal, pa.preco_mensal, 0) AS valor_mensal,
           pa.nome AS plano_nome
    FROM public.assinaturas_clinicas a
    LEFT JOIN public.planos_assinatura pa ON pa.id = a.plano_id
    LEFT JOIN public.planos_precos_ciclo ppc
      ON ppc.plano_id = a.plano_id AND ppc.ciclo = a.ciclo AND ppc.ativo = true
  ),
  fat AS (
    SELECT clinica_id, SUM(v) AS faturamento FROM (
      SELECT clinica_id, COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos
      WHERE pago = true AND (p_desde IS NULL OR COALESCE(data_pagamento, criado_em) >= p_desde)
      UNION ALL
      SELECT clinica_id, COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
      WHERE (p_desde IS NULL OR criado_em >= p_desde)
    ) x GROUP BY clinica_id
  ),
  profs AS (
    SELECT clinica_id, count(*) FILTER (WHERE papel = 'profissional' AND ativo) AS profissionais
    FROM public.profissional_clinicas GROUP BY clinica_id
  ),
  cli AS (
    SELECT clinica_id, count(DISTINCT cliente_id) AS clientes
    FROM public.agendamentos GROUP BY clinica_id
  )
  SELECT jsonb_agg(jsonb_build_object(
    'id',                 c.id,
    'nome',               c.nome_comercial,
    'ativo',              c.ativo,
    'plano',              ass.plano_nome,
    'status',             ass.status,
    'ciclo',              ass.ciclo,
    'trial_ate',          ass.trial_ate,
    'proximo_vencimento', ass.proximo_vencimento,
    'valor_mensal',       COALESCE(ass.valor_mensal, 0),
    'faturamento',        COALESCE(fat.faturamento, 0),
    'profissionais',      COALESCE(profs.profissionais, 0),
    'clientes',           COALESCE(cli.clientes, 0)
  ) ORDER BY COALESCE(fat.faturamento, 0) DESC, c.nome_comercial)
  INTO v_clinicas
  FROM public.clinicas c
  LEFT JOIN ass   ON ass.clinica_id   = c.id
  LEFT JOIN fat   ON fat.clinica_id   = c.id
  LEFT JOIN profs ON profs.clinica_id = c.id
  LEFT JOIN cli   ON cli.clinica_id   = c.id;

  RETURN jsonb_build_object(
    'kpis',     v_kpis,
    'serie',    COALESCE(v_serie, '[]'::jsonb),
    'clinicas', COALESCE(v_clinicas, '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_dashboard(timestamptz) TO authenticated;
