-- ============================================================================
-- Item 14.4: orientações pós-procedimento e receituário (banco).
--
-- A clínica escreve, por serviço, os cuidados depois do procedimento e os
-- produtos para usar em casa. Quando o atendimento é concluído, a cliente
-- recebe as orientações pelo app (notificação com push) e por e-mail, e elas
-- ficam guardadas no perfil dela.
--
-- Regras (escopo aprovado em 21/12/2026):
--   * orientacoes_modelo: título, texto e a lista "Para usar em casa"
--     (produtos: [{nome, uso, produto_id?}], até 20). Como os modelos de
--     termo, admin e profissional criam; o modelo pode ser compartilhado com
--     a equipe; muda e apaga o admin ou quem criou. Só pelas RPCs.
--   * orientacoes_modelo_servicos: um modelo ativo por serviço. Só modelo
--     compartilhado e ativo tem serviços (ele vale para todos os atendimentos
--     do serviço).
--   * orientacoes_enviadas: a cópia congelada do que a cliente recebeu
--     (variáveis já trocadas), com origem 'automatico' (na conclusão do
--     atendimento, uma vez por atendimento) ou 'manual' (enviar_orientacoes,
--     com o texto ajustado; até 5 por atendimento). Ninguém altera; a cliente
--     só marca como lida.
--   * Variáveis: {{cliente}} (primeiro nome), {{servico}}, {{profissional}},
--     {{clinica}} e {{data}} (DD/MM/AAAA, do atendimento).
--   * "Não quero receber" dos retornos não bloqueia: as orientações fazem
--     parte do atendimento. O e-mail entra no limite diário dos avisos (80
--     por dia, fn_emails_avisos_hoje); a notificação sai sempre.
--   * Sem trava de plano.
--
-- Teste: supabase/tests/orientacoes_pos.sql
-- ============================================================================

-- ── 1. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orientacoes.sem_permissao', 'Você não tem permissão para mudar este modelo de orientações.'),
    ('orientacoes.nao_encontrado', 'Modelo de orientações não encontrado.'),
    ('orientacoes.titulo_invalido', 'Informe um título de até 120 caracteres, numa linha só.'),
    ('orientacoes.texto_invalido', 'Escreva as orientações (até 5.000 caracteres).'),
    ('orientacoes.produtos_invalidos', 'Confira os produtos para usar em casa: até 20, cada um com nome de até 120 caracteres e modo de uso de até 300.'),
    ('orientacoes.servico_invalido', 'Um dos serviços escolhidos não é desta clínica.'),
    ('orientacoes.servico_em_uso', 'Um dos serviços escolhidos já tem outro modelo de orientações. Tire o serviço do outro modelo antes.'),
    ('orientacoes.privado_sem_servico', 'Para ligar o modelo a serviços, compartilhe o modelo com a equipe.'),
    ('orientacoes.sem_permissao_envio', 'Só a profissional do atendimento ou o administrador da clínica envia as orientações.'),
    ('orientacoes.atendimento_invalido', 'Atendimento não encontrado.'),
    ('orientacoes.atendimento_nao_concluido', 'As orientações saem depois que o atendimento é concluído.'),
    ('orientacoes.limite_envios', 'Este atendimento já recebeu orientações 5 vezes.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 2. Modelos ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orientacoes_modelo (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id    UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo        TEXT NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 120 AND titulo !~ '[\r\n]'),
    texto         TEXT NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 5000),
    produtos      JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(produtos) = 'array'),
    ativo         BOOLEAN NOT NULL DEFAULT true,
    compartilhado BOOLEAN NOT NULL DEFAULT true,
    criado_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL DEFAULT auth.uid(),
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orientacoes_modelo_clinica
    ON public.orientacoes_modelo(clinica_id, titulo);
COMMENT ON TABLE public.orientacoes_modelo IS
    'Modelos de orientações pós-procedimento da clínica (14.4). Grava só pelas RPCs.';

ALTER TABLE public.orientacoes_modelo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orientacoes_modelo FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orientacoes_modelo TO authenticated;
GRANT ALL ON public.orientacoes_modelo TO service_role;
DROP POLICY IF EXISTS "OrientacoesModelo: ver" ON public.orientacoes_modelo;
CREATE POLICY "OrientacoesModelo: ver" ON public.orientacoes_modelo
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_clinic_member(clinica_id) AND (compartilhado OR criado_por = auth.uid()))
    );

CREATE TABLE IF NOT EXISTS public.orientacoes_modelo_servicos (
    modelo_id   UUID NOT NULL REFERENCES public.orientacoes_modelo(id) ON DELETE CASCADE,
    servico_id  UUID NOT NULL REFERENCES public.servicos(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    PRIMARY KEY (modelo_id, servico_id)
);
-- Um modelo por serviço.
CREATE UNIQUE INDEX IF NOT EXISTS uq_orientacoes_modelo_servico
    ON public.orientacoes_modelo_servicos(servico_id);

ALTER TABLE public.orientacoes_modelo_servicos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orientacoes_modelo_servicos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orientacoes_modelo_servicos TO authenticated;
GRANT ALL ON public.orientacoes_modelo_servicos TO service_role;
DROP POLICY IF EXISTS "OrientacoesServicos: ver" ON public.orientacoes_modelo_servicos;
CREATE POLICY "OrientacoesServicos: ver" ON public.orientacoes_modelo_servicos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ── 3. O que a cliente recebeu ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orientacoes_enviadas (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id        UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id        UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    agendamento_id    UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    profissional_id   UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    modelo_id         UUID REFERENCES public.orientacoes_modelo(id) ON DELETE SET NULL,
    -- Nomes guardados no envio: a cliente lê sem precisar ler outras tabelas.
    clinica_nome      TEXT NOT NULL,
    servico_nome      TEXT,
    profissional_nome TEXT,
    data_atendimento  TIMESTAMPTZ,
    titulo            TEXT NOT NULL,
    texto             TEXT NOT NULL,
    produtos          JSONB NOT NULL DEFAULT '[]'::jsonb,
    origem            TEXT NOT NULL CHECK (origem IN ('automatico', 'manual')),
    enviado_por       UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    -- O e-mail foi pedido à send-email (o envio em si fica no log do Resend).
    email             BOOLEAN NOT NULL DEFAULT false,
    lida_em           TIMESTAMPTZ,
    criado_em         TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Sozinha, uma vez por atendimento (concluir, desfazer e concluir não repete).
CREATE UNIQUE INDEX IF NOT EXISTS uq_orientacoes_automatico
    ON public.orientacoes_enviadas(agendamento_id) WHERE origem = 'automatico';
CREATE INDEX IF NOT EXISTS idx_orientacoes_enviadas_cliente
    ON public.orientacoes_enviadas(cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_orientacoes_enviadas_clinica
    ON public.orientacoes_enviadas(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_orientacoes_enviadas_agendamento
    ON public.orientacoes_enviadas(agendamento_id);
CREATE INDEX IF NOT EXISTS idx_orientacoes_enviadas_dia
    ON public.orientacoes_enviadas(criado_em) WHERE email;
COMMENT ON TABLE public.orientacoes_enviadas IS
    'Orientações pós-procedimento que a cliente recebeu (14.4): cópia congelada, sem alteração.';

ALTER TABLE public.orientacoes_enviadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orientacoes_enviadas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orientacoes_enviadas TO authenticated;
GRANT ALL ON public.orientacoes_enviadas TO service_role;
DROP POLICY IF EXISTS "OrientacoesEnviadas: ver" ON public.orientacoes_enviadas;
CREATE POLICY "OrientacoesEnviadas: ver" ON public.orientacoes_enviadas
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ── 4. Conferências e texto ─────────────────────────────────────────────────
-- A lista "Para usar em casa" normalizada ([{nome, uso, produto_id?}]); NULL
-- se algo não vale. O produto do catálogo precisa ser da clínica.
CREATE OR REPLACE FUNCTION public.fn_orientacoes_produtos(p_clinica UUID, p JSONB)
RETURNS JSONB
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
    v_saida JSONB := '[]'::jsonb;
    r       JSONB;
    v_nome  TEXT;
    v_uso   TEXT;
    v_prod  UUID;
BEGIN
    IF p IS NULL OR jsonb_typeof(p) = 'null' THEN
        RETURN '[]'::jsonb;
    END IF;
    IF jsonb_typeof(p) <> 'array' OR jsonb_array_length(p) > 20 THEN
        RETURN NULL;
    END IF;
    FOR r IN SELECT value FROM jsonb_array_elements(p) LOOP
        IF jsonb_typeof(r) <> 'object' THEN
            RETURN NULL;
        END IF;
        v_nome := btrim(regexp_replace(COALESCE(r->>'nome', ''), '\s+', ' ', 'g'));
        v_uso  := btrim(COALESCE(r->>'uso', ''));
        IF char_length(v_nome) NOT BETWEEN 1 AND 120 OR char_length(v_uso) > 300 THEN
            RETURN NULL;
        END IF;
        v_prod := NULL;
        IF NULLIF(r->>'produto_id', '') IS NOT NULL THEN
            IF r->>'produto_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
                RETURN NULL;
            END IF;
            v_prod := (r->>'produto_id')::uuid;
            IF NOT EXISTS (SELECT 1 FROM public.produtos pr WHERE pr.id = v_prod AND pr.clinica_id = p_clinica) THEN
                RETURN NULL;
            END IF;
        END IF;
        v_saida := v_saida || jsonb_build_array(
            jsonb_build_object('nome', v_nome, 'uso', v_uso)
            || CASE WHEN v_prod IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('produto_id', v_prod) END);
    END LOOP;
    RETURN v_saida;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orientacoes_produtos(UUID, JSONB) FROM PUBLIC, anon, authenticated;

-- Troca as variáveis do texto.
CREATE OR REPLACE FUNCTION public.fn_orientacoes_texto(
    p_texto TEXT, p_cliente TEXT, p_servico TEXT, p_profissional TEXT, p_clinica TEXT, p_data TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT replace(replace(replace(replace(replace(p_texto,
        '{{cliente}}', COALESCE(split_part(btrim(p_cliente), ' ', 1), '')),
        '{{servico}}', COALESCE(p_servico, '')),
        '{{profissional}}', COALESCE(split_part(btrim(p_profissional), ' ', 1), '')),
        '{{clinica}}', COALESCE(p_clinica, '')),
        '{{data}}', COALESCE(to_char(p_data AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'), ''));
$$;
REVOKE ALL ON FUNCTION public.fn_orientacoes_texto(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orientacoes_texto(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated, service_role;

-- ── 5. Salvar e apagar o modelo ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.salvar_orientacao_modelo(
    p_clinica       UUID,
    p_id            UUID,
    p_titulo        TEXT,
    p_texto         TEXT,
    p_produtos      JSONB,
    p_servicos      UUID[],
    p_ativo         BOOLEAN DEFAULT true,
    p_compartilhado BOOLEAN DEFAULT true
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_atual    public.orientacoes_modelo;
    v_id       UUID;
    v_titulo   TEXT := btrim(regexp_replace(COALESCE(p_titulo, ''), '\s+', ' ', 'g'));
    v_texto    TEXT := btrim(COALESCE(p_texto, ''));
    v_produtos JSONB := public.fn_orientacoes_produtos(p_clinica, p_produtos);
    v_servicos UUID[] := ARRAY(SELECT DISTINCT s FROM unnest(COALESCE(p_servicos, '{}'::uuid[])) s WHERE s IS NOT NULL);
    v_ativo    BOOLEAN := COALESCE(p_ativo, true);
    v_comp     BOOLEAN := COALESCE(p_compartilhado, true);
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.sem_permissao') USING ERRCODE = '42501';
    END IF;

    IF p_id IS NOT NULL THEN
        SELECT * INTO v_atual FROM public.orientacoes_modelo WHERE id = p_id FOR UPDATE;
        IF v_atual.id IS NULL OR v_atual.clinica_id <> p_clinica THEN
            RAISE EXCEPTION '%', public.msg('orientacoes.nao_encontrado') USING ERRCODE = 'P0002';
        END IF;
        IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()
                OR v_atual.criado_por = auth.uid()) THEN
            RAISE EXCEPTION '%', public.msg('orientacoes.sem_permissao') USING ERRCODE = '42501';
        END IF;
    END IF;

    IF char_length(v_titulo) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.titulo_invalido') USING ERRCODE = '22023';
    END IF;
    IF char_length(v_texto) NOT BETWEEN 1 AND 5000 THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.texto_invalido') USING ERRCODE = '22023';
    END IF;
    IF v_produtos IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.produtos_invalidos') USING ERRCODE = '22023';
    END IF;

    -- Modelo desligado não envia: fica sem serviços.
    IF NOT v_ativo THEN
        v_servicos := '{}'::uuid[];
    END IF;
    IF cardinality(v_servicos) > 0 AND NOT v_comp THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.privado_sem_servico') USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_servicos) s
                WHERE NOT EXISTS (SELECT 1 FROM public.servicos sv WHERE sv.id = s AND sv.clinica_id = p_clinica)) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.servico_invalido') USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.orientacoes_modelo_servicos ms
                WHERE ms.servico_id = ANY (v_servicos) AND ms.modelo_id IS DISTINCT FROM p_id) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.servico_em_uso') USING ERRCODE = 'unique_violation';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.orientacoes_modelo (clinica_id, titulo, texto, produtos, ativo, compartilhado, criado_por)
        VALUES (p_clinica, v_titulo, v_texto, v_produtos, v_ativo, v_comp, auth.uid())
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.orientacoes_modelo
           SET titulo = v_titulo, texto = v_texto, produtos = v_produtos,
               ativo = v_ativo, compartilhado = v_comp, atualizado_em = now()
         WHERE id = p_id;
        v_id := p_id;
    END IF;

    DELETE FROM public.orientacoes_modelo_servicos
     WHERE modelo_id = v_id AND NOT (servico_id = ANY (v_servicos));
    INSERT INTO public.orientacoes_modelo_servicos (modelo_id, servico_id, clinica_id)
    SELECT v_id, s, p_clinica FROM unnest(v_servicos) s
    ON CONFLICT (modelo_id, servico_id) DO NOTHING;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_orientacao_modelo(UUID, UUID, TEXT, TEXT, JSONB, UUID[], BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_orientacao_modelo(UUID, UUID, TEXT, TEXT, JSONB, UUID[], BOOLEAN, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.excluir_orientacao_modelo(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.orientacoes_modelo;
BEGIN
    SELECT * INTO v FROM public.orientacoes_modelo WHERE id = p_id;
    IF auth.uid() IS NULL OR v.id IS NULL OR NOT public.is_clinic_member(v.clinica_id) AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.nao_encontrado') USING ERRCODE = 'P0002';
    END IF;
    IF NOT (public.is_clinic_admin(v.clinica_id) OR public.is_super_admin() OR v.criado_por = auth.uid()) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.sem_permissao') USING ERRCODE = '42501';
    END IF;
    -- O que já foi enviado fica (modelo_id vira NULL).
    DELETE FROM public.orientacoes_modelo WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_orientacao_modelo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_orientacao_modelo(UUID) TO authenticated;

-- ── 6. Limite diário dos e-mails de aviso, agora com as orientações ────────
CREATE OR REPLACE FUNCTION public.fn_emails_avisos_hoje()
RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH inicio AS (SELECT public.fn_hoje_sp()::timestamp AT TIME ZONE 'America/Sao_Paulo' AS t)
    SELECT ((SELECT count(*) FROM public.retornos_contatos, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.orcamentos, inicio WHERE lembrete_enviado_em >= inicio.t)
          + (SELECT count(*) FROM public.aniversarios_envios, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.orientacoes_enviadas, inicio WHERE email AND criado_em >= inicio.t))::int;
$$;
REVOKE ALL ON FUNCTION public.fn_emails_avisos_hoje() FROM PUBLIC, anon, authenticated;

-- ── 7. Registrar o envio (interno) ──────────────────────────────────────────
-- Grava a cópia, a notificação e pede o e-mail. Devolve o id, ou NULL quando
-- o envio automático deste atendimento já existe.
CREATE OR REPLACE FUNCTION public.fn_orientacoes_registrar(
    p_agendamento UUID,
    p_modelo      UUID,
    p_titulo      TEXT,
    p_texto       TEXT,
    p_produtos    JSONB,
    p_origem      TEXT,
    p_autor       UUID
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c_limite_emails CONSTANT INT := 80;
    v_ag    RECORD;
    v_id    UUID;
    v_email BOOLEAN := false;
    v_url   TEXT;
BEGIN
    SELECT a.id, a.clinica_id, a.cliente_id, a.profissional_id, a.data_hora,
           s.nome AS servico, pp.nome_completo AS profissional,
           cl.nome_comercial AS clinica, pc.nome_completo AS cliente, pc.email
      INTO v_ag
      FROM public.agendamentos a
      JOIN public.clinicas cl ON cl.id = a.clinica_id
      JOIN public.perfis pc ON pc.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis pp ON pp.id = a.profissional_id
     WHERE a.id = p_agendamento;
    IF v_ag.id IS NULL OR v_ag.cliente_id IS NULL THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.orientacoes_enviadas (
        clinica_id, cliente_id, agendamento_id, profissional_id, modelo_id,
        clinica_nome, servico_nome, profissional_nome, data_atendimento,
        titulo, texto, produtos, origem, enviado_por)
    VALUES (
        v_ag.clinica_id, v_ag.cliente_id, v_ag.id, v_ag.profissional_id, p_modelo,
        v_ag.clinica, v_ag.servico, v_ag.profissional, v_ag.data_hora,
        public.fn_orientacoes_texto(p_titulo, v_ag.cliente, v_ag.servico, v_ag.profissional, v_ag.clinica, v_ag.data_hora),
        public.fn_orientacoes_texto(p_texto, v_ag.cliente, v_ag.servico, v_ag.profissional, v_ag.clinica, v_ag.data_hora),
        COALESCE(p_produtos, '[]'::jsonb), p_origem, p_autor)
    ON CONFLICT (agendamento_id) WHERE origem = 'automatico' DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN NULL;
    END IF;

    v_url := '/minhas-orientacoes/' || v_id;
    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (v_ag.cliente_id, v_ag.clinica_id, 'Cuidados depois do atendimento',
            COALESCE(NULLIF(split_part(btrim(v_ag.cliente), ' ', 1), ''), 'Olá') || ', aqui estão os cuidados depois do seu atendimento'
            || COALESCE(' de ' || v_ag.servico, '') || ' em ' || v_ag.clinica || '. Toque para ver tudo.',
            'orientacoes',
            jsonb_build_object('orientacaoId', v_id, 'url', v_url, 'link', v_url));

    IF v_ag.email IS NOT NULL AND v_ag.email NOT LIKE '%@importado.invalid'
       AND public.fn_emails_avisos_hoje() < c_limite_emails THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa', 'orientacoes_cliente', 'orientacaoId', v_id));
            v_email := true;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_orientacoes_registrar: %', SQLERRM;
        END;
        UPDATE public.orientacoes_enviadas SET email = v_email WHERE id = v_id;
    END IF;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orientacoes_registrar(UUID, UUID, TEXT, TEXT, JSONB, TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- ── 8. Sozinho, quando o atendimento é concluído ────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_orientacoes_ao_concluir()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_mod public.orientacoes_modelo;
BEGIN
    IF NEW.status IS DISTINCT FROM 'concluido' OR OLD.status IS NOT DISTINCT FROM 'concluido'
       OR NEW.servico_id IS NULL OR NEW.cliente_id IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT m.* INTO v_mod
      FROM public.orientacoes_modelo_servicos ms
      JOIN public.orientacoes_modelo m ON m.id = ms.modelo_id
     WHERE ms.servico_id = NEW.servico_id AND m.ativo AND m.clinica_id = NEW.clinica_id;
    IF v_mod.id IS NULL THEN
        RETURN NULL;
    END IF;
    -- Um problema aqui nunca impede a conclusão do atendimento.
    BEGIN
        PERFORM public.fn_orientacoes_registrar(NEW.id, v_mod.id, v_mod.titulo, v_mod.texto, v_mod.produtos,
                                                'automatico', auth.uid());
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_orientacoes_ao_concluir: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orientacoes_ao_concluir() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_orientacoes_ao_concluir ON public.agendamentos;
CREATE TRIGGER trg_orientacoes_ao_concluir
    AFTER UPDATE OF status ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_orientacoes_ao_concluir();

-- ── 9. Enviar à mão (outro modelo ou texto ajustado) ────────────────────────
CREATE OR REPLACE FUNCTION public.enviar_orientacoes(
    p_agendamento UUID,
    p_modelo      UUID,
    p_titulo      TEXT,
    p_texto       TEXT,
    p_produtos    JSONB
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag       RECORD;
    v_modelo   UUID;
    v_titulo   TEXT := btrim(regexp_replace(COALESCE(p_titulo, ''), '\s+', ' ', 'g'));
    v_texto    TEXT := btrim(COALESCE(p_texto, ''));
    v_produtos JSONB;
BEGIN
    SELECT a.id, a.clinica_id, a.profissional_id, a.status INTO v_ag
      FROM public.agendamentos a WHERE a.id = p_agendamento;
    IF auth.uid() IS NULL OR v_ag.id IS NULL
       OR NOT (public.is_clinic_member(v_ag.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.atendimento_invalido') USING ERRCODE = 'P0002';
    END IF;
    IF NOT (public.is_clinic_admin(v_ag.clinica_id) OR public.is_super_admin()
            OR auth.uid() = v_ag.profissional_id) THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.sem_permissao_envio') USING ERRCODE = '42501';
    END IF;
    IF v_ag.status IS DISTINCT FROM 'concluido' THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.atendimento_nao_concluido') USING ERRCODE = 'P0001';
    END IF;

    IF p_modelo IS NOT NULL THEN
        SELECT m.id INTO v_modelo FROM public.orientacoes_modelo m
         WHERE m.id = p_modelo AND m.clinica_id = v_ag.clinica_id
           AND (m.compartilhado OR m.criado_por = auth.uid() OR public.is_clinic_admin(v_ag.clinica_id));
        IF v_modelo IS NULL THEN
            RAISE EXCEPTION '%', public.msg('orientacoes.nao_encontrado') USING ERRCODE = 'P0002';
        END IF;
    END IF;

    IF char_length(v_titulo) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.titulo_invalido') USING ERRCODE = '22023';
    END IF;
    IF char_length(v_texto) NOT BETWEEN 1 AND 5000 THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.texto_invalido') USING ERRCODE = '22023';
    END IF;
    v_produtos := public.fn_orientacoes_produtos(v_ag.clinica_id, p_produtos);
    IF v_produtos IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.produtos_invalidos') USING ERRCODE = '22023';
    END IF;

    -- Dois toques ao mesmo tempo contam certo.
    PERFORM pg_advisory_xact_lock(hashtextextended('orientacoes:' || p_agendamento, 0));
    IF (SELECT count(*) FROM public.orientacoes_enviadas e
         WHERE e.agendamento_id = p_agendamento AND e.origem = 'manual') >= 5 THEN
        RAISE EXCEPTION '%', public.msg('orientacoes.limite_envios') USING ERRCODE = 'P0001';
    END IF;

    RETURN public.fn_orientacoes_registrar(p_agendamento, v_modelo, v_titulo, v_texto, v_produtos,
                                           'manual', auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.enviar_orientacoes(UUID, UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enviar_orientacoes(UUID, UUID, TEXT, TEXT, JSONB) TO authenticated;

-- ── 10. A cliente marca como lida ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.marcar_orientacao_lida(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.orientacoes_enviadas
       SET lida_em = now()
     WHERE id = p_id AND cliente_id = auth.uid() AND lida_em IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.marcar_orientacao_lida(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_orientacao_lida(UUID) TO authenticated;
