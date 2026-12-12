-- ============================================================================
-- Auditoria 12/12, V1 e V3: comissão, observações e "ativo" são do vínculo
-- ----------------------------------------------------------------------------
-- Uma profissional pode atender em mais de uma clínica. A comissão, as
-- observações internas e o "ativo" ficavam no perfil dela (perfis), que vale
-- para todas: o admin de uma clínica desligava a pessoa da outra, mudava a
-- comissão que a outra paga e lia o que a outra anotou.
--
-- Agora:
--   - profissional_clinicas guarda comissão e observações de cada clínica.
--     Desativar a profissional numa clínica é desligar o vínculo (ativo), que
--     todas as checagens de acesso já usam.
--   - Ninguém além da própria pessoa e do super admin muda o perfil global de
--     quem atende em outra clínica. Ativo, comissão e observações do perfil
--     ficam congelados (deixam de ser usados; saem numa migration futura).
--   - perfis_dados_internos(p_ids, p_clinica) devolve os dados do vínculo com
--     a clínica pedida, e só para quem tem caixa nela.
--   - As colunas novas não se leem direto na tabela; só pela função acima.
--
-- Teste: supabase/tests/seguranca_v1_dados_do_vinculo.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colunas no vínculo, preenchidas com o valor que estava no perfil
-- ----------------------------------------------------------------------------
ALTER TABLE public.profissional_clinicas
    ADD COLUMN IF NOT EXISTS comissao_agendamentos_percentual DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS comissao_produtos_percentual     DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observacoes_internas             TEXT;

UPDATE public.profissional_clinicas pc
   SET comissao_agendamentos_percentual = LEAST(GREATEST(COALESCE(p.comissao_agendamentos_percentual, 0), 0), 100),
       comissao_produtos_percentual     = LEAST(GREATEST(COALESCE(p.comissao_produtos_percentual, 0), 0), 100),
       observacoes_internas             = left(NULLIF(BTRIM(p.observacoes_internas), ''), 5000)
  FROM public.perfis p
 WHERE p.id = pc.profissional_id;

ALTER TABLE public.profissional_clinicas
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_comissao_agendamentos,
    ADD CONSTRAINT chk_profissional_clinicas_comissao_agendamentos
        CHECK (comissao_agendamentos_percentual BETWEEN 0 AND 100),
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_comissao_produtos,
    ADD CONSTRAINT chk_profissional_clinicas_comissao_produtos
        CHECK (comissao_produtos_percentual BETWEEN 0 AND 100),
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_observacoes_internas_tamanho,
    ADD CONSTRAINT chk_profissional_clinicas_observacoes_internas_tamanho
        CHECK (char_length(observacoes_internas) <= 5000);

-- Quem a clínica tinha desativado no perfil (a conta inteira) passa a ficar
-- desativado no vínculo, e a conta volta a valer. Conta encerrada pela própria
-- pessoa (LGPD) continua como está.
UPDATE public.profissional_clinicas pc
   SET ativo = false
  FROM public.perfis p
 WHERE p.id = pc.profissional_id
   AND NOT p.ativo
   AND p.tipo <> 'cliente'
   AND p.email NOT LIKE 'encerrada+%@conta-encerrada.local';
UPDATE public.perfis p
   SET ativo = true
 WHERE NOT p.ativo
   AND p.tipo <> 'cliente'
   AND p.email NOT LIKE 'encerrada+%@conta-encerrada.local'
   AND EXISTS (SELECT 1 FROM public.profissional_clinicas pc WHERE pc.profissional_id = p.id);

-- As colunas novas só pela função perfis_dados_internos: a tabela continua
-- legível nas colunas de sempre.
REVOKE SELECT ON public.profissional_clinicas FROM anon, authenticated;
GRANT SELECT (id, profissional_id, clinica_id, papel, ativo, permissoes, criado_em)
    ON public.profissional_clinicas TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Perfil global: só quem atende apenas nas clínicas do admin
-- ----------------------------------------------------------------------------
-- A checagem roda como dono da função: pela RLS, o admin não enxerga os
-- vínculos da pessoa com outras clínicas, e o "não atende em outra" passaria.
CREATE OR REPLACE FUNCTION public.fn_admin_edita_perfil(p_pessoa UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.profissional_id = p_pessoa AND pc.ativo
                      AND public.is_clinic_admin(pc.clinica_id))
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                        WHERE pc.profissional_id = p_pessoa AND pc.ativo
                          AND NOT public.is_clinic_admin(pc.clinica_id));
$$;
REVOKE ALL ON FUNCTION public.fn_admin_edita_perfil(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_admin_edita_perfil(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Perfis: admin atualiza membros da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin atualiza membros da clínica" ON public.perfis
    FOR UPDATE TO authenticated
    USING (public.fn_admin_edita_perfil(id))
    WITH CHECK (public.fn_admin_edita_perfil(id));

-- fn_guard_perfil: ativo, comissão e observações do perfil não mudam pelo app
-- (antes só a própria pessoa era barrada). Super admin e funções do servidor
-- (exclusão de conta) seguem como antes.
CREATE OR REPLACE FUNCTION public.fn_guard_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.tipo := 'cliente';
        NEW.ativo := true;
        NEW.observacoes_internas := NULL;
        NEW.comissao_produtos_percentual := 0;
        NEW.comissao_agendamentos_percentual := 0;
        RETURN NEW;
    END IF;

    NEW.id   := OLD.id;
    NEW.tipo := OLD.tipo;

    -- Ninguém mexe pelo app no status da conta nem na comissão e nas
    -- observações do perfil: esses dados são do vínculo com cada clínica.
    NEW.ativo := OLD.ativo;
    NEW.observacoes_internas := OLD.observacoes_internas;
    NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
    NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Dados internos: os do vínculo com a clínica pedida
-- ----------------------------------------------------------------------------
-- CPF: só a própria pessoa e o super admin. Comissão: a própria pessoa e quem
-- tem caixa na clínica. Observações: só quem tem caixa na clínica, nunca a
-- própria profissional (não lê o que a clínica anotou sobre ela).
DROP FUNCTION IF EXISTS public.perfis_dados_internos(UUID[]);
CREATE OR REPLACE FUNCTION public.perfis_dados_internos(p_ids UUID[], p_clinica UUID DEFAULT NULL)
RETURNS TABLE (id UUID, cpf TEXT, comissao_produtos_percentual NUMERIC,
               comissao_agendamentos_percentual NUMERIC, observacoes_internas TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id,
           CASE WHEN p.id = auth.uid() OR public.is_super_admin() THEN p.cpf END,
           pc.comissao_produtos_percentual,
           pc.comissao_agendamentos_percentual,
           CASE WHEN p.id IS DISTINCT FROM auth.uid()
                 AND (public.is_super_admin() OR public.has_permissao(p_clinica, 'caixa'))
                THEN pc.observacoes_internas END
      FROM public.perfis p
      LEFT JOIN public.profissional_clinicas pc
             ON pc.profissional_id = p.id AND pc.clinica_id = p_clinica
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND auth.uid() IS NOT NULL
       AND (p.id = auth.uid()
            OR public.is_super_admin()
            OR (pc.id IS NOT NULL AND public.has_permissao(p_clinica, 'caixa')));
$$;
REVOKE ALL ON FUNCTION public.perfis_dados_internos(UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perfis_dados_internos(UUID[], UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Comissão calculada pelo vínculo da clínica do atendimento
-- ----------------------------------------------------------------------------
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('comissao.sem_permissao', 'Sem permissão para ver a comissão deste profissional.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_recalcular_comissao_agendamento()
RETURNS TRIGGER AS $$
DECLARE v_pct DECIMAL(5,2);
BEGIN
    IF NEW.status = 'cancelado' OR NEW.valor_total IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT'
       OR (TG_OP = 'UPDATE' AND (
              COALESCE(OLD.valor_total, -1) IS DISTINCT FROM COALESCE(NEW.valor_total, -1)
              OR (NEW.pago = true AND COALESCE(OLD.pago, false) = false)
              OR (NEW.status = 'concluido' AND COALESCE(OLD.status, '') <> 'concluido')
          )) THEN
        -- % do vínculo do profissional com a clínica do atendimento.
        SELECT comissao_agendamentos_percentual INTO v_pct
        FROM public.profissional_clinicas
        WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id;
        NEW.valor_comissao := ROUND((NEW.valor_total * COALESCE(v_pct, 0) / 100)::numeric, 2);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF NEW.sessao_pacote_consumida AND NOT OLD.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa). O % vem do
        -- PROFISSIONAL que realizou a sessão (ver 0018), não do pacote.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.profissional_clinicas
        WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id;

        -- v_pct é double precision: sem o cast para numeric, o ROUND(x, 2)
        -- não existe e concluir a sessão quebrava sempre que havia comissão.
        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND(((v_valor / v_total) * v_pct / 100)::numeric, 2)
            WHERE id = NEW.id;
        END IF;
    ELSIF OLD.sessao_pacote_consumida AND NOT NEW.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = GREATEST(sessoes_realizadas - 1, 0),
            status = CASE WHEN status = 'finalizado' THEN 'ativo' ELSE status END
        WHERE id = OLD.pacote_contratado_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.relatorio_comissao_profissional(
    p_clinica UUID,
    p_profissional UUID,
    p_inicio TIMESTAMPTZ,
    p_fim TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pct_at  NUMERIC;
    v_pct_pr  NUMERIC;
    v_at      NUMERIC;
    v_qtd     INT;
    v_dia     JSONB;
    v_serv    JSONB;
    v_prod    NUMERIC;
    v_porprod JSONB;
    v_rec     NUMERIC;
    v_rec_qtd INT;
BEGIN
    IF auth.uid() IS NULL OR NOT (
           (p_profissional = auth.uid() AND public.is_clinic_member(p_clinica))
        OR public.has_permissao(p_clinica, 'caixa')
        OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('comissao.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION '%', public.msg('comissao.sem_permissao') USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pc.comissao_agendamentos_percentual, 0), COALESCE(pc.comissao_produtos_percentual, 0)
      INTO v_pct_at, v_pct_pr
      FROM public.profissional_clinicas pc
     WHERE pc.profissional_id = p_profissional AND pc.clinica_id = p_clinica;

    -- Atendimentos pagos no período: a comissão gravada pelos triggers.
    WITH pagos AS (
        SELECT COALESCE(a.valor_comissao, 0) AS comissao, a.data_pagamento,
               COALESCE(s.nome, 'Outros') AS servico
          FROM public.agendamentos a
          LEFT JOIN public.servicos s ON s.id = a.servico_id
         WHERE a.clinica_id = p_clinica
           AND a.profissional_id = p_profissional
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento >= p_inicio AND a.data_pagamento <= p_fim
    ),
    dia AS (
        SELECT to_char((data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d,
               SUM(comissao) AS v
          FROM pagos GROUP BY 1
    ),
    serv AS (
        SELECT servico, SUM(comissao) AS v FROM pagos GROUP BY 1
    )
    SELECT (SELECT COALESCE(SUM(comissao), 0) FROM pagos),
           (SELECT count(*)::INT FROM pagos),
           (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d), '[]'::jsonb) FROM dia),
           (SELECT COALESCE(jsonb_object_agg(servico, v), '{}'::jsonb) FROM serv)
      INTO v_at, v_qtd, v_dia, v_serv;

    -- Produtos vendidos no período.
    WITH vendas AS (
        SELECT COALESCE(pr.nome, 'Outros') AS produto,
               SUM(COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)) AS v
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND v.profissional_id = p_profissional
           AND v.criado_em >= p_inicio AND v.criado_em <= p_fim
         GROUP BY 1
    )
    SELECT COALESCE(SUM(v), 0), COALESCE(jsonb_object_agg(produto, v), '{}'::jsonb)
      INTO v_prod, v_porprod
      FROM vendas;

    -- Previsto: marcados a partir do início do período e ainda não pagos, com
    -- o % atual e a mesma conta dos triggers.
    SELECT count(*)::INT,
           COALESCE(SUM(CASE
               WHEN a.pacote_contratado_id IS NOT NULL AND COALESCE(pc.sessoes_totais, 0) > 0
                   THEN ROUND((COALESCE(pc.valor_pago, 0) / pc.sessoes_totais * v_pct_at / 100)::numeric, 2)
               ELSE ROUND((COALESCE(a.valor_total, 0) * v_pct_at / 100)::numeric, 2)
           END), 0)
      INTO v_rec_qtd, v_rec
      FROM public.agendamentos a
      LEFT JOIN public.pacotes_contratados pc ON pc.id = a.pacote_contratado_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND NOT COALESCE(a.pago, false)
       AND a.status IN ('pendente', 'confirmado', 'concluido')
       AND a.data_hora >= p_inicio;

    RETURN jsonb_build_object(
        'pct_atendimentos',   v_pct_at,
        'pct_produtos',       v_pct_pr,
        'atendimentos',       v_at,
        'atendimentos_pagos', v_qtd,
        'por_dia',            v_dia,
        'por_servico',        v_serv,
        'produtos',           v_prod,
        'por_produto',        v_porprod,
        'total',              v_at + v_prod,
        'a_receber',          v_rec,
        'a_receber_qtd',      v_rec_qtd);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Cadastro de profissional: comissão, observação e ativo vão para o vínculo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_email   TEXT := lower(btrim(p_email));
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION '%', public.msg('cadastro.tipo_nao_permitido', p_tipo)
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION '%', public.msg('cadastro.sem_permissao_na_clinica')
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION '%', public.msg('cadastro.papel_nao_permitido', p_papel)
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);

    v_user_id := public.fn_criar_usuario_auth(v_email, p_password, jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url));

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, v_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        0, 0,
        NULLIF(BTRIM(p_avatar_url), ''), NULL, true, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    -- Comissão, observação e "ativo" são desta clínica (auditoria 12/12, V1).
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (
            profissional_id, clinica_id, papel, ativo,
            comissao_agendamentos_percentual, comissao_produtos_percentual, observacoes_internas)
        VALUES (v_user_id, p_clinica, p_papel, COALESCE(p_ativo, true),
                COALESCE(p_comissao_agendamentos_percentual, 0), COALESCE(p_comissao_produtos_percentual, 0),
                NULLIF(BTRIM(p_observacoes), ''))
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET
            papel = EXCLUDED.papel,
            ativo = EXCLUDED.ativo,
            comissao_agendamentos_percentual = EXCLUDED.comissao_agendamentos_percentual,
            comissao_produtos_percentual = EXCLUDED.comissao_produtos_percentual,
            observacoes_internas = EXCLUDED.observacoes_internas;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;
