-- ============================================================================
-- Financeiro, PR C (item 11.1.5): fechamento de comissão.
--
-- A clínica escolhe a profissional e o período, vê os atendimentos pagos e os
-- produtos vendidos com comissão ainda não paga, e fecha: marca como pago, com
-- a data e a forma. Os itens ficam presos ao fechamento (não entram em outro).
-- O fechamento gera uma despesa paga da categoria 'comissao' (aparece em
-- "A pagar" e no fluxo de caixa). No resultado do mês a comissão já está na
-- linha "Comissões", então a despesa 'comissao' sai das despesas de lá.
-- A profissional vê os próprios fechamentos. Desfazer apaga o fechamento e a
-- despesa e solta os itens (comissoes_fechamento_itens, uma linha por item).
--
-- Teste: supabase/tests/financeiro_fechamento_comissao.sql
-- ============================================================================

-- ── 1. Tabela e ligação dos itens ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.comissoes_fechamentos (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    profissional_id    UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    periodo_inicio     DATE NOT NULL,
    periodo_fim        DATE NOT NULL,
    qtd_atendimentos   INT NOT NULL DEFAULT 0,
    valor_atendimentos NUMERIC(10,2) NOT NULL DEFAULT 0,
    qtd_produtos       INT NOT NULL DEFAULT 0,
    valor_produtos     NUMERIC(10,2) NOT NULL DEFAULT 0,
    valor_total        NUMERIC(10,2) NOT NULL DEFAULT 0,
    forma_pagamento    TEXT NOT NULL,
    pago_em            TIMESTAMPTZ NOT NULL,
    observacao         TEXT CHECK (observacao IS NULL OR char_length(observacao) <= 500),
    conta_id           UUID REFERENCES public.contas(id) ON DELETE SET NULL,
    criado_por         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (periodo_fim >= periodo_inicio)
);
CREATE INDEX IF NOT EXISTS idx_comissoes_fechamentos_clinica
    ON public.comissoes_fechamentos (clinica_id, profissional_id, pago_em DESC);

ALTER TABLE public.comissoes_fechamentos ENABLE ROW LEVEL SECURITY;
-- Só leitura para quem está logado (a gravação é só pelas funções).
REVOKE ALL ON public.comissoes_fechamentos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.comissoes_fechamentos TO authenticated;

-- Lê: quem tem 'financeiro' na clínica, e a própria profissional.
-- Ninguém grava direto: só pelas funções abaixo.
DROP POLICY IF EXISTS "Fechamento: lê" ON public.comissoes_fechamentos;
CREATE POLICY "Fechamento: lê" ON public.comissoes_fechamentos
    FOR SELECT TO authenticated
    USING (
        public.has_permissao(clinica_id, 'financeiro')
        OR (profissional_id = auth.uid() AND public.is_clinic_member(clinica_id))
    );

-- Itens do fechamento: cada atendimento ou venda entra em um fechamento só
-- (chave única). Sem gatilho nas tabelas de atendimento e venda.
CREATE TABLE IF NOT EXISTS public.comissoes_fechamento_itens (
    fechamento_id  UUID NOT NULL REFERENCES public.comissoes_fechamentos(id) ON DELETE CASCADE,
    agendamento_id UUID UNIQUE REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    venda_id       UUID UNIQUE REFERENCES public.vendas_produtos(id) ON DELETE CASCADE,
    comissao       NUMERIC(10,2) NOT NULL,
    CHECK ((agendamento_id IS NULL) <> (venda_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_comissoes_fechamento_itens ON public.comissoes_fechamento_itens (fechamento_id);
-- Só pelas funções (sem policy: ninguém lê nem grava direto).
ALTER TABLE public.comissoes_fechamento_itens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.comissoes_fechamento_itens FROM PUBLIC, anon, authenticated;

-- ── 2. A despesa da comissão ────────────────────────────────────────────────
ALTER TABLE public.contas
    DROP CONSTRAINT IF EXISTS chk_contas_despesa,
    ADD CONSTRAINT chk_contas_despesa CHECK (
        NOT despesa OR (
            tipo_conta = 'pagar'
            AND categoria IN ('aluguel', 'insumos', 'pessoal', 'impostos', 'marketing', 'outros', 'comissao')
        )
    );

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('financeiro.despesa_de_comissao', 'Esta despesa vem de um fechamento de comissão. Para mudar, desfaça o fechamento.'),
    ('financeiro.nada_a_fechar', 'Não há comissão a pagar para esta profissional no período.'),
    ('financeiro.fechamento_nao_encontrado', 'Fechamento não encontrado.'),
    ('financeiro.profissional_fora', 'Esta profissional não é da clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- A despesa da comissão não se mexe pelas telas de despesa (corpo da
-- 20261219000000 com a nova trava).
CREATE OR REPLACE FUNCTION public.fn_despesa_para_mexer(p_id UUID)
RETURNS public.contas
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.contas;
BEGIN
    SELECT * INTO v FROM public.contas WHERE id = p_id AND despesa FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v.categoria = 'comissao' THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_de_comissao') USING ERRCODE = 'check_violation';
    END IF;
    RETURN v;
END;
$$;

-- ── 3. O que falta pagar ────────────────────────────────────────────────────
-- Atendimentos pagos e produtos vendidos no período (data do pagamento / da
-- venda, em São Paulo), com comissão, ainda sem fechamento.
CREATE OR REPLACE FUNCTION public.comissao_a_pagar(
    p_clinica UUID, p_profissional UUID, p_inicio DATE, p_fim DATE
) RETURNS TABLE (
    origem     TEXT,
    id         UUID,
    data       TIMESTAMPTZ,
    descricao  TEXT,
    cliente    TEXT,
    valor_base NUMERIC,
    comissao   NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio OR p_fim - p_inicio > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    SELECT 'atendimento'::TEXT, a.id, a.data_pagamento, s.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           a.valor_total::NUMERIC, a.valor_comissao::NUMERIC
      FROM public.agendamentos a
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND a.pago
       AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
       AND COALESCE(a.valor_comissao, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.comissoes_fechamento_itens i WHERE i.agendamento_id = a.id)
       AND a.data_pagamento IS NOT NULL
       AND (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_inicio AND p_fim
    UNION ALL
    SELECT 'produto'::TEXT, v.id, v.criado_em, pr.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           v.valor_total::NUMERIC, COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)::NUMERIC
      FROM public.vendas_produtos v
      LEFT JOIN public.produtos pr ON pr.id = v.produto_id
      LEFT JOIN public.perfis   c  ON c.id  = v.cliente_id
     WHERE v.clinica_id = p_clinica
       AND v.profissional_id = p_profissional
       AND COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.comissoes_fechamento_itens i WHERE i.venda_id = v.id)
       AND (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_inicio AND p_fim
     ORDER BY 3;
END;
$$;

-- ── 4. Fechar ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fechar_comissao(
    p_clinica      UUID,
    p_profissional UUID,
    p_inicio       DATE,
    p_fim          DATE,
    p_forma        TEXT,
    p_data         DATE,
    p_observacao   TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje   DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_id     UUID;
    v_conta  UUID;
    v_qa     INT;
    v_va     NUMERIC;
    v_qp     INT;
    v_vp     NUMERIC;
    v_nome   TEXT;
    v_quando TIMESTAMPTZ;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.profissional_fora') USING ERRCODE = 'check_violation';
    END IF;
    IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio OR p_fim - p_inicio > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF p_forma IS NULL OR p_forma NOT IN
       ('dinheiro', 'pix', 'boleto', 'transferencia', 'cartao_credito', 'cartao_debito', 'outro')
       OR char_length(COALESCE(p_observacao, '')) > 500 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_data IS NULL OR p_data > v_hoje THEN
        RAISE EXCEPTION '%', public.msg('financeiro.data_futura') USING ERRCODE = 'check_violation';
    END IF;

    -- Um fechamento por vez por profissional (a chave única dos itens segura o resto).
    PERFORM pg_advisory_xact_lock(hashtext('fechamento:' || p_clinica::text || p_profissional::text));

    SELECT count(*) FILTER (WHERE x.origem = 'atendimento'), COALESCE(sum(x.comissao) FILTER (WHERE x.origem = 'atendimento'), 0),
           count(*) FILTER (WHERE x.origem = 'produto'),     COALESCE(sum(x.comissao) FILTER (WHERE x.origem = 'produto'), 0)
      INTO v_qa, v_va, v_qp, v_vp
      FROM public.comissao_a_pagar(p_clinica, p_profissional, p_inicio, p_fim) x;
    IF v_qa + v_qp = 0 OR v_va + v_vp <= 0 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.nada_a_fechar') USING ERRCODE = 'check_violation';
    END IF;

    v_quando := (p_data + time '12:00') AT TIME ZONE 'America/Sao_Paulo';
    SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = p_profissional;

    INSERT INTO public.comissoes_fechamentos (
        clinica_id, profissional_id, periodo_inicio, periodo_fim,
        qtd_atendimentos, valor_atendimentos, qtd_produtos, valor_produtos, valor_total,
        forma_pagamento, pago_em, observacao, criado_por
    ) VALUES (
        p_clinica, p_profissional, p_inicio, p_fim,
        v_qa, v_va, v_qp, v_vp, v_va + v_vp,
        p_forma, v_quando, NULLIF(btrim(COALESCE(p_observacao, '')), ''), auth.uid()
    ) RETURNING id INTO v_id;

    INSERT INTO public.contas (
        clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento, categoria,
        forma_pagamento, data_vencimento, data_pagamento, profissional_id, criado_por, despesa
    ) VALUES (
        p_clinica, 'Comissão: ' || COALESCE(v_nome, 'profissional'),
        to_char(p_inicio, 'DD/MM/YYYY') || ' a ' || to_char(p_fim, 'DD/MM/YYYY'),
        v_va + v_vp, 'pagar', 'pago', 'comissao',
        p_forma, p_data, v_quando, p_profissional, auth.uid(), true
    ) RETURNING id INTO v_conta;
    UPDATE public.comissoes_fechamentos SET conta_id = v_conta WHERE id = v_id;

    INSERT INTO public.comissoes_fechamento_itens (fechamento_id, agendamento_id, venda_id, comissao)
    SELECT v_id,
           CASE WHEN x.origem = 'atendimento' THEN x.id END,
           CASE WHEN x.origem = 'produto' THEN x.id END,
           x.comissao
      FROM public.comissao_a_pagar(p_clinica, p_profissional, p_inicio, p_fim) x;

    RETURN v_id;
END;
$$;

-- ── 5. Desfazer ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.desfazer_fechamento_comissao(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.comissoes_fechamentos;
BEGIN
    SELECT * INTO v FROM public.comissoes_fechamentos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('financeiro.fechamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    DELETE FROM public.contas WHERE id = v.conta_id AND despesa AND categoria = 'comissao';
    DELETE FROM public.comissoes_fechamentos WHERE id = v.id;
END;
$$;

-- Itens de um fechamento (recibo), para quem pode ler o fechamento.
CREATE OR REPLACE FUNCTION public.itens_fechamento_comissao(p_id UUID)
RETURNS TABLE (origem TEXT, data TIMESTAMPTZ, descricao TEXT, cliente TEXT, valor_base NUMERIC, comissao NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.comissoes_fechamentos;
BEGIN
    SELECT * INTO v FROM public.comissoes_fechamentos WHERE id = p_id;
    IF NOT FOUND OR NOT (
        public.has_permissao(v.clinica_id, 'financeiro')
        OR (v.profissional_id = auth.uid() AND public.is_clinic_member(v.clinica_id))
    ) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.fechamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    RETURN QUERY
    SELECT 'atendimento'::TEXT, a.data_pagamento, s.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           a.valor_total::NUMERIC, i.comissao::NUMERIC
      FROM public.comissoes_fechamento_itens i
      JOIN public.agendamentos a ON a.id = i.agendamento_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
     WHERE i.fechamento_id = v.id
    UNION ALL
    SELECT 'produto'::TEXT, vp.criado_em, pr.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           vp.valor_total::NUMERIC, i.comissao::NUMERIC
      FROM public.comissoes_fechamento_itens i
      JOIN public.vendas_produtos vp ON vp.id = i.venda_id
      LEFT JOIN public.produtos pr ON pr.id = vp.produto_id
      LEFT JOIN public.perfis   c  ON c.id  = vp.cliente_id
     WHERE i.fechamento_id = v.id
     ORDER BY 2;
END;
$$;

REVOKE ALL ON FUNCTION public.comissao_a_pagar(UUID, UUID, DATE, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fechar_comissao(UUID, UUID, DATE, DATE, TEXT, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desfazer_fechamento_comissao(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.itens_fechamento_comissao(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comissao_a_pagar(UUID, UUID, DATE, DATE) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fechar_comissao(UUID, UUID, DATE, DATE, TEXT, DATE, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_fechamento_comissao(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.itens_fechamento_comissao(UUID) TO authenticated, service_role;

-- ── 6. Resultado do mês sem a despesa 'comissao' ────────────────────────────
-- (corpo da 20261223000000 com a comissão paga fora das despesas: ela já está
-- na linha "Comissões")
CREATE OR REPLACE FUNCTION public.financeiro_resultado(p_clinica UUID, p_mes DATE)
RETURNS TABLE (chave TEXT, mes NUMERIC, anterior NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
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
    linhas AS (
        SELECT k, atual, valor AS v FROM lanc
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'custo_produtos', 'comissoes',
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
