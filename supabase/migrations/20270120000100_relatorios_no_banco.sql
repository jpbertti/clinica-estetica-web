-- ============================================================================
-- Painel e relatórios somados no banco (auditoria 12/2026, P-01)
-- ----------------------------------------------------------------------------
-- O app buscava as linhas e somava na tela, mas a API devolve no máximo 1.000
-- linhas por consulta. Numa clínica com mais movimento o total saía menor, sem
-- aviso: 1.500 atendimentos de R$ 100 apareciam como R$ 100.000.
--
-- Estas funções fazem a mesma conta de antes sobre todas as linhas e devolvem
-- um JSON pronto. Quem pode ver:
--   - números da clínica: admin da clínica e super admin (as telas já eram só
--     do admin);
--   - números de um profissional: ele mesmo, e o admin.
-- p_fuso é o fuso de quem olha, para o dia e a hora baterem com o período
-- escolhido na tela.
--
-- Teste: supabase/tests/relatorios_no_banco.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('relatorio.sem_permissao', 'Você não tem permissão para ver estes números.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_relatorio_permitido(p_clinica UUID, p_profissional UUID)
RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF public.is_clinic_admin(p_clinica) OR public.is_super_admin()
       OR (p_profissional = auth.uid() AND public.is_clinic_member(p_clinica)) THEN
        RETURN;
    END IF;
    RAISE EXCEPTION '%', public.msg('relatorio.sem_permissao') USING ERRCODE = 'insufficient_privilege';
END;
$$;

-- ── Painel ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.painel_resumo(p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, NULL);
    RETURN (
        SELECT jsonb_build_object(
            'procedimentos', (
                SELECT COALESCE(sum(a.valor_total), 0) FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.pago
                   AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
                   AND a.data_pagamento BETWEEN p_inicio AND p_fim),
            'produtos', (
                SELECT COALESCE(sum(c.valor), 0) FROM public.contas c
                 WHERE c.clinica_id = p_clinica AND c.categoria = 'venda_produto'
                   AND c.data_pagamento BETWEEN p_inicio AND p_fim),
            'clientes', (
                SELECT count(DISTINCT a.cliente_id) FROM public.agendamentos a WHERE a.clinica_id = p_clinica),
            'notas', (
                SELECT jsonb_agg(COALESCE(v.qtd, 0) ORDER BY n)
                  FROM generate_series(1, 5) n
                  LEFT JOIN (SELECT av.nota, count(*) AS qtd FROM public.avaliacoes av
                              WHERE av.clinica_id = p_clinica AND av.criado_em BETWEEN p_inicio AND p_fim
                              GROUP BY 1) v ON v.nota = n)
        ) || (
            SELECT jsonb_build_object(
                'atendimentos', count(*),
                'concluidos', count(*) FILTER (WHERE a.status = 'concluido'),
                'confirmados', count(*) FILTER (WHERE a.status = 'confirmado'),
                'cancelados', count(*) FILTER (WHERE a.status = 'cancelado'),
                'faltas', count(*) FILTER (WHERE a.status IN ('no_show', 'ausente')))
              FROM public.agendamentos a
             WHERE a.clinica_id = p_clinica AND a.data_hora BETWEEN p_inicio AND p_fim
        ) || (
            SELECT jsonb_build_object(
                'lembretes_enviados', count(*) FILTER (WHERE l.status IN ('enviado', 'simulado')),
                'lembretes_nao_enviados', count(*) FILTER (WHERE COALESCE(l.status, '') NOT IN ('enviado', 'simulado')))
              FROM public.lembretes_log l
             WHERE l.clinica_id = p_clinica AND l.criado_em BETWEEN p_inicio AND p_fim
        )
    );
END;
$$;

-- ── Financeiro da clínica ───────────────────────────────────────────────────
-- Conta os quitados e os sinais pagos pelo app ainda sem quitação (só o sinal).
CREATE OR REPLACE FUNCTION public.relatorio_financeiro_clinica(
    p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_fuso TEXT DEFAULT 'America/Sao_Paulo'
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, NULL);
    RETURN (
        WITH linhas AS (
            SELECT COALESCE(a.pago, false) AS quitado,
                   CASE WHEN a.pago THEN COALESCE(a.valor_total, 0) ELSE COALESCE(a.valor_pago, 0) END AS valor,
                   -- O sinal é sempre pelo app; o resto depende de ter passado pelo caixa.
                   CASE WHEN NOT COALESCE(a.pago, false) THEN COALESCE(a.valor_pago, 0)
                        WHEN COALESCE(a.valor_pago, 0) > 0 THEN LEAST(a.valor_pago, COALESCE(a.valor_total, 0))
                        WHEN a.caixa_id IS NOT NULL THEN 0
                        ELSE COALESCE(a.valor_total, 0) END AS online,
                   CASE WHEN a.pago THEN COALESCE(a.desconto_valor, 0) ELSE 0 END AS desconto,
                   CASE WHEN a.pago THEN GREATEST(COALESCE(a.valor_comissao, 0), 0) ELSE 0 END AS comissao,
                   to_char(a.data_pagamento AT TIME ZONE p_fuso, 'YYYY-MM-DD') AS dia,
                   COALESCE(s.nome, 'Outros') AS servico,
                   COALESCE(a.forma_pagamento, 'outros') AS forma,
                   CASE WHEN a.forma_pagamento = 'convenio' THEN NULLIF(a.convenio_nome, '') END AS convenio,
                   COALESCE(p.nome_completo, 'Sem profissional') AS profissional
              FROM public.agendamentos a
              LEFT JOIN public.servicos s ON s.id = a.servico_id
              LEFT JOIN public.perfis p ON p.id = a.profissional_id
             WHERE a.clinica_id = p_clinica
               AND (a.pago OR a.valor_pago > 0)
               AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
               AND a.data_pagamento BETWEEN p_inicio AND p_fim
        )
        SELECT jsonb_build_object(
            'receita', COALESCE(sum(valor), 0),
            'descontos', COALESCE(sum(desconto), 0),
            'atendimentos', count(*),
            'online', COALESCE(sum(online), 0),
            'presencial', COALESCE(sum(valor - online), 0),
            'comissao', COALESCE(sum(comissao), 0),
            'por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', v) ORDER BY dia), '[]')
                          FROM (SELECT dia, sum(valor) v FROM linhas GROUP BY 1) x),
            'por_servico', (SELECT COALESCE(jsonb_object_agg(servico, v), '{}')
                              FROM (SELECT servico, sum(valor) v FROM linhas GROUP BY 1) x),
            'por_forma', (SELECT COALESCE(jsonb_object_agg(forma, v), '{}')
                            FROM (SELECT forma, sum(valor) v FROM linhas GROUP BY 1) x),
            'por_convenio', (SELECT COALESCE(jsonb_object_agg(convenio, v), '{}')
                               FROM (SELECT convenio, sum(valor) v FROM linhas WHERE convenio IS NOT NULL GROUP BY 1) x),
            'por_profissional', (SELECT COALESCE(jsonb_object_agg(profissional, v), '{}')
                                   FROM (SELECT profissional, sum(valor) v FROM linhas GROUP BY 1) x),
            'comissao_por_profissional', (SELECT COALESCE(jsonb_object_agg(profissional, v), '{}')
                                            FROM (SELECT profissional, sum(comissao) v FROM linhas
                                                   WHERE comissao > 0 GROUP BY 1) x))
          FROM linhas
    );
END;
$$;

-- ── Financeiro de um profissional ───────────────────────────────────────────
-- A receita dele é a comissão; o bruto fica ao lado.
CREATE OR REPLACE FUNCTION public.relatorio_financeiro_profissional(
    p_clinica UUID, p_profissional UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_fuso TEXT DEFAULT 'America/Sao_Paulo'
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, p_profissional);
    RETURN (
        WITH linhas AS (
            SELECT COALESCE(a.valor_comissao, 0) AS comissao,
                   COALESCE(a.valor_total, 0) AS bruto,
                   COALESCE(a.desconto_valor, 0) AS desconto,
                   to_char(a.data_pagamento AT TIME ZONE p_fuso, 'YYYY-MM-DD') AS dia,
                   COALESCE(s.nome, 'Outros') AS servico,
                   COALESCE(a.forma_pagamento, 'outros') AS forma,
                   CASE WHEN a.forma_pagamento = 'convenio' THEN NULLIF(a.convenio_nome, '') END AS convenio
              FROM public.agendamentos a
              LEFT JOIN public.servicos s ON s.id = a.servico_id
             WHERE a.clinica_id = p_clinica
               AND a.profissional_id = p_profissional
               AND a.pago
               AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
               AND a.data_pagamento BETWEEN p_inicio AND p_fim
        ),
        dias AS (SELECT dia, sum(comissao) c, sum(bruto) b FROM linhas GROUP BY 1),
        servicos AS (SELECT servico, sum(comissao) c, sum(bruto) b FROM linhas GROUP BY 1),
        formas AS (SELECT forma, sum(comissao) c, sum(bruto) b FROM linhas GROUP BY 1),
        convenios AS (SELECT convenio, sum(comissao) c, sum(bruto) b FROM linhas WHERE convenio IS NOT NULL GROUP BY 1)
        SELECT jsonb_build_object(
            'receita', COALESCE(sum(comissao), 0),
            'bruto', COALESCE(sum(bruto), 0),
            'descontos', COALESCE(sum(desconto), 0),
            'atendimentos', count(*),
            'por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', c) ORDER BY dia), '[]') FROM dias),
            'bruto_por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', b) ORDER BY dia), '[]') FROM dias),
            'por_servico', (SELECT COALESCE(jsonb_object_agg(servico, c), '{}') FROM servicos),
            'bruto_por_servico', (SELECT COALESCE(jsonb_object_agg(servico, b), '{}') FROM servicos),
            'por_forma', (SELECT COALESCE(jsonb_object_agg(forma, c), '{}') FROM formas),
            'bruto_por_forma', (SELECT COALESCE(jsonb_object_agg(forma, b), '{}') FROM formas),
            'por_convenio', (SELECT COALESCE(jsonb_object_agg(convenio, c), '{}') FROM convenios),
            'bruto_por_convenio', (SELECT COALESCE(jsonb_object_agg(convenio, b), '{}') FROM convenios))
          FROM linhas
    );
END;
$$;

-- ── Operacional: status, dias e horários de pico ────────────────────────────
-- p_profissional NULL: a clínica toda, e a receita do pico é o valor cobrado.
-- Com profissional, a receita do pico é a comissão dele.
CREATE OR REPLACE FUNCTION public.relatorio_operacional(
    p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ,
    p_profissional UUID DEFAULT NULL, p_fuso TEXT DEFAULT 'America/Sao_Paulo'
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, p_profissional);
    RETURN (
        WITH linhas AS (
            SELECT a.status, a.data_hora AT TIME ZONE p_fuso AS quando,
                   CASE WHEN a.status = 'concluido' AND a.pago
                        THEN COALESCE(CASE WHEN p_profissional IS NULL THEN a.valor_total ELSE a.valor_comissao END, 0)
                        ELSE 0 END AS receita
              FROM public.agendamentos a
             WHERE a.clinica_id = p_clinica
               AND (p_profissional IS NULL OR a.profissional_id = p_profissional)
               AND a.data_hora BETWEEN p_inicio AND p_fim
        )
        SELECT jsonb_build_object(
            'total', count(*),
            'concluidos', count(*) FILTER (WHERE status = 'concluido'),
            'cancelados', count(*) FILTER (WHERE status = 'cancelado'),
            'ausentes', count(*) FILTER (WHERE status IN ('no_show', 'ausente')),
            'por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', n) ORDER BY dia), '[]')
                          FROM (SELECT to_char(quando, 'YYYY-MM-DD') dia, count(*) n FROM linhas GROUP BY 1) x),
            'por_hora', (SELECT COALESCE(jsonb_agg(jsonb_build_object('hour', h, 'count', n, 'revenue', r) ORDER BY h), '[]')
                           FROM (SELECT extract(hour FROM quando)::int h, count(*) n, sum(receita) r
                                   FROM linhas WHERE status <> 'cancelado' GROUP BY 1) x),
            -- 0 é domingo, como no app.
            'por_semana', (SELECT COALESCE(jsonb_agg(jsonb_build_object('weekday', d, 'count', n, 'revenue', r) ORDER BY d), '[]')
                             FROM (SELECT extract(dow FROM quando)::int d, count(*) n, sum(receita) r
                                     FROM linhas WHERE status <> 'cancelado' GROUP BY 1) x))
          FROM linhas
    );
END;
$$;

-- ── Clientes ────────────────────────────────────────────────────────────────
-- Cliente da clínica é quem já teve agendamento nela. Novo: o primeiro foi
-- marcado no período. Recorrente: dois ou mais atendimentos concluídos.
CREATE OR REPLACE FUNCTION public.relatorio_clientes(
    p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_fuso TEXT DEFAULT 'America/Sao_Paulo'
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, NULL);
    RETURN (
        WITH base AS (
            SELECT a.cliente_id, min(a.criado_em) AS primeiro,
                   count(*) FILTER (WHERE a.status = 'concluido') AS concluidos
              FROM public.agendamentos a
             WHERE a.clinica_id = p_clinica
             GROUP BY 1
        )
        SELECT jsonb_build_object(
            'total', count(*),
            'novos', count(*) FILTER (WHERE primeiro BETWEEN p_inicio AND p_fim),
            'recorrentes', count(*) FILTER (WHERE concluidos >= 2),
            'novos_por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', n) ORDER BY dia), '[]')
                                FROM (SELECT to_char(primeiro AT TIME ZONE p_fuso, 'YYYY-MM-DD') dia, count(*) n
                                        FROM base WHERE primeiro BETWEEN p_inicio AND p_fim GROUP BY 1) x))
          FROM base
    );
END;
$$;

-- ── Vendas por serviço e por produto ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.relatorio_vendas_servicos(
    p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_profissional UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, p_profissional);
    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'qtd', x.qtd,
                                                     'receita', x.receita, 'comissao', x.comissao)), '[]')
          FROM (SELECT a.servico_id AS id, COALESCE(min(s.nome), 'Outros') AS nome, count(*) AS qtd,
                       COALESCE(sum(a.valor_total), 0) AS receita, COALESCE(sum(a.valor_comissao), 0) AS comissao
                  FROM public.agendamentos a
                  LEFT JOIN public.servicos s ON s.id = a.servico_id
                 WHERE a.clinica_id = p_clinica
                   AND (p_profissional IS NULL OR a.profissional_id = p_profissional)
                   AND a.pago
                   AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
                   AND a.data_pagamento BETWEEN p_inicio AND p_fim
                 GROUP BY 1) x
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.relatorio_vendas_produtos(
    p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_profissional UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, p_profissional);
    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'qtd', x.qtd,
                                                     'receita', x.receita, 'comissao', x.comissao)), '[]')
          FROM (SELECT v.produto_id AS id, COALESCE(min(p.nome), 'Outros') AS nome, COALESCE(sum(v.quantidade), 0) AS qtd,
                       COALESCE(sum(v.valor_total), 0) AS receita,
                       COALESCE(sum(COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)), 0) AS comissao
                  FROM public.vendas_produtos v
                  LEFT JOIN public.produtos p ON p.id = v.produto_id
                 WHERE v.clinica_id = p_clinica
                   AND (p_profissional IS NULL OR v.profissional_id = p_profissional)
                   AND v.criado_em BETWEEN p_inicio AND p_fim
                 GROUP BY 1) x
    );
END;
$$;

-- ── Comissão por profissional e faixa de % ──────────────────────────────────
-- Cada registro guarda a comissão da época. O % efetivo (comissão ÷ valor, uma
-- casa) separa as faixas, e cada faixa sai com o seu intervalo de datas.
CREATE OR REPLACE FUNCTION public.relatorio_linhas_comissao(
    p_clinica UUID, p_origem TEXT, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ, p_fuso TEXT DEFAULT 'America/Sao_Paulo'
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, NULL);
    RETURN (
        WITH registros AS (
            SELECT a.profissional_id AS prof, COALESCE(a.valor_total, 0) AS valor, COALESCE(a.valor_comissao, 0) AS comissao,
                   a.data_pagamento AS quando, 1 AS qtd
              FROM public.agendamentos a
             WHERE p_origem = 'atendimentos'
               AND a.clinica_id = p_clinica AND a.pago
               AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
               AND a.data_pagamento BETWEEN p_inicio AND p_fim
            UNION ALL
            SELECT v.profissional_id, COALESCE(v.valor_total, 0), COALESCE(v.valor_comissao_bruta, 0),
                   v.criado_em, COALESCE(v.quantidade, 1)
              FROM public.vendas_produtos v
             WHERE p_origem = 'produtos'
               AND v.clinica_id = p_clinica AND v.profissional_id IS NOT NULL
               AND v.criado_em BETWEEN p_inicio AND p_fim
        )
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'profissional_id', x.prof, 'profissional', x.nome, 'percentual', x.pct, 'qtd', x.qtd,
                   'faturamento', x.valor, 'comissao', x.comissao, 'inicio', x.ini, 'fim', x.fim)), '[]')
          FROM (SELECT r.prof, COALESCE(min(p.nome_completo), 'Sem profissional') AS nome,
                       CASE WHEN r.valor > 0 THEN round(r.comissao / r.valor * 100, 1) ELSE 0 END AS pct,
                       sum(r.qtd) AS qtd, sum(r.valor) AS valor, sum(r.comissao) AS comissao,
                       to_char(min(r.quando) AT TIME ZONE p_fuso, 'YYYY-MM-DD') AS ini,
                       to_char(max(r.quando) AT TIME ZONE p_fuso, 'YYYY-MM-DD') AS fim
                  FROM registros r
                  LEFT JOIN public.perfis p ON p.id = r.prof
                 GROUP BY 1, 3) x
    );
END;
$$;

-- As outras tabelas já têm índice por clínica e data.
CREATE INDEX IF NOT EXISTS idx_vendas_clinica_criado
    ON public.vendas_produtos (clinica_id, criado_em);

REVOKE ALL ON FUNCTION public.fn_relatorio_permitido(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.painel_resumo(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_financeiro_clinica(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_financeiro_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_operacional(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_clientes(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_vendas_servicos(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_vendas_produtos(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relatorio_linhas_comissao(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.painel_resumo(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_financeiro_clinica(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_financeiro_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_operacional(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_clientes(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_vendas_servicos(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_vendas_produtos(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.relatorio_linhas_comissao(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;
