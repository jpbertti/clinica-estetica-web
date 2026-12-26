-- ============================================================================
-- Dinheiro e cancelamento (teste de uso real: T-33, T-34, T-35, T-38, T-39, T-67)
-- ----------------------------------------------------------------------------
-- T-33: as taxas de cartão e Pix eram salvas e nenhuma conta usava. Agora cada
--       recebimento no balcão grava a taxa do dia (contas.taxa_pagamento) e o
--       Resultado do mês desconta. Lançamentos antigos ficam sem taxa.
-- T-34: Painel, Relatórios e Resultado somavam de lugares diferentes. Agora os
--       três somam as entradas pagas de contas; o estorno aparece separado.
-- T-35: a margem por procedimento separa o recebido do que falta receber.
-- T-38: a equipe diz se vai devolver ao cancelar um atendimento pago, e registra
--       a devolução do que entrou no balcão.
-- T-39: atendimento cancelado que já teve o dinheiro devolvido não volta a valer.
-- T-67: a sangria lançada por engano pode ser desfeita com o caixa aberto.
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('agendamento.ja_cancelado', 'Este atendimento já está cancelado. Atualize a tela.'),
    ('agendamento.ja_devolvido', 'O pagamento deste atendimento já foi devolvido. Marque um novo agendamento.'),
    ('agendamento.sem_devolucao', 'Este atendimento não tem valor a devolver.'),
    ('agendamento.devolucao_online', 'Este valor foi pago online. Devolva pelo Asaas: o aviso sai sozinho.'),
    ('caixa.sangria_nao_encontrada', 'Sangria não encontrada neste caixa. Atualize a tela.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- T-33: taxa de cada recebimento
-- ----------------------------------------------------------------------------
ALTER TABLE public.contas ADD COLUMN IF NOT EXISTS taxa_pagamento NUMERIC(10, 2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.contas.taxa_pagamento IS
    'Quanto a maquininha ou o banco desconta deste recebimento, pela taxa da clínica no dia. Só o banco grava.';

CREATE OR REPLACE FUNCTION public.fn_conta_taxa_pagamento()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pct      NUMERIC;
    v_parcelas INT;
BEGIN
    -- Pagamento desfeito depois do caixa fechado: a taxa dele também sai.
    IF NEW.categoria = 'estorno' AND NEW.metadata ->> 'origem' = 'nao_pago' THEN
        NEW.taxa_pagamento := COALESCE((SELECT -c.taxa_pagamento FROM public.contas c
                                         WHERE c.id = (NEW.metadata ->> 'conta_id')::uuid
                                           AND c.clinica_id = NEW.clinica_id), 0);
        RETURN NEW;
    END IF;
    -- O que entra pelo Asaas tem a tarifa do Asaas, não a da maquininha.
    IF NEW.tipo_conta <> 'receber' OR NEW.forma_pagamento IS NULL
       OR NEW.forma_pagamento NOT IN ('pix', 'cartao_debito', 'cartao_credito')
       OR public.fn_pagamento_pelo_gateway()
       OR NEW.metadata ->> 'transacao_id' IS NOT NULL
       OR NEW.metadata ->> 'fase' = 'sinal' THEN
        NEW.taxa_pagamento := 0;
        RETURN NEW;
    END IF;

    IF NEW.forma_pagamento = 'cartao_credito' THEN
        v_parcelas := CASE NEW.categoria
            WHEN 'procedimento'  THEN (SELECT a.parcelas FROM public.agendamentos a
                                        WHERE a.id = (NEW.metadata ->> 'agendamento_id')::uuid)
            WHEN 'pacote'        THEN (SELECT p.parcelas FROM public.pacotes_contratados p
                                        WHERE p.id = (NEW.metadata ->> 'pacote_contratado_id')::uuid)
            WHEN 'venda_produto' THEN (SELECT v.parcelas FROM public.vendas_produtos v
                                        WHERE v.id = (NEW.metadata ->> 'venda_id')::uuid)
        END;
    END IF;
    SELECT CASE NEW.forma_pagamento
               WHEN 'pix' THEN c.taxa_pix
               WHEN 'cartao_debito' THEN c.taxa_debito
               ELSE CASE WHEN COALESCE(v_parcelas, 1) > 1 THEN c.taxa_credito_parcelado ELSE c.taxa_credito END
           END
      INTO v_pct
      FROM public.configuracoes_clinica c
     WHERE c.clinica_id = NEW.clinica_id;
    NEW.taxa_pagamento := round(NEW.valor * LEAST(GREATEST(COALESCE(v_pct, 0), 0), 100) / 100, 2);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_conta_taxa_pagamento() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_conta_taxa_pagamento ON public.contas;
CREATE TRIGGER trg_conta_taxa_pagamento
    BEFORE INSERT OR UPDATE OF valor, forma_pagamento, taxa_pagamento ON public.contas
    FOR EACH ROW EXECUTE FUNCTION public.fn_conta_taxa_pagamento();

-- Corpo da 20270115000000 com a linha 'taxas_pagamento'.
CREATE OR REPLACE FUNCTION public.financeiro_resultado(p_clinica uuid, p_mes date)
RETURNS TABLE(chave text, mes numeric, anterior numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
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
           AND NOT (c.despesa AND c.categoria = 'comissao')
           AND c.insumo_lote_id IS NULL
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    -- Taxas da maquininha e do Pix, gravadas em cada recebimento (T-33).
    taxas AS (
        SELECT (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual, c.taxa_pagamento AS taxa
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.taxa_pagamento <> 0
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
    consumo AS (
        SELECT (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual, ic.custo
          FROM public.insumo_consumos ic
          JOIN public.agendamentos a ON a.id = ic.agendamento_id
         WHERE ic.clinica_id = p_clinica
           AND ic.custo <> 0
           AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    perdas AS (
        SELECT (m.criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               -(m.quantidade * m.custo_unitario) AS custo
          FROM public.insumo_movimentos m
         WHERE m.clinica_id = p_clinica
           AND m.tipo = 'ajuste'
           AND (m.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    linhas AS (
        SELECT k, atual, valor AS v FROM lanc
        UNION ALL SELECT 'taxas_pagamento', atual, taxa FROM taxas
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
        UNION ALL SELECT 'custo_insumos', atual, custo FROM consumo
        UNION ALL SELECT 'perdas_insumos', atual, round(custo, 2) FROM perdas
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'taxas_pagamento', 'custo_produtos', 'custo_insumos', 'perdas_insumos', 'comissoes',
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

-- ----------------------------------------------------------------------------
-- T-34: uma única conta de faturamento
-- ----------------------------------------------------------------------------
-- As entradas pagas do período, com o tipo de cada uma. É a mesma base da
-- Receita bruta do Resultado. O atendimento só é lido onde o servidor gravou.
CREATE OR REPLACE FUNCTION public.fn_entradas_pagas(p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS TABLE (
    tipo TEXT, valor NUMERIC, forma TEXT, pago_em TIMESTAMPTZ, no_caixa BOOLEAN,
    agendamento_id UUID, profissional_id UUID
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE c.categoria WHEN 'procedimento' THEN 'servicos' WHEN 'pacote' THEN 'pacotes'
                            WHEN 'venda_produto' THEN 'produtos' ELSE 'outras' END,
           c.valor, COALESCE(c.forma_pagamento, 'outros'), c.data_pagamento, c.caixa_id IS NOT NULL,
           CASE WHEN c.categoria = 'procedimento' THEN (c.metadata ->> 'agendamento_id')::uuid END,
           c.profissional_id
      FROM public.contas c
     WHERE c.clinica_id = p_clinica
       AND c.tipo_conta = 'receber'
       AND c.status_pagamento = 'pago'
       AND c.data_pagamento BETWEEN p_inicio AND p_fim;
$$;
REVOKE ALL ON FUNCTION public.fn_entradas_pagas(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_estornos_pagos(p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(sum(c.valor), 0)
      FROM public.contas c
     WHERE c.clinica_id = p_clinica
       AND c.tipo_conta = 'pagar'
       AND c.categoria = 'estorno'
       AND c.status_pagamento = 'pago'
       AND c.data_pagamento BETWEEN p_inicio AND p_fim;
$$;
REVOKE ALL ON FUNCTION public.fn_estornos_pagos(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.painel_resumo(p_clinica UUID, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_relatorio_permitido(p_clinica, NULL);
    RETURN (
        SELECT jsonb_build_object(
            'procedimentos', (SELECT COALESCE(sum(e.valor), 0) FROM public.fn_entradas_pagas(p_clinica, p_inicio, p_fim) e WHERE e.tipo = 'servicos'),
            'produtos', (SELECT COALESCE(sum(e.valor), 0) FROM public.fn_entradas_pagas(p_clinica, p_inicio, p_fim) e WHERE e.tipo = 'produtos'),
            'pacotes', (SELECT COALESCE(sum(e.valor), 0) FROM public.fn_entradas_pagas(p_clinica, p_inicio, p_fim) e WHERE e.tipo = 'pacotes'),
            'outras', (SELECT COALESCE(sum(e.valor), 0) FROM public.fn_entradas_pagas(p_clinica, p_inicio, p_fim) e WHERE e.tipo = 'outras'),
            'estornos', public.fn_estornos_pagos(p_clinica, p_inicio, p_fim),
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

-- Faturamento: tudo o que entrou, por tipo. Desconto e comissão continuam vindo
-- dos atendimentos pagos no período. 'atendimentos' conta os que tiveram dinheiro.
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
            SELECT e.tipo, e.valor, e.forma, e.no_caixa, e.agendamento_id,
                   to_char(e.pago_em AT TIME ZONE p_fuso, 'YYYY-MM-DD') AS dia,
                   CASE WHEN e.tipo = 'servicos' THEN COALESCE(s.nome, 'Outros') END AS servico,
                   CASE WHEN e.forma = 'convenio' THEN NULLIF(a.convenio_nome, '') END AS convenio,
                   COALESCE(p.nome_completo, 'Sem profissional') AS profissional
              FROM public.fn_entradas_pagas(p_clinica, p_inicio, p_fim) e
              LEFT JOIN public.agendamentos a ON a.id = e.agendamento_id AND a.clinica_id = p_clinica
              LEFT JOIN public.servicos s ON s.id = a.servico_id
              LEFT JOIN public.perfis p ON p.id = COALESCE(a.profissional_id, e.profissional_id)
        ),
        quitados AS (
            SELECT COALESCE(a.desconto_valor, 0) AS desconto,
                   GREATEST(COALESCE(a.valor_comissao, 0), 0) AS comissao,
                   COALESCE(p.nome_completo, 'Sem profissional') AS profissional
              FROM public.agendamentos a
              LEFT JOIN public.perfis p ON p.id = a.profissional_id
             WHERE a.clinica_id = p_clinica
               AND a.pago
               AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
               AND a.data_pagamento BETWEEN p_inicio AND p_fim
        )
        SELECT jsonb_build_object(
            'receita', COALESCE(sum(valor), 0),
            'por_tipo', jsonb_build_object(
                'servicos', COALESCE(sum(valor) FILTER (WHERE tipo = 'servicos'), 0),
                'pacotes', COALESCE(sum(valor) FILTER (WHERE tipo = 'pacotes'), 0),
                'produtos', COALESCE(sum(valor) FILTER (WHERE tipo = 'produtos'), 0),
                'outras', COALESCE(sum(valor) FILTER (WHERE tipo = 'outras'), 0)),
            'estornos', public.fn_estornos_pagos(p_clinica, p_inicio, p_fim),
            'descontos', (SELECT COALESCE(sum(desconto), 0) FROM quitados),
            'atendimentos', count(DISTINCT agendamento_id),
            'online', COALESCE(sum(valor) FILTER (WHERE NOT no_caixa), 0),
            'presencial', COALESCE(sum(valor) FILTER (WHERE no_caixa), 0),
            'comissao', (SELECT COALESCE(sum(comissao), 0) FROM quitados),
            'por_dia', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', dia, 'value', v) ORDER BY dia), '[]')
                          FROM (SELECT dia, sum(valor) v FROM linhas GROUP BY 1) x),
            'por_servico', (SELECT COALESCE(jsonb_object_agg(servico, v), '{}')
                              FROM (SELECT servico, sum(valor) v FROM linhas WHERE servico IS NOT NULL GROUP BY 1) x),
            'por_forma', (SELECT COALESCE(jsonb_object_agg(forma, v), '{}')
                            FROM (SELECT forma, sum(valor) v FROM linhas GROUP BY 1) x),
            'por_convenio', (SELECT COALESCE(jsonb_object_agg(convenio, v), '{}')
                               FROM (SELECT convenio, sum(valor) v FROM linhas WHERE convenio IS NOT NULL GROUP BY 1) x),
            'por_profissional', (SELECT COALESCE(jsonb_object_agg(profissional, v), '{}')
                                   FROM (SELECT profissional, sum(valor) v FROM linhas GROUP BY 1) x),
            'comissao_por_profissional', (SELECT COALESCE(jsonb_object_agg(profissional, v), '{}')
                                            FROM (SELECT profissional, sum(comissao) v FROM quitados
                                                   WHERE comissao > 0 GROUP BY 1) x))
          FROM linhas
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- T-35: margem com o recebido e o que falta receber
-- ----------------------------------------------------------------------------
-- A margem continua sobre o valor dos atendimentos concluídos. 'recebido' é o
-- que já foi pago deles (o sinal conta); o resto está a receber.
DROP FUNCTION IF EXISTS public.margem_procedimentos(UUID, DATE, DATE);
CREATE FUNCTION public.margem_procedimentos(p_clinica UUID, p_de DATE, p_ate DATE)
RETURNS TABLE (
    servico_id UUID, servico_nome TEXT, atendimentos INT, receita NUMERIC, custo_insumos NUMERIC, comissao NUMERIC,
    recebido NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_de IS NULL OR p_ate IS NULL OR p_ate < p_de OR p_ate - p_de > 366 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    RETURN QUERY
    SELECT a.servico_id, max(s.nome)::TEXT, count(*)::INT,
           COALESCE(sum(a.valor_total), 0)::NUMERIC,
           COALESCE(sum(ic.custo), 0)::NUMERIC,
           COALESCE(sum(a.valor_comissao), 0)::NUMERIC,
           COALESCE(sum(CASE WHEN a.pago THEN COALESCE(a.valor_total, 0)
                             ELSE LEAST(COALESCE(a.valor_pago, 0), COALESCE(a.valor_total, 0)) END), 0)::NUMERIC
      FROM public.agendamentos a
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.insumo_consumos ic ON ic.agendamento_id = a.id
     WHERE a.clinica_id = p_clinica
       AND a.status = 'concluido'
       AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate
     GROUP BY a.servico_id
     ORDER BY 4 DESC, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.margem_procedimentos(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.margem_procedimentos(UUID, DATE, DATE) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- T-38 e T-39: devolução do atendimento cancelado
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS reembolsado_em TIMESTAMPTZ;
COMMENT ON COLUMN public.agendamentos.reembolsado_em IS
    'Quando a clínica registrou a devolução deste atendimento cancelado. Só registrar_reembolso_agendamento grava.';

-- Corpo da 20270126000000 com a devolução.
CREATE OR REPLACE FUNCTION public.fn_regras_status_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_requisicao_do_app() THEN
        NEW.motivo_cancelamento := CASE WHEN TG_OP = 'UPDATE' THEN OLD.motivo_cancelamento END;
        NEW.reembolsado_em := CASE WHEN TG_OP = 'UPDATE' THEN OLD.reembolsado_em END;
    END IF;
    IF NEW.status IS DISTINCT FROM 'cancelado' THEN
        NEW.motivo_cancelamento := NULL;
    END IF;

    -- Cancelado que volta a valer: o pagamento continua sendo dele, então não há
    -- mais o que devolver. Se o dinheiro já voltou para a cliente, é um novo.
    IF TG_OP = 'UPDATE' AND OLD.status = 'cancelado' AND NEW.status IS DISTINCT FROM 'cancelado' THEN
        IF OLD.reembolsado_em IS NOT NULL THEN
            RAISE EXCEPTION '%', public.msg('agendamento.ja_devolvido') USING ERRCODE = 'check_violation';
        END IF;
        -- O valor pago a mais (dois pagamentos online) continua a devolver.
        NEW.reembolso_pendente := EXISTS (
            SELECT 1 FROM public.pagamentos_transacoes t
             WHERE t.agendamento_id = NEW.id AND t.status = 'confirmado'
               AND (t.aplicacao ->> 'devolver')::numeric > 0);
    END IF;

    -- Vale para quem está logado, também por dentro de receber_atendimento e afins.
    IF auth.uid() IS NOT NULL AND NEW.status IN ('concluido', 'ausente', 'no_show')
       AND (NEW.data_hora AT TIME ZONE 'America/Sao_Paulo')::DATE > public.fn_hoje_sp()
       AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status
            OR NEW.data_hora IS DISTINCT FROM OLD.data_hora) THEN
        RAISE EXCEPTION '%', public.msg('agendamento.dia_nao_chegou') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- A equipe cancela e diz se devolve o que a cliente já pagou. Sessão de pacote
-- não tem pagamento próprio: a devolução é do pacote.
CREATE OR REPLACE FUNCTION public.cancelar_pela_equipe(p_agendamento UUID, p_devolver BOOLEAN DEFAULT true)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND OR NOT (public.is_clinic_member(a.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF a.status = 'cancelado' THEN
        RAISE EXCEPTION '%', public.msg('agendamento.ja_cancelado') USING ERRCODE = 'check_violation';
    END IF;
    v_reembolso := COALESCE(a.reembolso_pendente, false)
                   OR (COALESCE(p_devolver, true) AND a.pacote_contratado_id IS NULL
                       AND public.fn_falta_pago_antes(a) > 0);
    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_reembolso
     WHERE id = a.id;
    RETURN jsonb_build_object('status', 'cancelado', 'reembolso_pendente', v_reembolso);
END;
$$;
REVOKE ALL ON FUNCTION public.cancelar_pela_equipe(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_pela_equipe(UUID, BOOLEAN) TO authenticated;

-- A clínica já devolveu o que entrou no balcão: a saída vai para o caixa aberto.
-- O que foi pago online volta pelo Asaas, que avisa sozinho. Com taxa de
-- cancelamento, só a parte a devolver. Devolve o valor lançado.
CREATE OR REPLACE FUNCTION public.registrar_reembolso_agendamento(p_agendamento UUID)
RETURNS NUMERIC
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a          public.agendamentos;
    v_conta    UUID;
    v_caixa    UUID;
    v_balcao   NUMERIC;
    v_devolver NUMERIC;
    v_valor    NUMERIC;
    v_online   BOOLEAN;
    v_texto    TEXT;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND OR NOT public.has_permissao(a.clinica_id, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('pagamento.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF a.status <> 'cancelado' OR NOT COALESCE(a.reembolso_pendente, false) OR a.pacote_contratado_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('agendamento.sem_devolucao') USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(sum(CASE WHEN c.categoria = 'estorno' THEN -c.valor ELSE c.valor END), 0)
      INTO v_balcao
      FROM public.contas c
     WHERE c.clinica_id = a.clinica_id AND c.categoria IN ('procedimento', 'estorno')
       AND (c.metadata ->> 'agendamento_id') = a.id::text;
    v_devolver := COALESCE((SELECT o.devolver FROM public.faltas_ocorrencias o
                             WHERE o.agendamento_id = a.id AND o.tipo = 'cancelamento_tardio'), v_balcao);
    v_balcao := GREATEST(v_balcao - COALESCE(a.valor_pago_online, 0), 0);
    v_valor  := LEAST(v_balcao, v_devolver);
    v_online := COALESCE(a.valor_pago_online, 0) > 0 AND v_devolver > v_valor;
    IF v_valor <= 0 AND v_online THEN
        RAISE EXCEPTION '%', public.msg('agendamento.devolucao_online') USING ERRCODE = 'check_violation';
    END IF;

    IF v_valor > 0 THEN
        SELECT id INTO v_caixa FROM public.caixas
         WHERE clinica_id = a.clinica_id AND status = 'aberto' LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('pagamento.caixa_fechado') USING ERRCODE = 'check_violation';
        END IF;
        SELECT c.id INTO v_conta FROM public.contas c
         WHERE c.clinica_id = a.clinica_id AND c.categoria = 'procedimento'
           AND (c.metadata ->> 'agendamento_id') = a.id::text
           AND (c.metadata ->> 'fase') IS DISTINCT FROM 'sinal'
         ORDER BY c.criado_em DESC, c.id LIMIT 1;
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento, cliente_id, criado_por, metadata
        ) VALUES (
            a.clinica_id, v_caixa,
            'Devolução: ' || COALESCE((SELECT nome FROM public.servicos WHERE id = a.servico_id), 'Atendimento'),
            'Atendimento cancelado.',
            v_valor, 'pagar', 'estorno',
            COALESCE(a.forma_pagamento, 'outro'), 'pago', public.fn_hoje_sp(), now(), a.cliente_id, auth.uid(),
            jsonb_build_object('agendamento_id', a.id, 'conta_id', v_conta, 'origem', 'reembolso_atendimento')
        );
        DELETE FROM public.fidelidade_transacoes
         WHERE agendamento_id = a.id AND tipo = 'ganho' AND origem = 'agendamento';
    END IF;

    -- Com parte paga online, a pendência continua até o Asaas devolver.
    UPDATE public.agendamentos
       SET reembolso_pendente = v_online, reembolsado_em = now()
     WHERE id = a.id;

    IF v_valor > 0 THEN
        v_texto := 'R$ ' || translate(to_char(v_valor, 'FM999,999,990.00'), ',.', '.,');
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (a.cliente_id, a.clinica_id, 'Valor devolvido',
                'A clínica registrou a devolução de ' || v_texto || ' do atendimento cancelado.',
                'pagamento',
                jsonb_build_object('i18n', jsonb_build_object(
                    'titleKey', 'notificacoes.devolucao.title',
                    'msgKey', 'notificacoes.devolucao.msg',
                    'params', jsonb_build_object('valor', v_texto))));
    END IF;
    RETURN v_valor;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_reembolso_agendamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_reembolso_agendamento(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- T-67: desfazer uma sangria
-- ----------------------------------------------------------------------------
-- Só com o caixa dela ainda aberto; a retirada fica no histórico do caixa
-- (financeiro_auditoria, ação 'excluir').
CREATE OR REPLACE FUNCTION public.desfazer_sangria(p_conta UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_conta  public.contas;
    v_status TEXT;
BEGIN
    SELECT * INTO v_conta FROM public.contas WHERE id = p_conta AND categoria = 'sangria' FOR UPDATE;
    IF NOT FOUND OR NOT public.has_permissao(v_conta.clinica_id, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('caixa.sangria_nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    SELECT status INTO v_status FROM public.caixas WHERE id = v_conta.caixa_id FOR SHARE;
    IF v_status IS DISTINCT FROM 'aberto' THEN
        RAISE EXCEPTION '%', public.msg('caixa.fechado') USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.contas WHERE id = v_conta.id;
END;
$$;
REVOKE ALL ON FUNCTION public.desfazer_sangria(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desfazer_sangria(UUID) TO authenticated;
