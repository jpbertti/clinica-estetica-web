-- ============================================================================
-- Etapa 6, item 11.3, PR D: mapa de aplicação na evolução
-- ----------------------------------------------------------------------------
-- A profissional marca no desenho (rosto de frente, corpo de frente ou de
-- costas) onde aplicou cada produto e quanto. Os pontos ficam na própria
-- evolução (coluna mapa), gravados pela salvar_evolucao: valem a mesma trava de
-- 24 h, as mesmas permissões e o mesmo log de acesso.
--
-- Cada ponto: {vista, x, y, produto, quantidade, unidade}. x e y em % do
-- desenho (0 a 100). O produto tem de ser um dos produtos da evolução.
-- A cliente não vê o mapa (minhas_evolucoes não muda).
-- ============================================================================

ALTER TABLE public.evolucoes
    ADD COLUMN IF NOT EXISTS mapa JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.evolucoes DROP CONSTRAINT IF EXISTS evolucoes_mapa_lista;
ALTER TABLE public.evolucoes
    ADD CONSTRAINT evolucoes_mapa_lista CHECK (jsonb_typeof(mapa) = 'array' AND jsonb_array_length(mapa) <= 200);

-- A trava de 24 h lista coluna por coluna o que congela: o mapa entra nela.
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
        OR NEW.mapa            IS DISTINCT FROM OLD.mapa
        OR NEW.atualizado_em   IS DISTINCT FROM OLD.atualizado_em) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucoes_trava() FROM PUBLIC, anon, authenticated;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('evolucao.mapa_invalido', 'Confira o mapa de aplicação: até 200 pontos, cada um num dos desenhos, com um dos produtos da evolução e quantidade e unidade válidas.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- A assinatura muda (p_mapa no fim): a de 7 parâmetros sai, senão a chamada
-- antiga ficaria ambígua entre as duas.
DROP FUNCTION IF EXISTS public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB);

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
               ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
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

REVOKE ALL ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB, JSONB) TO authenticated, service_role;
