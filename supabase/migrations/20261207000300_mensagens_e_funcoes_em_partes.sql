-- ============================================================================
-- Item 7.7 (achado 4 da banca): mensagens das funções numa tabela, e as funções
-- mais reescritas quebradas em partes.
-- ----------------------------------------------------------------------------
-- 28 funções foram redefinidas inteiras em mais de uma migration, algumas só
-- para trocar um texto. Daqui em diante:
--   * o texto de um erro mora em public.mensagens_sistema: trocar um texto é um
--     UPDATE nela, sem reescrever a função. Nas funções:
--       RAISE EXCEPTION '%', public.msg('codigo', arg1, ...) [USING ERRCODE = ...];
--     O msg() preenche os '%' do texto com os argumentos, como o RAISE fazia.
--   * migration nova não usa texto literal em RAISE EXCEPTION (guarda em
--     src/theme/mensagens-sistema.test.ts). Função antiga passa para o msg()
--     quando for mexida.
--   * os trechos repetidos viraram funções próprias:
--       fn_exigir_email_livre / fn_criar_usuario_auth (os dois cadastros);
--       fn_agendamento_sem_pagamento / fn_agendamento_mantem_pagamento (guarda
--       do agendamento, que zerava ou preservava os mesmos 16 campos em 3 lugares);
--       fn_desconto_recompensa (o cálculo do desconto da fidelidade).
--
-- Convertidas agora as funções redefinidas 3 vezes ou mais que lançam texto:
-- fidelidade_resgatar, fn_guard_agendamento, fn_guard_perfil,
-- register_clinic_owner e register_user_as_admin. Os textos são os mesmos de
-- antes, letra por letra (testes e a Edge Function cadastrar-clinica comparam).
--
-- Teste: supabase/tests/mensagens_sistema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mensagens_sistema (
    codigo TEXT PRIMARY KEY,
    texto  TEXT NOT NULL
);
COMMENT ON TABLE public.mensagens_sistema IS
    'Textos dos erros das funções (item 7.7). Lida só pelo public.msg().';
ALTER TABLE public.mensagens_sistema ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mensagens_sistema FROM PUBLIC, anon, authenticated;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('fidelidade.sem_permissao', 'Sem permissão para resgatar.'),
    ('fidelidade.inativo', 'Programa de fidelidade inativo.'),
    ('fidelidade.recompensa_indisponivel', 'Recompensa indisponível.'),
    ('fidelidade.agendamento_invalido', 'Agendamento inválido para o resgate.'),
    ('fidelidade.outra_recompensa', 'Este agendamento já tem outra recompensa aplicada.'),
    ('fidelidade.outro_servico', 'Esta recompensa vale só para outro serviço.'),
    ('fidelidade.ja_pago_ou_com_desconto', 'Este agendamento já foi pago ou já tem desconto.'),
    ('fidelidade.pontos_insuficientes', 'Pontos insuficientes.'),
    ('agendamento.outra_clinica', 'Não é permitido mover um agendamento para outra clínica.'),
    ('agendamento.servico_indisponivel', 'Serviço indisponível nesta clínica.'),
    ('agendamento.profissional_nao_atende', 'Profissional não atende nesta clínica.'),
    ('agendamento.pacote_invalido', 'Pacote inválido para este agendamento.'),
    ('agendamento.sem_permissao', 'Sem permissão para alterar este agendamento.'),
    ('perfil.telefone_em_uso', 'Este telefone já está em uso em outra conta.'),
    ('cadastro.email_obrigatorio', 'E-mail obrigatório.'),
    ('cadastro.email_ja_cadastrado', 'E-mail já cadastrado.'),
    ('cadastro.senha_curta', 'Senha precisa ter ao menos 6 caracteres.'),
    ('cadastro.slug_obrigatorio', 'Slug da clínica obrigatório.'),
    ('cadastro.slug_em_uso', 'Slug % já está em uso. Escolha outro.'),
    ('cadastro.plano_invalido', 'Plano selecionado inválido.'),
    ('cadastro.tipo_nao_permitido', 'Tipo de usuário não permitido: %'),
    ('cadastro.sem_permissao_na_clinica', 'Sem permissão para cadastrar usuário nesta clínica.'),
    ('cadastro.papel_nao_permitido', 'Papel não permitido: %')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- Texto do código com os '%' preenchidos pelos argumentos, na ordem (como o
-- RAISE: argumento nulo vira <NULL>). Código sem texto volta o próprio código.
CREATE OR REPLACE FUNCTION public.msg(p_codigo TEXT, VARIADIC p_args TEXT[] DEFAULT '{}')
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_resto TEXT;
    v_saida TEXT := '';
    v_pos   INT;
    v_i     INT := 1;
BEGIN
    SELECT m.texto INTO v_resto FROM public.mensagens_sistema m WHERE m.codigo = p_codigo;
    IF v_resto IS NULL THEN
        RETURN p_codigo;
    END IF;
    LOOP
        v_pos := position('%' IN v_resto);
        EXIT WHEN v_pos = 0 OR v_i > COALESCE(array_length(p_args, 1), 0);
        v_saida := v_saida || substr(v_resto, 1, v_pos - 1) || COALESCE(p_args[v_i], '<NULL>');
        v_resto := substr(v_resto, v_pos + 1);
        v_i := v_i + 1;
    END LOOP;
    RETURN v_saida || v_resto;
END;
$$;
-- Chamado dentro de gatilhos que rodam como o usuário do app.
REVOKE ALL ON FUNCTION public.msg(TEXT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.msg(TEXT, TEXT[]) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cadastros: e-mail livre e criação do usuário no auth (eram iguais nos dois).
-- Uso interno: rodam dentro das funções SECURITY DEFINER, como o dono.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_exigir_email_livre(p_email TEXT)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = p_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = p_email) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_ja_cadastrado');
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_exigir_email_livre(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_criar_usuario_auth(p_email TEXT, p_senha TEXT, p_meta JSONB)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_email,
        crypt(p_senha, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        p_meta,
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', p_email),
        'email', now(), now(), now(), p_email
    );
    RETURN v_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_criar_usuario_auth(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 30
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION '%', public.msg('cadastro.senha_curta');
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.slug_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.slug_em_uso', p_clinica_slug);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.plano_invalido');
    END IF;

    -- 1. Cria o usuário no auth
    v_user_id := public.fn_criar_usuario_auth(v_email, p_owner_password, jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'));

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, v_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    -- C09: o tamanho do teste é do servidor. p_trial_dias fica na assinatura
    -- só para o app antigo continuar chamando; o valor é ignorado.
    v_trial_ate := now() + interval '30 days';
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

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
        p_comissao_produtos_percentual, p_comissao_agendamentos_percentual,
        NULLIF(BTRIM(p_avatar_url), ''), p_observacoes, p_ativo, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        comissao_produtos_percentual = COALESCE(EXCLUDED.comissao_produtos_percentual, public.perfis.comissao_produtos_percentual),
        comissao_agendamentos_percentual = COALESCE(EXCLUDED.comissao_agendamentos_percentual, public.perfis.comissao_agendamentos_percentual),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        observacoes_internas = EXCLUDED.observacoes_internas,
        ativo = COALESCE(EXCLUDED.ativo, public.perfis.ativo);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
        VALUES (v_user_id, p_clinica, p_papel)
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Guarda do agendamento: zerar e preservar o pagamento viram funções de linha.
-- Rodam dentro do gatilho, como o usuário do app (a guarda é SECURITY INVOKER).
-- ---------------------------------------------------------------------------
-- Atendimento sem pagamento: aberto, sem desconto e sem reembolso pendente.
CREATE OR REPLACE FUNCTION public.fn_agendamento_sem_pagamento(p_ag public.agendamentos)
RETURNS public.agendamentos
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    p_ag.pago                  := false;
    p_ag.valor_pago            := 0;
    p_ag.data_pagamento        := NULL;
    p_ag.forma_pagamento       := NULL;
    p_ag.parcelas              := 1;
    p_ag.convenio_nome         := NULL;
    p_ag.caixa_id              := NULL;
    p_ag.pagamento_tipo        := NULL;
    p_ag.valor_original        := NULL;
    p_ag.valor_comissao        := 0;
    p_ag.desconto_valor        := 0;
    p_ag.desconto_tipo         := NULL;
    p_ag.desconto_motivo       := NULL;
    p_ag.desconto_aplicado_por := NULL;
    p_ag.desconto_aplicado_em  := NULL;
    p_ag.reembolso_pendente    := false;
    RETURN p_ag;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_agendamento_sem_pagamento(public.agendamentos) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_agendamento_sem_pagamento(public.agendamentos) TO authenticated, service_role;

-- Quem não tem caixa não mexe em pagamento, valor nem desconto.
CREATE OR REPLACE FUNCTION public.fn_agendamento_mantem_pagamento(p_novo public.agendamentos, p_antigo public.agendamentos)
RETURNS public.agendamentos
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    p_novo.pago                  := p_antigo.pago;
    p_novo.valor_pago            := p_antigo.valor_pago;
    p_novo.data_pagamento        := p_antigo.data_pagamento;
    p_novo.forma_pagamento       := p_antigo.forma_pagamento;
    p_novo.parcelas              := p_antigo.parcelas;
    p_novo.convenio_nome         := p_antigo.convenio_nome;
    p_novo.pagamento_tipo        := p_antigo.pagamento_tipo;
    p_novo.caixa_id              := p_antigo.caixa_id;
    p_novo.valor_total           := p_antigo.valor_total;
    p_novo.valor_original        := p_antigo.valor_original;
    p_novo.valor_comissao        := p_antigo.valor_comissao;
    p_novo.desconto_valor        := p_antigo.desconto_valor;
    p_novo.desconto_tipo         := p_antigo.desconto_tipo;
    p_novo.desconto_motivo       := p_antigo.desconto_motivo;
    p_novo.desconto_aplicado_por := p_antigo.desconto_aplicado_por;
    p_novo.desconto_aplicado_em  := p_antigo.desconto_aplicado_em;
    RETURN p_novo;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_agendamento_mantem_pagamento(public.agendamentos, public.agendamentos) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_agendamento_mantem_pagamento(public.agendamentos, public.agendamentos) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION '%', public.msg('agendamento.outra_clinica');
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff THEN
        -- Serviço e profissional precisam ser desta clínica.
        IF TG_OP = 'INSERT' OR NEW.servico_id IS DISTINCT FROM OLD.servico_id THEN
            SELECT clinica_id INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
            IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
                RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
            END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id THEN
            IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
                RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
            END IF;
        END IF;

        -- O cliente do atendimento não muda depois de criado.
        IF TG_OP = 'UPDATE' THEN
            NEW.cliente_id := OLD.cliente_id;
        END IF;

        -- Pacote só do mesmo cliente e da mesma clínica, e ativo.
        IF NEW.pacote_contratado_id IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id) THEN
            SELECT cliente_id, clinica_id, status INTO v_ctr
              FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
            IF NOT FOUND OR v_ctr.cliente_id IS DISTINCT FROM NEW.cliente_id
               OR v_ctr.clinica_id IS DISTINCT FROM NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
                RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
            END IF;
        END IF;

        IF v_caixa THEN
            RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            NEW := public.fn_agendamento_mantem_pagamento(NEW, OLD);
        ELSE
            -- Sem caixa: o atendimento nasce aberto, com o preço do serviço.
            IF NEW.status IS NULL OR NEW.status NOT IN ('pendente', 'confirmado') THEN
                NEW.status := 'pendente';
            END IF;
            NEW.valor_total := CASE WHEN NEW.pacote_contratado_id IS NOT NULL THEN 0
                                    ELSE public.fn_preco_vigente_servico(NEW.servico_id) END;
            NEW := public.fn_agendamento_sem_pagamento(NEW);
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('agendamento.sem_permissao');
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW := public.fn_agendamento_sem_pagamento(NEW);
    RETURN NEW;
END;
$$;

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

    -- Ninguém mexe na própria comissão, status ou nas observações internas da
    -- clínica, seja qual for o tipo global.
    IF OLD.id = auth.uid() THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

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

-- ---------------------------------------------------------------------------
-- Fidelidade: o desconto de uma recompensa sobre o valor do atendimento.
-- Produto grátis e brinde não mexem no valor (0).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_desconto_recompensa(p_tipo TEXT, p_valor NUMERIC, p_base NUMERIC)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE p_tipo
        WHEN 'desconto_percentual' THEN round(p_base * LEAST(COALESCE(p_valor, 0), 100) / 100, 2)
        WHEN 'credito_reais'       THEN LEAST(COALESCE(p_valor, 0), p_base)
        WHEN 'servico_gratis'      THEN p_base
        ELSE 0
    END;
$$;
REVOKE ALL ON FUNCTION public.fn_desconto_recompensa(TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_desconto_recompensa(TEXT, NUMERIC, NUMERIC) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
    v_ativo    UUID;
BEGIN
    -- O próprio cliente resgata; em nome dele, só quem tem caixa.
    IF NOT (auth.uid() = p_cliente
            OR public.has_permissao(p_clinica, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('fidelidade.sem_permissao');
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION '%', public.msg('fidelidade.inativo'); END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('fidelidade.recompensa_indisponivel'); END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.agendamento_invalido');
        END IF;

        -- Nova tentativa do mesmo resgate (cobrança anterior falhou ou a tela
        -- recarregou): não gasta pontos de novo (2.1).
        v_ativo := public.fn_resgate_ativo_no_agendamento(p_agendamento);
        IF v_ativo IS NOT NULL THEN
            IF v_ativo = p_recompensa THEN
                RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
                RETURN;
            END IF;
            RAISE EXCEPTION '%', public.msg('fidelidade.outra_recompensa');
        END IF;

        -- Serviço grátis só zera o próprio serviço da recompensa (2.5).
        IF v_rec.tipo = 'servico_gratis' AND v_rec.servico_id IS NOT NULL
           AND v_rec.servico_id IS DISTINCT FROM v_ag.servico_id THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.outro_servico');
        END IF;

        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.ja_pago_ou_com_desconto');
        END IF;
        -- Produto grátis e brinde não mexem no valor; os demais não se somam a
        -- outro desconto.
        IF v_rec.tipo IN ('desconto_percentual', 'credito_reais', 'servico_gratis')
           AND COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.ja_pago_ou_com_desconto');
        END IF;
    END IF;

    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION '%', public.msg('fidelidade.pontos_insuficientes'); END IF;

    IF p_agendamento IS NOT NULL THEN
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := public.fn_desconto_recompensa(v_rec.tipo, v_rec.valor, v_base);
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
