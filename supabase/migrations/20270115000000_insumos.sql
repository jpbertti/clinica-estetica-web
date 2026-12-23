-- ============================================================================
-- Item 11.4, PR A: estoque de insumos
-- ----------------------------------------------------------------------------
-- Insumo é o que a clínica gasta nos procedimentos (toxina, ácido, luvas). Fica
-- separado do produto de venda: unidade de uso (U, ml, mg, g, seringa, ampola,
-- frasco, unidade), conteúdo da embalagem e saldo com fração.
--
-- Lotes: cada entrada cria um lote (número, validade, custo por unidade). Cada
-- insumo tem também um lote "sem lote" (sem_lote = true), o único que pode
-- ficar negativo: é para onde vai a falta quando a baixa não encontra saldo.
-- A entrada seguinte cobre a falta primeiro (movimentos 'acerto_falta').
--
-- Baixa: o atendimento concluído consome a receita do serviço
-- (servico_insumos). A evolução, quando escolhe o insumo da lista, troca a
-- quantidade (e o lote) daquele insumo; insumo da receita que não aparece na
-- evolução fica com a quantidade da receita. O que o atendimento deve consumir
-- vira uma assinatura em insumo_consumos; quando ela muda (conclusão,
-- desfazer, salvar a evolução), tudo o que saiu volta aos mesmos lotes e a
-- baixa é refeita pelo lote que vence primeiro (vencido não sai sozinho).
-- Sem mudança, nada é gravado. A falta de estoque nunca impede concluir.
--
-- Financeiro: a entrada pode criar a conta a pagar (despesa 'insumos' com
-- contas.insumo_lote_id). Essa conta aparece no fluxo de caixa e em A pagar,
-- mas não no Resultado do mês, que passa a ter o consumo ('custo_insumos', pela
-- data do atendimento) e as perdas dos ajustes ('perdas_insumos').
--
-- Permissão nova 'estoque' (admin sempre tem): cadastro, entrada, ajuste e
-- receita. Toda a equipe lê insumos, lotes e receitas (a evolução precisa).
--
-- Alertas: fn_alertas_insumos às 09:15 (Brasília) avisa admins e quem tem
-- 'estoque' quando aparece insumo abaixo do mínimo ou lote vencendo em 30 dias
-- (ou vencido) que ainda não tinha sido avisado.
--
-- Teste: supabase/tests/insumos.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.insumos (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome               TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
    unidade            TEXT NOT NULL CHECK (unidade IN ('U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade')),
    embalagem          TEXT CHECK (embalagem IS NULL OR char_length(embalagem) BETWEEN 1 AND 40),
    conteudo_embalagem NUMERIC(12,3) NOT NULL DEFAULT 1 CHECK (conteudo_embalagem > 0 AND conteudo_embalagem <= 1000000),
    estoque_minimo     NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0 AND estoque_minimo <= 1000000),
    custo_ultimo       NUMERIC(14,6),
    ativo              BOOLEAN NOT NULL DEFAULT true,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_insumos_nome ON public.insumos (clinica_id, lower(btrim(nome)));

CREATE TABLE IF NOT EXISTS public.insumo_lotes (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    insumo_id          UUID NOT NULL REFERENCES public.insumos(id) ON DELETE CASCADE,
    lote               TEXT CHECK (lote IS NULL OR char_length(lote) BETWEEN 1 AND 60),
    validade           DATE,
    quantidade_inicial NUMERIC(12,3) NOT NULL DEFAULT 0,
    saldo              NUMERIC(12,3) NOT NULL DEFAULT 0,
    custo_unitario     NUMERIC(14,6) NOT NULL DEFAULT 0 CHECK (custo_unitario >= 0),
    fornecedor         TEXT CHECK (fornecedor IS NULL OR char_length(fornecedor) <= 120),
    sem_lote           BOOLEAN NOT NULL DEFAULT false,
    criado_por         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_insumo_lotes_saldo CHECK (sem_lote OR saldo >= 0)
);
CREATE INDEX IF NOT EXISTS idx_insumo_lotes_insumo ON public.insumo_lotes (insumo_id, validade NULLS LAST, criado_em);
CREATE UNIQUE INDEX IF NOT EXISTS uq_insumo_lotes_sem_lote ON public.insumo_lotes (insumo_id) WHERE sem_lote;

CREATE TABLE IF NOT EXISTS public.insumo_movimentos (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    insumo_id      UUID NOT NULL REFERENCES public.insumos(id) ON DELETE CASCADE,
    lote_id        UUID NOT NULL REFERENCES public.insumo_lotes(id) ON DELETE CASCADE,
    tipo           TEXT NOT NULL CHECK (tipo IN ('entrada', 'baixa', 'devolucao', 'ajuste', 'acerto_falta')),
    quantidade     NUMERIC(12,3) NOT NULL CHECK (quantidade <> 0),
    custo_unitario NUMERIC(14,6) NOT NULL DEFAULT 0,
    agendamento_id UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    motivo         TEXT CHECK (motivo IS NULL OR motivo IN ('perda', 'vencido', 'contagem', 'outro')),
    observacao     TEXT CHECK (observacao IS NULL OR char_length(observacao) <= 300),
    criado_por     UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_insumo_mov_insumo ON public.insumo_movimentos (insumo_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_insumo_mov_agendamento ON public.insumo_movimentos (agendamento_id) WHERE agendamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_insumo_mov_ajuste ON public.insumo_movimentos (clinica_id, criado_em) WHERE tipo = 'ajuste';

-- Receita do procedimento: quanto de cada insumo o serviço usa.
CREATE TABLE IF NOT EXISTS public.servico_insumos (
    servico_id UUID NOT NULL REFERENCES public.servicos(id) ON DELETE CASCADE,
    insumo_id  UUID NOT NULL REFERENCES public.insumos(id) ON DELETE CASCADE,
    clinica_id UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    quantidade NUMERIC(12,3) NOT NULL CHECK (quantidade > 0 AND quantidade <= 99999),
    PRIMARY KEY (servico_id, insumo_id)
);

-- O que cada atendimento consumiu: a assinatura do que deveria consumir e o custo.
CREATE TABLE IF NOT EXISTS public.insumo_consumos (
    agendamento_id UUID PRIMARY KEY REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    assinatura     JSONB NOT NULL DEFAULT '[]'::jsonb,
    custo          NUMERIC(12,2) NOT NULL DEFAULT 0,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_insumo_consumos_clinica ON public.insumo_consumos (clinica_id);

-- O que o último alerta já avisou, por clínica.
CREATE TABLE IF NOT EXISTS public.insumos_alertas_estado (
    clinica_id    UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    chaves        TEXT[] NOT NULL DEFAULT '{}',
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Evolução ligada ao insumo e ao lote; unidade g também na evolução.
ALTER TABLE public.evolucao_produtos
    ADD COLUMN IF NOT EXISTS insumo_id UUID REFERENCES public.insumos(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS lote_id   UUID REFERENCES public.insumo_lotes(id) ON DELETE SET NULL;
DO $$
DECLARE c TEXT;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
              WHERE conrelid = 'public.evolucao_produtos'::regclass AND contype = 'c'
                AND pg_get_constraintdef(oid) LIKE '%unidade%' LOOP
        EXECUTE format('ALTER TABLE public.evolucao_produtos DROP CONSTRAINT %I', c);
    END LOOP;
END $$;
ALTER TABLE public.evolucao_produtos
    ADD CONSTRAINT chk_evolucao_produtos_unidade CHECK (
        unidade IS NULL OR unidade IN ('U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade'));

-- Conta a pagar criada pela entrada (compra de estoque).
ALTER TABLE public.contas
    ADD COLUMN IF NOT EXISTS insumo_lote_id UUID REFERENCES public.insumo_lotes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_contas_insumo_lote ON public.contas (insumo_lote_id) WHERE insumo_lote_id IS NOT NULL;

-- ── 2. Quem lê e quem escreve ───────────────────────────────────────────────
-- Toda escrita passa pelas funções abaixo.
ALTER TABLE public.insumos                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumo_lotes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumo_movimentos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servico_insumos        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumo_consumos        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumos_alertas_estado ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.insumos, public.insumo_lotes, public.insumo_movimentos, public.servico_insumos,
              public.insumo_consumos, public.insumos_alertas_estado FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.insumos, public.insumo_lotes, public.insumo_movimentos,
              public.servico_insumos, public.insumo_consumos FROM authenticated;
REVOKE ALL ON public.insumos_alertas_estado FROM authenticated;
GRANT SELECT ON public.insumos, public.insumo_lotes, public.insumo_movimentos, public.servico_insumos,
              public.insumo_consumos TO authenticated;

DROP POLICY IF EXISTS "Insumo: equipe lê" ON public.insumos;
CREATE POLICY "Insumo: equipe lê" ON public.insumos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Lote de insumo: equipe lê" ON public.insumo_lotes;
CREATE POLICY "Lote de insumo: equipe lê" ON public.insumo_lotes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Receita do serviço: equipe lê" ON public.servico_insumos;
CREATE POLICY "Receita do serviço: equipe lê" ON public.servico_insumos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Movimento de insumo: estoque lê" ON public.insumo_movimentos;
CREATE POLICY "Movimento de insumo: estoque lê" ON public.insumo_movimentos
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'estoque'));

DROP POLICY IF EXISTS "Consumo de insumo: estoque ou financeiro lê" ON public.insumo_consumos;
CREATE POLICY "Consumo de insumo: estoque ou financeiro lê" ON public.insumo_consumos
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'estoque') OR public.has_permissao(clinica_id, 'financeiro'));

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('insumos.sem_permissao', 'Você não tem permissão para o estoque de insumos desta clínica.'),
    ('insumos.invalido', 'Confira o insumo: nome (até 120 letras), unidade da lista, conteúdo da embalagem maior que zero e estoque mínimo.'),
    ('insumos.nao_encontrado', 'Insumo não encontrado nesta clínica.'),
    ('insumos.nome_repetido', 'Já existe um insumo com este nome.'),
    ('insumos.unidade_travada', 'Este insumo já tem movimentos no estoque, e a unidade não pode mais mudar.'),
    ('insumos.em_uso', 'Este insumo já tem movimentos no estoque. Desative-o em vez de excluir.'),
    ('insumos.entrada_invalida', 'Confira a entrada: quantidade maior que zero, valor, lote (até 60 letras) e fornecedor (até 120). Para lançar no financeiro, o valor precisa ser maior que zero.'),
    ('insumos.validade_passada', 'A validade do lote já passou.'),
    ('insumos.entrada_em_uso', 'Esta entrada já teve saídas. Faça um ajuste em vez de excluir.'),
    ('insumos.ajuste_invalido', 'Confira o ajuste: quantidade diferente de zero, motivo (perda, vencido, contagem ou outro) e observação de até 300 letras.'),
    ('insumos.saldo_insuficiente', 'O lote não tem saldo para essa saída.'),
    ('insumos.lote_nao_encontrado', 'Lote não encontrado.'),
    ('insumos.receita_invalida', 'Confira os insumos do serviço: até 30, sem repetir, todos desta clínica e com quantidade maior que zero.'),
    ('insumos.servico_invalido', 'Serviço não encontrado nesta clínica.'),
    ('insumos.lote_invalido', 'O lote escolhido não é deste insumo.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Peças internas ───────────────────────────────────────────────────────
-- Mexe no saldo do lote e grava o movimento.
CREATE OR REPLACE FUNCTION public.fn_insumo_mexer(
    p_lote UUID, p_tipo TEXT, p_qtd NUMERIC, p_custo NUMERIC,
    p_agendamento UUID DEFAULT NULL, p_motivo TEXT DEFAULT NULL, p_observacao TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.insumo_lotes;
BEGIN
    IF p_qtd = 0 THEN RETURN; END IF;
    UPDATE public.insumo_lotes SET saldo = saldo + p_qtd WHERE id = p_lote RETURNING * INTO v;
    INSERT INTO public.insumo_movimentos (clinica_id, insumo_id, lote_id, tipo, quantidade, custo_unitario,
                                          agendamento_id, motivo, observacao, criado_por)
    VALUES (v.clinica_id, v.insumo_id, v.id, p_tipo, p_qtd, COALESCE(p_custo, 0),
            p_agendamento, p_motivo, p_observacao, auth.uid());
END;
$$;

-- O lote "sem lote" do insumo (criado na primeira vez), travado.
CREATE OR REPLACE FUNCTION public.fn_insumo_lote_sem(p_insumo UUID)
RETURNS public.insumo_lotes
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.insumo_lotes;
BEGIN
    SELECT * INTO v FROM public.insumo_lotes WHERE insumo_id = p_insumo AND sem_lote FOR UPDATE;
    IF NOT FOUND THEN
        INSERT INTO public.insumo_lotes (clinica_id, insumo_id, sem_lote)
        SELECT i.clinica_id, i.id, true FROM public.insumos i WHERE i.id = p_insumo
        ON CONFLICT (insumo_id) WHERE sem_lote DO NOTHING;
        SELECT * INTO v FROM public.insumo_lotes WHERE insumo_id = p_insumo AND sem_lote FOR UPDATE;
    END IF;
    RETURN v;
END;
$$;

-- Baixa p_qtd do insumo para o atendimento: primeiro o lote preferido (o da
-- evolução), depois os lotes que vencem primeiro (sem validade por último,
-- vencidos nunca), e o que faltar vai para o "sem lote" pelo último custo.
CREATE OR REPLACE FUNCTION public.fn_insumo_baixar(p_agendamento UUID, p_insumo UUID, p_qtd NUMERIC, p_lote UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_resta NUMERIC := p_qtd;
    v_tira  NUMERIC;
    v_lote  public.insumo_lotes;
    v_sem   public.insumo_lotes;
    v_hoje  DATE := public.fn_hoje_sp();
BEGIN
    IF v_resta IS NULL OR v_resta <= 0 THEN RETURN; END IF;

    IF p_lote IS NOT NULL THEN
        SELECT * INTO v_lote FROM public.insumo_lotes
         WHERE id = p_lote AND insumo_id = p_insumo AND NOT sem_lote FOR UPDATE;
        IF FOUND AND v_lote.saldo > 0 THEN
            v_tira := LEAST(v_resta, v_lote.saldo);
            PERFORM public.fn_insumo_mexer(v_lote.id, 'baixa', -v_tira, v_lote.custo_unitario, p_agendamento);
            v_resta := v_resta - v_tira;
        END IF;
    END IF;

    FOR v_lote IN
        SELECT * FROM public.insumo_lotes
         WHERE insumo_id = p_insumo AND NOT sem_lote AND saldo > 0
           AND (validade IS NULL OR validade >= v_hoje)
         ORDER BY validade NULLS LAST, criado_em, id
         FOR UPDATE
    LOOP
        EXIT WHEN v_resta <= 0;
        v_tira := LEAST(v_resta, v_lote.saldo);
        PERFORM public.fn_insumo_mexer(v_lote.id, 'baixa', -v_tira, v_lote.custo_unitario, p_agendamento);
        v_resta := v_resta - v_tira;
    END LOOP;

    IF v_resta > 0 THEN
        v_sem := public.fn_insumo_lote_sem(p_insumo);
        PERFORM public.fn_insumo_mexer(
            v_sem.id, 'baixa', -v_resta,
            COALESCE((SELECT custo_ultimo FROM public.insumos WHERE id = p_insumo), 0),
            p_agendamento);
    END IF;
END;
$$;

-- O que o atendimento deve consumir, em ordem fixa (a assinatura):
-- [{i: insumo, q: quantidade, l: lote preferido ou null}].
CREATE OR REPLACE FUNCTION public.fn_insumos_desejo(p_agendamento UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH ag AS (
        SELECT a.id, a.servico_id FROM public.agendamentos a
         WHERE a.id = p_agendamento AND a.status = 'concluido'
    ),
    ev AS (
        SELECT ep.insumo_id, ep.lote_id, ep.quantidade
          FROM public.evolucao_produtos ep
          JOIN public.evolucoes e ON e.id = ep.evolucao_id
          JOIN ag ON ag.id = e.agendamento_id
         WHERE ep.insumo_id IS NOT NULL
    ),
    ev_com_qtd AS (SELECT DISTINCT insumo_id FROM ev WHERE quantidade IS NOT NULL),
    pref AS (
        SELECT DISTINCT ON (insumo_id) insumo_id, lote_id FROM ev
         WHERE lote_id IS NOT NULL ORDER BY insumo_id, lote_id
    ),
    linhas AS (
        SELECT si.insumo_id AS i, si.quantidade AS q, p.lote_id AS l
          FROM public.servico_insumos si
          JOIN ag ON ag.servico_id = si.servico_id
          LEFT JOIN pref p ON p.insumo_id = si.insumo_id
         WHERE NOT EXISTS (SELECT 1 FROM ev_com_qtd x WHERE x.insumo_id = si.insumo_id)
        UNION ALL
        SELECT insumo_id, quantidade, lote_id FROM ev WHERE quantidade IS NOT NULL
    ),
    somadas AS (SELECT i, l, round(sum(q), 3) AS q FROM linhas GROUP BY i, l)
    SELECT COALESCE(jsonb_agg(jsonb_build_object('i', i, 'q', q, 'l', l)
                              ORDER BY i::text, l::text NULLS FIRST), '[]'::jsonb)
      FROM somadas;
$$;

-- Deixa o estoque igual ao que o atendimento deve consumir agora.
CREATE OR REPLACE FUNCTION public.fn_insumos_sincronizar(p_agendamento UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clinica UUID;
    v_atual   JSONB;
    v_desejo  JSONB;
    r         RECORD;
BEGIN
    SELECT clinica_id INTO v_clinica FROM public.agendamentos WHERE id = p_agendamento;
    IF v_clinica IS NULL THEN RETURN; END IF;

    v_desejo := public.fn_insumos_desejo(p_agendamento);
    SELECT assinatura INTO v_atual FROM public.insumo_consumos WHERE agendamento_id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN
        IF v_desejo = '[]'::jsonb THEN RETURN; END IF;
        INSERT INTO public.insumo_consumos (agendamento_id, clinica_id) VALUES (p_agendamento, v_clinica)
        ON CONFLICT (agendamento_id) DO NOTHING;
        SELECT assinatura INTO v_atual FROM public.insumo_consumos WHERE agendamento_id = p_agendamento FOR UPDATE;
    END IF;
    IF v_atual = v_desejo THEN RETURN; END IF;

    -- Devolve o que saiu, a cada lote de onde saiu.
    FOR r IN
        SELECT m.lote_id, sum(m.quantidade) AS q, sum(m.quantidade * m.custo_unitario) AS c
          FROM public.insumo_movimentos m
         WHERE m.agendamento_id = p_agendamento AND m.tipo IN ('baixa', 'devolucao')
         GROUP BY m.lote_id
        HAVING sum(m.quantidade) <> 0
    LOOP
        PERFORM 1 FROM public.insumo_lotes WHERE id = r.lote_id FOR UPDATE;
        PERFORM public.fn_insumo_mexer(r.lote_id, 'devolucao', -r.q, round(r.c / r.q, 6), p_agendamento);
    END LOOP;

    -- Baixa de novo.
    FOR r IN
        SELECT (e->>'i')::uuid AS i, (e->>'q')::numeric AS q, NULLIF(e->>'l', '')::uuid AS l
          FROM jsonb_array_elements(v_desejo) e
    LOOP
        PERFORM public.fn_insumo_baixar(p_agendamento, r.i, r.q, r.l);
    END LOOP;

    UPDATE public.insumo_consumos
       SET assinatura = v_desejo,
           custo = COALESCE((SELECT round(-sum(m.quantidade * m.custo_unitario), 2)
                               FROM public.insumo_movimentos m
                              WHERE m.agendamento_id = p_agendamento AND m.tipo IN ('baixa', 'devolucao')), 0),
           atualizado_em = now()
     WHERE agendamento_id = p_agendamento;
END;
$$;

-- Gatilho: concluir, desfazer a conclusão ou trocar o serviço de um concluído.
CREATE OR REPLACE FUNCTION public.trg_insumos_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'concluido' THEN
            PERFORM public.fn_insumos_sincronizar(NEW.id);
        END IF;
    ELSIF (NEW.status = 'concluido') IS DISTINCT FROM (OLD.status = 'concluido')
          OR (NEW.status = 'concluido' AND NEW.servico_id IS DISTINCT FROM OLD.servico_id) THEN
        PERFORM public.fn_insumos_sincronizar(NEW.id);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_insumos_agendamento ON public.agendamentos;
CREATE TRIGGER trg_insumos_agendamento
    AFTER INSERT OR UPDATE OF status, servico_id ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.trg_insumos_agendamento();

-- Custo da próxima unidade a sair (lote que vence primeiro), ou o último custo.
CREATE OR REPLACE FUNCTION public.fn_insumo_custo_atual(p_insumo UUID)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        (SELECT l.custo_unitario FROM public.insumo_lotes l
          WHERE l.insumo_id = p_insumo AND NOT l.sem_lote AND l.saldo > 0
            AND (l.validade IS NULL OR l.validade >= public.fn_hoje_sp())
          ORDER BY l.validade NULLS LAST, l.criado_em, l.id LIMIT 1),
        (SELECT custo_ultimo FROM public.insumos WHERE id = p_insumo),
        0);
$$;

-- ── 5. Cadastro, entrada, ajuste e receita ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.salvar_insumo(
    p_clinica    UUID,
    p_id         UUID,
    p_nome       TEXT,
    p_unidade    TEXT,
    p_embalagem  TEXT DEFAULT NULL,
    p_conteudo   NUMERIC DEFAULT 1,
    p_minimo     NUMERIC DEFAULT 0,
    p_ativo      BOOLEAN DEFAULT true
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id    UUID;
    v_atual public.insumos;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF COALESCE(btrim(p_nome), '') = '' OR char_length(btrim(p_nome)) > 120
       OR p_unidade IS NULL OR p_unidade NOT IN ('U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade')
       OR char_length(COALESCE(btrim(p_embalagem), '')) > 40
       OR p_conteudo IS NULL OR p_conteudo <= 0 OR p_conteudo > 1000000
       OR p_minimo IS NULL OR p_minimo < 0 OR p_minimo > 1000000 THEN
        RAISE EXCEPTION '%', public.msg('insumos.invalido') USING ERRCODE = 'check_violation';
    END IF;

    BEGIN
        IF p_id IS NULL THEN
            INSERT INTO public.insumos (clinica_id, nome, unidade, embalagem, conteudo_embalagem, estoque_minimo, ativo)
            VALUES (p_clinica, btrim(p_nome), p_unidade, public.fn_texto_ou_nulo(p_embalagem),
                    round(p_conteudo, 3), round(p_minimo, 3), COALESCE(p_ativo, true))
            RETURNING id INTO v_id;
        ELSE
            SELECT * INTO v_atual FROM public.insumos WHERE id = p_id AND clinica_id = p_clinica FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION '%', public.msg('insumos.nao_encontrado') USING ERRCODE = 'no_data_found';
            END IF;
            IF p_unidade <> v_atual.unidade
               AND EXISTS (SELECT 1 FROM public.insumo_movimentos WHERE insumo_id = p_id) THEN
                RAISE EXCEPTION '%', public.msg('insumos.unidade_travada') USING ERRCODE = 'check_violation';
            END IF;
            UPDATE public.insumos
               SET nome = btrim(p_nome), unidade = p_unidade, embalagem = public.fn_texto_ou_nulo(p_embalagem),
                   conteudo_embalagem = round(p_conteudo, 3), estoque_minimo = round(p_minimo, 3),
                   ativo = COALESCE(p_ativo, true)
             WHERE id = p_id;
            v_id := p_id;
        END IF;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION '%', public.msg('insumos.nome_repetido') USING ERRCODE = 'unique_violation';
    END;
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.excluir_insumo(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.insumos;
BEGIN
    SELECT * INTO v FROM public.insumos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('insumos.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM public.insumo_movimentos WHERE insumo_id = p_id) THEN
        RAISE EXCEPTION '%', public.msg('insumos.em_uso') USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.insumos WHERE id = p_id;
END;
$$;

-- Entrada: p_embalagens × conteúdo da embalagem, pelo valor total. Cobre a
-- falta do "sem lote" primeiro. Com p_lancar_financeiro, cria a despesa
-- 'insumos' pendente (exige também a permissão 'financeiro').
CREATE OR REPLACE FUNCTION public.registrar_entrada_insumo(
    p_insumo             UUID,
    p_embalagens         NUMERIC,
    p_valor_total        NUMERIC,
    p_lote               TEXT DEFAULT NULL,
    p_validade           DATE DEFAULT NULL,
    p_fornecedor         TEXT DEFAULT NULL,
    p_lancar_financeiro  BOOLEAN DEFAULT false,
    p_vencimento         DATE DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ins   public.insumos;
    v_lote  public.insumo_lotes;
    v_sem   public.insumo_lotes;
    v_qtd   NUMERIC;
    v_custo NUMERIC;
    v_cobre NUMERIC;
BEGIN
    SELECT * INTO v_ins FROM public.insumos WHERE id = p_insumo FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('insumos.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_ins.clinica_id, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_embalagens IS NULL OR p_embalagens <= 0 OR p_embalagens > 100000
       OR p_valor_total IS NULL OR p_valor_total < 0 OR p_valor_total > 99999999.99
       OR char_length(COALESCE(btrim(p_lote), '')) > 60
       OR char_length(COALESCE(btrim(p_fornecedor), '')) > 120
       OR (COALESCE(p_lancar_financeiro, false) AND p_valor_total <= 0) THEN
        RAISE EXCEPTION '%', public.msg('insumos.entrada_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_validade IS NOT NULL AND p_validade < public.fn_hoje_sp() THEN
        RAISE EXCEPTION '%', public.msg('insumos.validade_passada') USING ERRCODE = 'check_violation';
    END IF;
    IF COALESCE(p_lancar_financeiro, false) AND NOT public.has_permissao(v_ins.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_qtd := round(p_embalagens * v_ins.conteudo_embalagem, 3);
    IF v_qtd <= 0 THEN
        RAISE EXCEPTION '%', public.msg('insumos.entrada_invalida') USING ERRCODE = 'check_violation';
    END IF;
    v_custo := round(p_valor_total / v_qtd, 6);

    INSERT INTO public.insumo_lotes (clinica_id, insumo_id, lote, validade, quantidade_inicial, saldo,
                                     custo_unitario, fornecedor, criado_por)
    VALUES (v_ins.clinica_id, v_ins.id, public.fn_texto_ou_nulo(p_lote), p_validade, v_qtd, 0,
            v_custo, public.fn_texto_ou_nulo(p_fornecedor), auth.uid())
    RETURNING * INTO v_lote;
    PERFORM public.fn_insumo_mexer(v_lote.id, 'entrada', v_qtd, v_custo);

    SELECT * INTO v_sem FROM public.insumo_lotes WHERE insumo_id = v_ins.id AND sem_lote FOR UPDATE;
    IF FOUND AND v_sem.saldo < 0 THEN
        v_cobre := LEAST(-v_sem.saldo, v_qtd);
        PERFORM public.fn_insumo_mexer(v_lote.id, 'acerto_falta', -v_cobre, v_custo);
        PERFORM public.fn_insumo_mexer(v_sem.id, 'acerto_falta', v_cobre, v_custo);
    END IF;

    UPDATE public.insumos SET custo_ultimo = v_custo WHERE id = v_ins.id;

    IF COALESCE(p_lancar_financeiro, false) THEN
        INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria,
                                   data_vencimento, criado_por, despesa, fornecedor, insumo_lote_id)
        VALUES (v_ins.clinica_id, left('Compra de insumo: ' || v_ins.nome, 120), round(p_valor_total, 2),
                'pagar', 'pendente', 'insumos', COALESCE(p_vencimento, public.fn_hoje_sp()), auth.uid(),
                true, public.fn_texto_ou_nulo(p_fornecedor), v_lote.id);
    END IF;
    RETURN v_lote.id;
END;
$$;

-- Exclui a entrada (o lote) que ainda não teve nenhuma saída, com a conta
-- pendente dela. Conta já paga: desfaça o pagamento antes.
CREATE OR REPLACE FUNCTION public.excluir_entrada_insumo(p_lote UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.insumo_lotes;
BEGIN
    SELECT * INTO v FROM public.insumo_lotes WHERE id = p_lote AND NOT sem_lote FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('insumos.lote_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM public.insumo_movimentos WHERE lote_id = p_lote AND tipo <> 'entrada') THEN
        RAISE EXCEPTION '%', public.msg('insumos.entrada_em_uso') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.contas WHERE insumo_lote_id = p_lote AND status_pagamento = 'pago') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.desfazer_antes') USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.contas WHERE insumo_lote_id = p_lote;
    DELETE FROM public.insumo_lotes WHERE id = p_lote;
END;
$$;

-- Ajuste manual: quantidade com sinal (saída negativa), motivo da lista.
CREATE OR REPLACE FUNCTION public.ajustar_estoque_insumo(
    p_lote       UUID,
    p_quantidade NUMERIC,
    p_motivo     TEXT,
    p_observacao TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.insumo_lotes;
BEGIN
    SELECT * INTO v FROM public.insumo_lotes WHERE id = p_lote FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('insumos.lote_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_quantidade IS NULL OR p_quantidade = 0 OR abs(p_quantidade) > 99999
       OR p_motivo IS NULL OR p_motivo NOT IN ('perda', 'vencido', 'contagem', 'outro')
       OR char_length(COALESCE(p_observacao, '')) > 300 THEN
        RAISE EXCEPTION '%', public.msg('insumos.ajuste_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF NOT v.sem_lote AND v.saldo + p_quantidade < 0 THEN
        RAISE EXCEPTION '%', public.msg('insumos.saldo_insuficiente') USING ERRCODE = 'check_violation';
    END IF;
    PERFORM public.fn_insumo_mexer(
        v.id, 'ajuste', round(p_quantidade, 3),
        CASE WHEN v.sem_lote THEN COALESCE((SELECT custo_ultimo FROM public.insumos WHERE id = v.insumo_id), 0)
             ELSE v.custo_unitario END,
        NULL, p_motivo, public.fn_texto_ou_nulo(p_observacao));
END;
$$;

-- Receita do serviço: troca a lista inteira. [{insumo_id, quantidade}].
CREATE OR REPLACE FUNCTION public.salvar_receita_servico(p_servico UUID, p_itens JSONB)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clinica UUID;
    v_item    JSONB;
    v_insumo  UUID;
    v_qtd     NUMERIC;
    v_vistos  UUID[] := '{}';
BEGIN
    SELECT clinica_id INTO v_clinica FROM public.servicos WHERE id = p_servico;
    IF v_clinica IS NULL OR NOT (public.is_clinic_member(v_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('insumos.servico_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_clinica, 'estoque') THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_itens IS NULL THEN p_itens := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) > 30 THEN
        RAISE EXCEPTION '%', public.msg('insumos.receita_invalida') USING ERRCODE = 'check_violation';
    END IF;

    DELETE FROM public.servico_insumos WHERE servico_id = p_servico;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
        BEGIN
            v_insumo := (v_item->>'insumo_id')::uuid;
            v_qtd := (v_item->>'quantidade')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('insumos.receita_invalida') USING ERRCODE = 'check_violation';
        END;
        IF v_insumo IS NULL OR v_qtd IS NULL OR v_qtd <= 0 OR v_qtd > 99999
           OR v_insumo = ANY (v_vistos)
           OR NOT EXISTS (SELECT 1 FROM public.insumos WHERE id = v_insumo AND clinica_id = v_clinica) THEN
            RAISE EXCEPTION '%', public.msg('insumos.receita_invalida') USING ERRCODE = 'check_violation';
        END IF;
        v_vistos := v_vistos || v_insumo;
        INSERT INTO public.servico_insumos (servico_id, insumo_id, clinica_id, quantidade)
        VALUES (p_servico, v_insumo, v_clinica, round(v_qtd, 3));
    END LOOP;
END;
$$;

-- Lista da tela: saldo somado dos lotes, custo da próxima unidade, próxima
-- validade, lotes vencendo em 30 dias e vencidos (com saldo) e o selo de baixo.
CREATE OR REPLACE FUNCTION public.insumos_da_clinica(p_clinica UUID)
RETURNS TABLE (
    id UUID, nome TEXT, unidade TEXT, embalagem TEXT, conteudo_embalagem NUMERIC, estoque_minimo NUMERIC,
    ativo BOOLEAN, saldo NUMERIC, custo_atual NUMERIC, proxima_validade DATE,
    lotes_vencendo INT, lotes_vencidos INT, baixo BOOLEAN
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje DATE := public.fn_hoje_sp();
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('insumos.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN QUERY
    SELECT i.id, i.nome, i.unidade, i.embalagem, i.conteudo_embalagem, i.estoque_minimo, i.ativo,
           COALESCE(sum(l.saldo), 0)::NUMERIC,
           public.fn_insumo_custo_atual(i.id),
           min(l.validade) FILTER (WHERE NOT l.sem_lote AND l.saldo > 0 AND l.validade >= v_hoje),
           (count(*) FILTER (WHERE NOT l.sem_lote AND l.saldo > 0 AND l.validade BETWEEN v_hoje AND v_hoje + 30))::INT,
           (count(*) FILTER (WHERE NOT l.sem_lote AND l.saldo > 0 AND l.validade < v_hoje))::INT,
           (COALESCE(sum(l.saldo), 0) < 0
            OR (i.estoque_minimo > 0 AND COALESCE(sum(l.saldo), 0) <= i.estoque_minimo))
      FROM public.insumos i
      LEFT JOIN public.insumo_lotes l ON l.insumo_id = i.id
     WHERE i.clinica_id = p_clinica
     GROUP BY i.id
     ORDER BY i.ativo DESC, lower(i.nome);
END;
$$;

-- ── 6. Evolução: escolher o insumo e o lote ────────────────────────────────
-- Mesmo corpo da 20261230000000 (mapa), com: unidade g; cada produto pode
-- trazer insumo_id e lote_id (o lote preenche número e validade, e a unidade
-- vem do insumo); no fim, o estoque acompanha a evolução.
CREATE OR REPLACE FUNCTION public.salvar_evolucao(
    p_agendamento     UUID,
    p_procedimento    TEXT DEFAULT NULL,
    p_areas           TEXT[] DEFAULT '{}',
    p_parametros      JSONB DEFAULT '[]'::jsonb,
    p_intercorrencias TEXT DEFAULT NULL,
    p_orientacoes     TEXT DEFAULT NULL,
    p_produtos        JSONB DEFAULT '[]'::jsonb,
    p_mapa            JSONB DEFAULT '[]'::jsonb
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag       public.agendamentos;
    v_ev       public.evolucoes;
    v_areas    TEXT[];
    v_params   JSONB;
    v_mapa     JSONB;
    v_nomes    TEXT[];
    v_id       UUID;
    v_item     JSONB;
    v_ordem    INT := 0;
    v_validade DATE;
    v_qtd      NUMERIC;
    v_x        NUMERIC;
    v_y        NUMERIC;
    v_insumo   UUID;
    v_lote_id  UUID;
    v_lote     TEXT;
    v_unidade  TEXT;
    v_ins      public.insumos;
    v_lo       public.insumo_lotes;
    v_tz       CONSTANT TEXT := 'America/Sao_Paulo';
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ag.clinica_id)
            OR (auth.uid() = v_ag.profissional_id AND public.is_clinic_member(v_ag.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ag.status IN ('cancelado', 'ausente', 'no_show')
       OR (v_ag.data_hora AT TIME ZONE v_tz)::date > (now() AT TIME ZONE v_tz)::date THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'check_violation';
    END IF;

    -- Áreas: sem vazias nem repetidas, até 60 letras cada.
    SELECT COALESCE(array_agg(a ORDER BY primeira), '{}') INTO v_areas
      FROM (SELECT btrim(x) AS a, min(o) AS primeira
              FROM unnest(COALESCE(p_areas, '{}')) WITH ORDINALITY AS t(x, o)
             WHERE btrim(COALESCE(x, '')) <> ''
             GROUP BY btrim(x)) s;
    IF cardinality(v_areas) > 30 OR EXISTS (SELECT 1 FROM unnest(v_areas) a WHERE char_length(a) > 60) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Parâmetros: lista de {nome, valor}; linhas sem nome saem.
    IF p_parametros IS NULL THEN p_parametros := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_parametros) <> 'array' OR jsonb_array_length(p_parametros) > 30 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    v_params := '[]'::jsonb;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_parametros) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(COALESCE(v_item->'nome', '""')) <> 'string'
           OR jsonb_typeof(COALESCE(v_item->'valor', '""')) <> 'string'
           OR char_length(btrim(COALESCE(v_item->>'nome', ''))) > 60
           OR char_length(btrim(COALESCE(v_item->>'valor', ''))) > 120 THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        IF btrim(COALESCE(v_item->>'nome', '')) <> '' THEN
            v_params := v_params || jsonb_build_array(jsonb_build_object(
                'nome', btrim(v_item->>'nome'), 'valor', btrim(COALESCE(v_item->>'valor', ''))));
        END IF;
    END LOOP;

    IF char_length(COALESCE(p_procedimento, '')) > 2000
       OR char_length(COALESCE(p_intercorrencias, '')) > 2000
       OR char_length(COALESCE(p_orientacoes, '')) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    IF p_produtos IS NULL THEN p_produtos := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_produtos) <> 'array' OR jsonb_array_length(p_produtos) > 20 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Mapa: até 200 pontos; cada um num desenho, com um produto desta evolução.
    IF p_mapa IS NULL THEN p_mapa := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_mapa) <> 'array' OR jsonb_array_length(p_mapa) > 200 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
    END IF;
    SELECT COALESCE(array_agg(btrim(e->>'produto')), '{}') INTO v_nomes
      FROM jsonb_array_elements(p_produtos) e
     WHERE jsonb_typeof(e) = 'object';
    v_mapa := '[]'::jsonb;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_mapa) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR COALESCE(v_item->>'vista', '') NOT IN ('rosto', 'corpo_frente', 'corpo_costas')
           OR jsonb_typeof(v_item->'x') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'y') IS DISTINCT FROM 'number'
           OR jsonb_typeof(COALESCE(v_item->'produto', 'null')) <> 'string'
           OR NOT (btrim(v_item->>'produto') = ANY (v_nomes))
           OR jsonb_typeof(COALESCE(v_item->'quantidade', 'null')) NOT IN ('number', 'null')
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_x := (v_item->>'x')::numeric;
        v_y := (v_item->>'y')::numeric;
        v_qtd := (v_item->>'quantidade')::numeric;
        IF v_x < 0 OR v_x > 100 OR v_y < 0 OR v_y > 100
           OR (v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999)) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_mapa := v_mapa || jsonb_build_array(jsonb_build_object(
            'vista', v_item->>'vista',
            'x', round(v_x, 1),
            'y', round(v_y, 1),
            'produto', btrim(v_item->>'produto'),
            'quantidade', round(v_qtd, 2),
            'unidade', public.fn_texto_ou_nulo(v_item->>'unidade')));
    END LOOP;

    -- Cria ou atualiza (a trava de 24 h está no gatilho; aqui só a mensagem).
    SELECT * INTO v_ev FROM public.evolucoes WHERE agendamento_id = p_agendamento FOR UPDATE;
    IF FOUND THEN
        IF v_ev.fecha_em <= now() THEN
            RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.evolucoes SET
            procedimento    = public.fn_texto_ou_nulo(p_procedimento),
            areas           = v_areas,
            parametros      = v_params,
            intercorrencias = public.fn_texto_ou_nulo(p_intercorrencias),
            orientacoes     = public.fn_texto_ou_nulo(p_orientacoes),
            mapa            = v_mapa,
            atualizado_em   = now()
         WHERE id = v_ev.id;
        v_id := v_ev.id;
        DELETE FROM public.evolucao_produtos WHERE evolucao_id = v_id;
    ELSE
        INSERT INTO public.evolucoes (
            clinica_id, cliente_id, profissional_id, agendamento_id, servico_id, servico_nome,
            data_atendimento, procedimento, areas, parametros, intercorrencias, orientacoes, mapa, criado_por
        ) VALUES (
            v_ag.clinica_id, v_ag.cliente_id, v_ag.profissional_id, v_ag.id, v_ag.servico_id,
            (SELECT left(s.nome, 120) FROM public.servicos s WHERE s.id = v_ag.servico_id),
            v_ag.data_hora, public.fn_texto_ou_nulo(p_procedimento), v_areas, v_params,
            public.fn_texto_ou_nulo(p_intercorrencias), public.fn_texto_ou_nulo(p_orientacoes), v_mapa, auth.uid()
        ) RETURNING id INTO v_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_produtos) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR btrim(COALESCE(v_item->>'produto', '')) = ''
           OR char_length(btrim(v_item->>'produto')) > 120
           OR char_length(btrim(COALESCE(v_item->>'lote', ''))) > 60
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_validade := NULLIF(btrim(COALESCE(v_item->>'validade', '')), '')::date;
            v_qtd := NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric;
            v_insumo := NULLIF(btrim(COALESCE(v_item->>'insumo_id', '')), '')::uuid;
            v_lote_id := NULLIF(btrim(COALESCE(v_item->>'lote_id', '')), '')::uuid;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END;
        IF v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        v_lote := public.fn_texto_ou_nulo(v_item->>'lote');
        v_unidade := public.fn_texto_ou_nulo(v_item->>'unidade');
        IF v_lote_id IS NOT NULL AND v_insumo IS NULL THEN
            RAISE EXCEPTION '%', public.msg('insumos.lote_invalido') USING ERRCODE = 'check_violation';
        END IF;
        IF v_insumo IS NOT NULL THEN
            SELECT * INTO v_ins FROM public.insumos WHERE id = v_insumo AND clinica_id = v_ag.clinica_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION '%', public.msg('insumos.nao_encontrado') USING ERRCODE = 'check_violation';
            END IF;
            v_unidade := v_ins.unidade;
            IF v_lote_id IS NOT NULL THEN
                SELECT * INTO v_lo FROM public.insumo_lotes
                 WHERE id = v_lote_id AND insumo_id = v_insumo AND NOT sem_lote;
                IF NOT FOUND THEN
                    RAISE EXCEPTION '%', public.msg('insumos.lote_invalido') USING ERRCODE = 'check_violation';
                END IF;
                v_lote := v_lo.lote;
                v_validade := v_lo.validade;
            END IF;
        END IF;
        INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, ordem, produto, lote, validade, quantidade,
                                              unidade, insumo_id, lote_id)
        VALUES (v_id, v_ag.clinica_id, v_ordem, btrim(v_item->>'produto'),
                v_lote, v_validade, round(v_qtd, 2), v_unidade, v_insumo, v_lote_id);
        v_ordem := v_ordem + 1;
    END LOOP;

    PERFORM public.fn_insumos_sincronizar(p_agendamento);
    RETURN v_id;
END;
$$;

-- ── 7. Financeiro: Resultado do mês e margem por procedimento ──────────────
-- Corpo da 20261224000000 com: a compra lançada pela entrada (insumo_lote_id)
-- fora das despesas; 'custo_insumos' (consumo, pela data do atendimento) e
-- 'perdas_insumos' (ajustes, pela data do ajuste; contagem a mais reduz).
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
           AND c.insumo_lote_id IS NULL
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
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
        UNION ALL SELECT 'custo_insumos', atual, custo FROM consumo
        UNION ALL SELECT 'perdas_insumos', atual, round(custo, 2) FROM perdas
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'custo_produtos', 'custo_insumos', 'perdas_insumos', 'comissoes',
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

-- Margem por procedimento: atendimentos concluídos no período (pela data do
-- atendimento), receita (valor do atendimento; sessão de pacote costuma vir
-- com valor 0), custo dos insumos e comissão. A margem é a tela que calcula.
CREATE OR REPLACE FUNCTION public.margem_procedimentos(p_clinica UUID, p_de DATE, p_ate DATE)
RETURNS TABLE (
    servico_id UUID, servico_nome TEXT, atendimentos INT, receita NUMERIC, custo_insumos NUMERIC, comissao NUMERIC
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
           COALESCE(sum(a.valor_comissao), 0)::NUMERIC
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

-- ── 8. Alertas do dia ───────────────────────────────────────────────────────
-- Avisa só o que ainda não foi avisado (chave nova); o que se resolveu sai
-- da lista guardada e, se voltar, avisa de novo.
CREATE OR REPLACE FUNCTION public.fn_alertas_insumos()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje   DATE := public.fn_hoje_sp();
    r            RECORD;
    v_partes     TEXT[];
    v_com_alerta UUID[] := '{}';
BEGIN
    FOR r IN
        WITH ins AS (
            SELECT i.clinica_id, i.id, i.estoque_minimo, COALESCE(sum(l.saldo), 0) AS saldo
              FROM public.insumos i
              LEFT JOIN public.insumo_lotes l ON l.insumo_id = i.id
             WHERE i.ativo
             GROUP BY i.id
        ),
        chaves AS (
            SELECT clinica_id, 'b:' || id AS k FROM ins
             WHERE saldo < 0 OR (estoque_minimo > 0 AND saldo <= estoque_minimo)
            UNION ALL
            SELECT l.clinica_id, CASE WHEN l.validade < v_hoje THEN 'x:' ELSE 'v:' END || l.id
              FROM public.insumo_lotes l
              JOIN public.insumos i ON i.id = l.insumo_id AND i.ativo
             WHERE NOT l.sem_lote AND l.saldo > 0 AND l.validade IS NOT NULL AND l.validade <= v_hoje + 30
        )
        SELECT c.clinica_id,
               array_agg(c.k ORDER BY c.k) AS ks,
               count(*) FILTER (WHERE c.k LIKE 'b:%')::INT AS nb,
               count(*) FILTER (WHERE c.k LIKE 'v:%')::INT AS nv,
               count(*) FILTER (WHERE c.k LIKE 'x:%')::INT AS nx,
               e.chaves AS antes
          FROM chaves c
          LEFT JOIN public.insumos_alertas_estado e ON e.clinica_id = c.clinica_id
         GROUP BY c.clinica_id, e.chaves
    LOOP
        IF r.antes IS NULL OR NOT (r.ks <@ r.antes) THEN
            v_partes := ARRAY[]::TEXT[];
            IF r.nb = 1 THEN v_partes := v_partes || '1 insumo com estoque baixo'::TEXT;
            ELSIF r.nb > 1 THEN v_partes := v_partes || (r.nb || ' insumos com estoque baixo'); END IF;
            IF r.nv = 1 THEN v_partes := v_partes || '1 lote vence em até 30 dias'::TEXT;
            ELSIF r.nv > 1 THEN v_partes := v_partes || (r.nv || ' lotes vencem em até 30 dias'); END IF;
            IF r.nx = 1 THEN v_partes := v_partes || '1 lote vencido com saldo'::TEXT;
            ELSIF r.nx > 1 THEN v_partes := v_partes || (r.nx || ' lotes vencidos com saldo'); END IF;

            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            SELECT d.user_id, r.clinica_id, 'Estoque de insumos',
                   array_to_string(v_partes, ', ') || '.',
                   'insumos_alerta',
                   jsonb_build_object(
                       'url', d.url, 'link', d.url,
                       'i18n', jsonb_build_object(
                           'titleKey', 'notificacoes.insumos.title',
                           'msgKey', 'notificacoes.insumos.msg',
                           'params', jsonb_build_object('baixo', r.nb, 'vencendo', r.nv, 'vencidos', r.nx)))
              FROM (
                  SELECT DISTINCT ON (pc.profissional_id) pc.profissional_id AS user_id,
                         CASE WHEN pc.papel = 'admin' THEN '/admin/insumos' ELSE '/profissional/insumos' END AS url
                    FROM public.profissional_clinicas pc
                    JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
                   WHERE pc.clinica_id = r.clinica_id AND pc.ativo
                     AND (pc.papel = 'admin' OR COALESCE((pc.permissoes ->> 'estoque')::boolean, false))
                   ORDER BY pc.profissional_id, (pc.papel = 'admin') DESC
              ) d;
        END IF;

        v_com_alerta := v_com_alerta || r.clinica_id;
        INSERT INTO public.insumos_alertas_estado (clinica_id, chaves, atualizado_em)
        VALUES (r.clinica_id, r.ks, now())
        ON CONFLICT (clinica_id) DO UPDATE SET chaves = EXCLUDED.chaves, atualizado_em = now();
    END LOOP;

    -- Clínica sem nenhum alerta hoje: esquece o que tinha avisado.
    DELETE FROM public.insumos_alertas_estado WHERE NOT (clinica_id = ANY (v_com_alerta));
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'alertas_insumos') THEN
        PERFORM cron.unschedule('alertas_insumos');
    END IF;
END $$;

-- 12:15 UTC = 09:15 em Brasília (depois das avaliações).
SELECT cron.schedule('alertas_insumos', '15 12 * * *', $$SELECT public.fn_alertas_insumos();$$);

-- ── 9. Quem chama ───────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_insumo_mexer(UUID, TEXT, NUMERIC, NUMERIC, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_insumo_lote_sem(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_insumo_baixar(UUID, UUID, NUMERIC, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_insumos_desejo(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_insumos_sincronizar(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_insumos_agendamento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_insumo_custo_atual(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_alertas_insumos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_insumos_sincronizar(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_alertas_insumos() TO service_role;

REVOKE ALL ON FUNCTION public.salvar_insumo(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.excluir_insumo(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_entrada_insumo(UUID, NUMERIC, NUMERIC, TEXT, DATE, TEXT, BOOLEAN, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.excluir_entrada_insumo(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ajustar_estoque_insumo(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.salvar_receita_servico(UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.insumos_da_clinica(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.margem_procedimentos(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_insumo(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_insumo(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_entrada_insumo(UUID, NUMERIC, NUMERIC, TEXT, DATE, TEXT, BOOLEAN, DATE) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_entrada_insumo(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ajustar_estoque_insumo(UUID, NUMERIC, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_receita_servico(UUID, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.insumos_da_clinica(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.margem_procedimentos(UUID, DATE, DATE) TO authenticated, service_role;
