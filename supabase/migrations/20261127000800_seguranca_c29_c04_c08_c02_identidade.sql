-- ============================================================================
-- Segurança C29, C04, C08 e C02: identidade da conta
-- ----------------------------------------------------------------------------
-- C29: o cliente trocava o próprio perfis.email ou telefone pelo de outra
--      pessoa. O UNIQUE de e-mail diferenciava maiúsculas, então a cópia
--      passava, e a busca da equipe achava o cliente no lugar da vítima.
-- C04: atualizar_ultimo_login(id) gravava ativo=true para qualquer id, até
--      sem login, desfazendo bloqueio e exclusão de conta.
-- C08: register_clinic_owner e register_user_as_admin conferiam o e-mail
--      diferenciando maiúsculas e espaços e criavam uma segunda conta para o
--      mesmo endereço.
-- C02: profissional inativado (perfis.ativo=false) seguia membro da clínica
--      no banco; só o app o desconectava.
--
-- Correção:
-- 1. fn_guard_perfil: pelo app, ninguém troca perfis.email (a troca vai pelo
--    login, que confirma o novo endereço) e o telefone não pode ser de outra
--    conta. A troca confirmada em auth.users passa para o perfil.
-- 2. E-mail único sem diferença de maiúsculas (índice em lower(email)).
-- 3. atualizar_ultimo_login: só a própria conta, sem mexer em ativo; anônimo
--    não executa.
-- 4. Cadastros por SQL gravam o e-mail em minúsculas e sem espaços e
--    recusam endereço já usado em qualquer grafia.
-- 5. is_clinic_member, is_clinic_admin e has_permissao exigem perfil ativo.
--
-- Fica para depois: o cadastro por SQL ainda nasce com e-mail confirmado.
-- Confirmar por e-mail depende do envio de e-mails (Resend), já planejado.
-- Testes: supabase/tests/seguranca_c29_c04_c08_c02_identidade.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Perfil: e-mail e telefone
-- ----------------------------------------------------------------------------
-- Telefone já usado por outra conta (compara só os dígitos).
CREATE OR REPLACE FUNCTION public.fn_telefone_em_uso(p_telefone TEXT, p_perfil UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT length(regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g')) >= 8
       AND EXISTS (
           SELECT 1 FROM public.perfis p
            WHERE p.id <> p_perfil
              AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g')
                  = regexp_replace(p_telefone, '\D', '', 'g'));
$$;
REVOKE ALL ON FUNCTION public.fn_telefone_em_uso(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_telefone_em_uso(TEXT, UUID) TO authenticated, service_role;

-- Mesmo corpo de 20261127000000_seguranca_c01_vinculo.sql, com e-mail sempre
-- preso pelo app e telefone sem repetir outra conta.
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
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
        RAISE EXCEPTION 'Este telefone já está em uso em outra conta.' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- Troca de e-mail confirmada no login acompanha o perfil.
CREATE OR REPLACE FUNCTION public.fn_sincronizar_email_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
        UPDATE public.perfis SET email = NEW.email WHERE id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sincronizar_email_perfil() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
    AFTER UPDATE OF email ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_sincronizar_email_perfil();

-- ----------------------------------------------------------------------------
-- 2. E-mail único sem diferença de maiúsculas
--    Se falhar, já há dois perfis com o mesmo e-mail em grafias diferentes:
--    SELECT lower(email), count(*) FROM public.perfis GROUP BY 1 HAVING count(*) > 1;
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_perfis_email_lower ON public.perfis (lower(email));

-- ----------------------------------------------------------------------------
-- 3. atualizar_ultimo_login: só a própria conta, sem reativar
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.atualizar_ultimo_login(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.perfis SET ultimo_login = now()
     WHERE id = auth.uid() AND id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.atualizar_ultimo_login(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_ultimo_login(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Cadastros por SQL: e-mail normalizado
--    (corpos de 20261119000000_baseline.sql e
--    20261121000000_fase1_cadastro_seguro.sql; muda só o e-mail)
-- ----------------------------------------------------------------------------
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
    p_trial_dias            INT DEFAULT 14
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION 'Senha precisa ter ao menos 6 caracteres.';
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION 'Slug da clínica obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION 'Slug % já está em uso. Escolha outro.', p_clinica_slug;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION 'Plano selecionado inválido.';
    END IF;

    -- 1. Cria auth.user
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
        v_email,
        crypt(p_owner_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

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
    v_trial_ate := now() + (p_trial_dias || ' days')::interval;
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

GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO anon, authenticated;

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
            RAISE EXCEPTION 'Tipo de usuário não permitido: %', p_tipo
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION 'Sem permissão para cadastrar usuário nesta clínica.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION 'Papel não permitido: %', p_papel
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;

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
        v_email,
        crypt(p_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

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

REVOKE EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Membro da clínica só com perfil ativo
--    (corpos de 20261119000000_baseline.sql mais o perfil ativo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_clinic_admin(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.papel = 'admin'
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_member(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
          AND COALESCE((pc.permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
