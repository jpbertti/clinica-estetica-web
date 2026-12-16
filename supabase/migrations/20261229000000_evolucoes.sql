-- ============================================================================
-- Etapa 6, item 11.3, PR A: evolução clínica por sessão, com produto e lote.
--
-- Uma evolução por agendamento: o que foi feito, áreas, parâmetros do
-- aparelho, intercorrências, orientações e os produtos usados (lote,
-- validade, quantidade e unidade).
--
-- Regras:
--   * escrevem só a profissional do atendimento e o admin da clínica, e só
--     pelas funções salvar_evolucao e adicionar_adendo_evolucao. O app não
--     tem INSERT, UPDATE nem DELETE direto nas tabelas;
--   * a evolução trava 24 h depois de criada (fecha_em, gravado pelo banco).
--     Depois disso, nada muda nela nem nos produtos, e a correção é por
--     adendo. O adendo nunca muda nem é apagado;
--   * a evolução não é excluída pelo app. Ela só some junto com a cliente ou
--     a clínica (exclusão de conta). Se o agendamento for apagado, ela fica,
--     com o vínculo nulo;
--   * a equipe da clínica lê pela RLS, como a ficha. A cliente lê as próprias
--     evoluções por minhas_evolucoes, sem os parâmetros do aparelho;
--   * a busca por lote (buscar_lote) é só do admin;
--   * ver, criar, editar e adendo entram em auditoria_acesso (recurso
--     'evolucao').
--
-- Teste: supabase/tests/evolucoes.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.evolucoes (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id       UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id       UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id   UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    servico_id       UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    servico_nome     TEXT,
    data_atendimento TIMESTAMPTZ NOT NULL,
    procedimento     TEXT,
    areas            TEXT[] NOT NULL DEFAULT '{}',
    parametros       JSONB NOT NULL DEFAULT '[]'::jsonb,
    intercorrencias  TEXT,
    orientacoes      TEXT,
    criado_por       UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_em         TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
    CONSTRAINT uq_evolucoes_agendamento UNIQUE (agendamento_id),
    CONSTRAINT chk_evolucoes_textos CHECK (
        char_length(COALESCE(servico_nome, '')) <= 120
        AND char_length(COALESCE(procedimento, '')) <= 2000
        AND char_length(COALESCE(intercorrencias, '')) <= 2000
        AND char_length(COALESCE(orientacoes, '')) <= 2000
        AND cardinality(areas) <= 30
        AND jsonb_typeof(parametros) = 'array'
        AND jsonb_array_length(parametros) <= 30
    )
);
CREATE INDEX IF NOT EXISTS idx_evolucoes_cliente
    ON public.evolucoes (clinica_id, cliente_id, data_atendimento DESC);

CREATE TABLE IF NOT EXISTS public.evolucao_produtos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evolucao_id UUID NOT NULL REFERENCES public.evolucoes(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ordem       INT NOT NULL DEFAULT 0,
    produto     TEXT NOT NULL CHECK (char_length(btrim(produto)) BETWEEN 1 AND 120),
    lote        TEXT CHECK (lote IS NULL OR char_length(lote) BETWEEN 1 AND 60),
    validade    DATE,
    quantidade  NUMERIC(10,2) CHECK (quantidade IS NULL OR (quantidade > 0 AND quantidade <= 99999)),
    unidade     TEXT CHECK (unidade IS NULL OR unidade IN ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade'))
);
CREATE INDEX IF NOT EXISTS idx_evolucao_produtos_evolucao
    ON public.evolucao_produtos (evolucao_id, ordem);
CREATE INDEX IF NOT EXISTS idx_evolucao_produtos_lote
    ON public.evolucao_produtos (clinica_id, upper(lote) text_pattern_ops) WHERE lote IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.evolucao_adendos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evolucao_id UUID NOT NULL REFERENCES public.evolucoes(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    autor_id    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    texto       TEXT NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 2000),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evolucao_adendos_evolucao
    ON public.evolucao_adendos (evolucao_id, criado_em);

-- ── 2. Quem lê e quem escreve ───────────────────────────────────────────────
-- Leitura: a equipe da clínica e o super admin. A cliente lê pela função
-- minhas_evolucoes (sem os parâmetros do aparelho). Escrita: só pelas funções.
ALTER TABLE public.evolucoes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evolucao_produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evolucao_adendos  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.evolucoes, public.evolucao_produtos, public.evolucao_adendos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.evolucoes, public.evolucao_produtos, public.evolucao_adendos TO authenticated;

DROP POLICY IF EXISTS "Evolucoes: ver" ON public.evolucoes;
CREATE POLICY "Evolucoes: ver" ON public.evolucoes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "EvolucaoProdutos: ver" ON public.evolucao_produtos;
CREATE POLICY "EvolucaoProdutos: ver" ON public.evolucao_produtos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "EvolucaoAdendos: ver" ON public.evolucao_adendos;
CREATE POLICY "EvolucaoAdendos: ver" ON public.evolucao_adendos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ── 3. Trava de 24 h (vale até para as funções do banco) ────────────────────
-- Depois de fecha_em, a evolução não muda. A exceção são as chaves que o
-- próprio banco zera quando o agendamento, o serviço ou a pessoa somem
-- (ON DELETE SET NULL). Identidade, criação e prazo nunca mudam.
CREATE OR REPLACE FUNCTION public.trg_evolucoes_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.clinica_id <> OLD.clinica_id OR NEW.cliente_id <> OLD.cliente_id
       OR NEW.criado_em <> OLD.criado_em OR NEW.fecha_em <> OLD.fecha_em
       OR NEW.data_atendimento <> OLD.data_atendimento
       OR NEW.criado_por IS DISTINCT FROM OLD.criado_por AND NEW.criado_por IS NOT NULL
       OR NEW.agendamento_id IS DISTINCT FROM OLD.agendamento_id AND NEW.agendamento_id IS NOT NULL
       OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id AND NEW.profissional_id IS NOT NULL
       OR NEW.servico_id IS DISTINCT FROM OLD.servico_id AND NEW.servico_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.fecha_em <= now() AND (
           NEW.servico_nome    IS DISTINCT FROM OLD.servico_nome
        OR NEW.procedimento    IS DISTINCT FROM OLD.procedimento
        OR NEW.areas           IS DISTINCT FROM OLD.areas
        OR NEW.parametros      IS DISTINCT FROM OLD.parametros
        OR NEW.intercorrencias IS DISTINCT FROM OLD.intercorrencias
        OR NEW.orientacoes     IS DISTINCT FROM OLD.orientacoes
        OR NEW.atualizado_em   IS DISTINCT FROM OLD.atualizado_em) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucoes_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucoes_trava ON public.evolucoes;
CREATE TRIGGER trg_evolucoes_trava
    BEFORE UPDATE ON public.evolucoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucoes_trava();

-- Produto de evolução travada não entra, não muda e não sai. A exclusão em
-- cascata (cliente, clínica ou a própria evolução excluídas) passa: ela vem
-- de dentro do gatilho de chave estrangeira, com pg_trigger_depth() > 1.
CREATE OR REPLACE FUNCTION public.trg_evolucao_produtos_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_evolucao UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.evolucao_id ELSE OLD.evolucao_id END;
    v_fecha    TIMESTAMPTZ;
BEGIN
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    SELECT e.fecha_em INTO v_fecha FROM public.evolucoes e WHERE e.id = v_evolucao;
    IF FOUND AND v_fecha <= now() THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.evolucao_id <> OLD.evolucao_id OR NEW.clinica_id <> OLD.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucao_produtos_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucao_produtos_trava ON public.evolucao_produtos;
CREATE TRIGGER trg_evolucao_produtos_trava
    BEFORE INSERT OR UPDATE OR DELETE ON public.evolucao_produtos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucao_produtos_trava();

-- O adendo nunca muda (só a chave do autor, zerada pelo banco).
CREATE OR REPLACE FUNCTION public.trg_evolucao_adendos_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.evolucao_id <> OLD.evolucao_id OR NEW.clinica_id <> OLD.clinica_id
       OR NEW.texto <> OLD.texto OR NEW.criado_em <> OLD.criado_em
       OR (NEW.autor_id IS DISTINCT FROM OLD.autor_id AND NEW.autor_id IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucao_adendos_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucao_adendos_trava ON public.evolucao_adendos;
CREATE TRIGGER trg_evolucao_adendos_trava
    BEFORE UPDATE ON public.evolucao_adendos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucao_adendos_trava();

-- ── 4. Log de acesso ────────────────────────────────────────────────────────
ALTER TABLE public.auditoria_acesso DROP CONSTRAINT IF EXISTS auditoria_acesso_recurso_check;
ALTER TABLE public.auditoria_acesso ADD CONSTRAINT auditoria_acesso_recurso_check
    CHECK (recurso IN ('ficha', 'termo', 'fotos', 'evolucao'));
ALTER TABLE public.auditoria_acesso DROP CONSTRAINT IF EXISTS auditoria_acesso_acao_check;
ALTER TABLE public.auditoria_acesso ADD CONSTRAINT auditoria_acesso_acao_check
    CHECK (acao IN ('ver', 'criar', 'editar', 'excluir', 'adendo'));

CREATE OR REPLACE FUNCTION public.trg_auditoria_prontuario()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_recurso TEXT;
    v_acao    TEXT;
    v_linha   RECORD;
BEGIN
    v_recurso := CASE TG_TABLE_NAME
        WHEN 'fichas_anamnese'  THEN 'ficha'
        WHEN 'termos_assinados' THEN 'termo'
        WHEN 'fotos_sessoes'    THEN 'fotos'
        WHEN 'evolucoes'        THEN 'evolucao'
    END;
    v_acao := CASE TG_OP WHEN 'INSERT' THEN 'criar' WHEN 'UPDATE' THEN 'editar' ELSE 'excluir' END;
    IF TG_OP = 'DELETE' THEN v_linha := OLD; ELSE v_linha := NEW; END IF;
    PERFORM public.auditoria_acesso_gravar(v_linha.clinica_id, v_linha.cliente_id, v_recurso, v_linha.id, v_acao);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_prontuario() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucoes_auditoria ON public.evolucoes;
CREATE TRIGGER trg_evolucoes_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.evolucoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(p_recurso TEXT, p_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r RECORD;
BEGIN
    IF p_recurso NOT IN ('ficha', 'termo', 'fotos', 'evolucao') THEN
        RAISE EXCEPTION '%', public.msg('prontuario.recurso_invalido', p_recurso) USING ERRCODE = '22023';
    END IF;
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN;
    END IF;
    IF cardinality(p_ids) > 200 THEN
        RAISE EXCEPTION '%', public.msg('prontuario.ids_demais') USING ERRCODE = '22023';
    END IF;

    FOR r IN EXECUTE format(
        'SELECT DISTINCT id, clinica_id, cliente_id FROM public.%I WHERE id = ANY($1)',
        CASE p_recurso WHEN 'ficha'    THEN 'fichas_anamnese'
                       WHEN 'termo'    THEN 'termos_assinados'
                       WHEN 'evolucao' THEN 'evolucoes'
                       ELSE 'fotos_sessoes' END)
        USING p_ids
    LOOP
        IF public.is_clinic_member(r.clinica_id) OR public.is_super_admin() THEN
            PERFORM public.auditoria_acesso_gravar(r.clinica_id, r.cliente_id, p_recurso, r.id, 'ver');
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) TO authenticated;

-- ── 5. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('evolucao.sem_permissao', 'Só a profissional do atendimento ou o administrador da clínica registra a evolução.'),
    ('evolucao.agendamento_invalido', 'A evolução só é registrada em atendimento que já começou e não foi cancelado nem marcado como falta.'),
    ('evolucao.invalida', 'Confira a evolução: textos de até 2.000 letras, até 30 áreas e 30 parâmetros, e até 20 produtos com nome, lote de até 60 letras, validade, quantidade e unidade válidas.'),
    ('evolucao.fechada', 'Esta evolução já fechou (24 horas depois de criada). Para corrigir, adicione um adendo.'),
    ('evolucao.nao_encontrada', 'Evolução não encontrada.'),
    ('evolucao.adendo_invalido', 'Escreva o adendo (até 2.000 letras).'),
    ('evolucao.adendo_cedo', 'A evolução ainda pode ser editada. O adendo fica disponível depois que ela fechar.'),
    ('evolucao.so_admin', 'Só o administrador da clínica busca por lote.'),
    ('evolucao.lote_curto', 'Digite pelo menos 3 letras ou números do lote.'),
    ('prontuario.recurso_invalido', 'Recurso inválido: %'),
    ('prontuario.ids_demais', 'Ids demais (máximo 200).')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 6. Funções ──────────────────────────────────────────────────────────────
-- Texto opcional: espaços nas pontas saem; vazio vira nulo.
CREATE OR REPLACE FUNCTION public.fn_texto_ou_nulo(p TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT NULLIF(btrim(COALESCE(p, '')), '') $$;
REVOKE ALL ON FUNCTION public.fn_texto_ou_nulo(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_texto_ou_nulo(TEXT) TO authenticated, service_role;

-- Cria ou atualiza a evolução do agendamento. Produtos e parâmetros chegam
-- como listas JSON:
--   p_parametros: [{"nome": "Fluência", "valor": "18 J/cm²"}, ...]
--   p_produtos:   [{"produto": "...", "lote": "...", "validade": "2027-08-31",
--                   "quantidade": 24, "unidade": "U"}, ...]
-- A lista de produtos substitui a anterior. Devolve o id da evolução.
CREATE OR REPLACE FUNCTION public.salvar_evolucao(
    p_agendamento     UUID,
    p_procedimento    TEXT DEFAULT NULL,
    p_areas           TEXT[] DEFAULT '{}',
    p_parametros      JSONB DEFAULT '[]'::jsonb,
    p_intercorrencias TEXT DEFAULT NULL,
    p_orientacoes     TEXT DEFAULT NULL,
    p_produtos        JSONB DEFAULT '[]'::jsonb
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag       public.agendamentos;
    v_ev       public.evolucoes;
    v_areas    TEXT[];
    v_params   JSONB;
    v_id       UUID;
    v_item     JSONB;
    v_ordem    INT := 0;
    v_validade DATE;
    v_qtd      NUMERIC;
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
            atualizado_em   = now()
         WHERE id = v_ev.id;
        v_id := v_ev.id;
        DELETE FROM public.evolucao_produtos WHERE evolucao_id = v_id;
    ELSE
        INSERT INTO public.evolucoes (
            clinica_id, cliente_id, profissional_id, agendamento_id, servico_id, servico_nome,
            data_atendimento, procedimento, areas, parametros, intercorrencias, orientacoes, criado_por
        ) VALUES (
            v_ag.clinica_id, v_ag.cliente_id, v_ag.profissional_id, v_ag.id, v_ag.servico_id,
            (SELECT left(s.nome, 120) FROM public.servicos s WHERE s.id = v_ag.servico_id),
            v_ag.data_hora, public.fn_texto_ou_nulo(p_procedimento), v_areas, v_params,
            public.fn_texto_ou_nulo(p_intercorrencias), public.fn_texto_ou_nulo(p_orientacoes), auth.uid()
        ) RETURNING id INTO v_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_produtos) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR btrim(COALESCE(v_item->>'produto', '')) = ''
           OR char_length(btrim(v_item->>'produto')) > 120
           OR char_length(btrim(COALESCE(v_item->>'lote', ''))) > 60
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_validade := NULLIF(btrim(COALESCE(v_item->>'validade', '')), '')::date;
            v_qtd := NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END;
        IF v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, ordem, produto, lote, validade, quantidade, unidade)
        VALUES (v_id, v_ag.clinica_id, v_ordem, btrim(v_item->>'produto'),
                public.fn_texto_ou_nulo(v_item->>'lote'), v_validade, round(v_qtd, 2),
                public.fn_texto_ou_nulo(v_item->>'unidade'));
        v_ordem := v_ordem + 1;
    END LOOP;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB) TO authenticated, service_role;

-- Adendo: correção de evolução já fechada. Mesmas pessoas que editam:
-- a profissional do atendimento ou o admin. Devolve o id do adendo.
CREATE OR REPLACE FUNCTION public.adicionar_adendo_evolucao(p_evolucao UUID, p_texto TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ev public.evolucoes;
    v_id UUID;
BEGIN
    SELECT * INTO v_ev FROM public.evolucoes WHERE id = p_evolucao;
    IF NOT FOUND OR NOT (public.is_clinic_member(v_ev.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ev.clinica_id)
            OR (auth.uid() = v_ev.profissional_id AND public.is_clinic_member(v_ev.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ev.fecha_em > now() THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_cedo') USING ERRCODE = 'check_violation';
    END IF;
    IF public.fn_texto_ou_nulo(p_texto) IS NULL OR char_length(btrim(p_texto)) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.evolucao_adendos (evolucao_id, clinica_id, autor_id, texto)
    VALUES (v_ev.id, v_ev.clinica_id, auth.uid(), btrim(p_texto))
    RETURNING id INTO v_id;
    PERFORM public.auditoria_acesso_gravar(v_ev.clinica_id, v_ev.cliente_id, 'evolucao', v_ev.id, 'adendo');
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.adicionar_adendo_evolucao(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adicionar_adendo_evolucao(UUID, TEXT) TO authenticated, service_role;

-- A cliente lê as próprias evoluções (só leitura, sem os parâmetros do
-- aparelho), com produtos e adendos. p_clinica filtra por uma clínica.
CREATE OR REPLACE FUNCTION public.minhas_evolucoes(p_clinica UUID DEFAULT NULL)
RETURNS TABLE (
    id                UUID,
    clinica_id        UUID,
    clinica_nome      TEXT,
    agendamento_id    UUID,
    data_atendimento  TIMESTAMPTZ,
    profissional_nome TEXT,
    servico_nome      TEXT,
    procedimento      TEXT,
    areas             TEXT[],
    intercorrencias   TEXT,
    orientacoes       TEXT,
    produtos          JSONB,
    adendos           JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT e.id, e.clinica_id, c.nome_comercial, e.agendamento_id, e.data_atendimento, pr.nome_completo,
           e.servico_nome, e.procedimento, e.areas, e.intercorrencias, e.orientacoes,
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
                        'produto', p.produto, 'lote', p.lote, 'validade', p.validade,
                        'quantidade', p.quantidade, 'unidade', p.unidade) ORDER BY p.ordem)
                       FROM public.evolucao_produtos p WHERE p.evolucao_id = e.id), '[]'::jsonb),
           COALESCE((SELECT jsonb_agg(jsonb_build_object('texto', a.texto, 'criado_em', a.criado_em)
                                      ORDER BY a.criado_em)
                       FROM public.evolucao_adendos a WHERE a.evolucao_id = e.id), '[]'::jsonb)
      FROM public.evolucoes e
      JOIN public.clinicas c ON c.id = e.clinica_id
      LEFT JOIN public.perfis pr ON pr.id = e.profissional_id
     WHERE auth.uid() IS NOT NULL
       AND e.cliente_id = auth.uid()
       AND (p_clinica IS NULL OR e.clinica_id = p_clinica)
     ORDER BY e.data_atendimento DESC
     LIMIT 500;
$$;
REVOKE ALL ON FUNCTION public.minhas_evolucoes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_evolucoes(UUID) TO authenticated, service_role;

-- Busca por lote (recall): quem recebeu, quando, quem aplicou e quanto.
-- Só o admin. O lote é comparado sem diferença de maiúsculas, pelo começo
-- (mínimo 3 letras). Cada evolução encontrada entra no log como 'ver'.
CREATE OR REPLACE FUNCTION public.buscar_lote(p_clinica UUID, p_lote TEXT)
RETURNS TABLE (
    evolucao_id       UUID,
    cliente_id        UUID,
    cliente_nome      TEXT,
    data_atendimento  TIMESTAMPTZ,
    profissional_nome TEXT,
    produto           TEXT,
    lote              TEXT,
    validade          DATE,
    quantidade        NUMERIC,
    unidade           TEXT
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_lote TEXT := upper(btrim(COALESCE(p_lote, '')));
    r      RECORD;
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.so_admin') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF char_length(v_lote) < 3 OR char_length(v_lote) > 60 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.lote_curto') USING ERRCODE = 'check_violation';
    END IF;
    v_lote := replace(replace(replace(v_lote, '\', '\\'), '%', '\%'), '_', '\_');

    FOR r IN
        SELECT e.id AS ev, e.cliente_id AS cli, cl.nome_completo AS cli_nome, e.data_atendimento AS dt,
               pr.nome_completo AS prof_nome, p.produto AS prod, p.lote AS lt, p.validade AS val,
               p.quantidade AS qtd, p.unidade AS un
          FROM public.evolucao_produtos p
          JOIN public.evolucoes e ON e.id = p.evolucao_id
          LEFT JOIN public.perfis cl ON cl.id = e.cliente_id
          LEFT JOIN public.perfis pr ON pr.id = e.profissional_id
         WHERE p.clinica_id = p_clinica
           AND p.lote IS NOT NULL
           AND upper(p.lote) LIKE v_lote || '%'
         ORDER BY e.data_atendimento DESC, p.ordem
         LIMIT 500
    LOOP
        PERFORM public.auditoria_acesso_gravar(p_clinica, r.cli, 'evolucao', r.ev, 'ver');
        evolucao_id := r.ev; cliente_id := r.cli; cliente_nome := r.cli_nome; data_atendimento := r.dt;
        profissional_nome := r.prof_nome; produto := r.prod; lote := r.lt; validade := r.val;
        quantidade := r.qtd; unidade := r.un;
        RETURN NEXT;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_lote(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_lote(UUID, TEXT) TO authenticated, service_role;
