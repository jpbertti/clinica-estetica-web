-- ============================================================================
-- Fase 1 — cadastro seguro (achado de 21/11/2026)
-- ----------------------------------------------------------------------------
-- 1. handle_new_user copiava o `tipo` enviado no signUp (raw_user_meta_data).
--    O cadastro roda pelo servidor de Auth, fora da guarda fn_guard_perfil, então
--    um signUp direto com {"tipo":"super_admin"} criava um super admin.
--    Agora toda conta nova nasce 'cliente'. Admin e profissional vêm do vínculo
--    com a clínica (fn_sync_tipo_por_vinculo) ou das RPCs abaixo, que gravam o
--    tipo logo depois de criar o usuário.
--    Também sai o DELETE de perfil com o mesmo e-mail (sobra da época do Flutter):
--    perfis.id aponta para auth.users, e apagar um perfil apaga em cascata.
-- 2. register_user_as_admin aceitava qualquer p_tipo de um admin de clínica — e
--    qualquer pessoa vira admin de clínica pelo cadastro público. Agora, fora do
--    super admin, só cria cliente, profissional ou admin, sempre numa clínica:
--    cliente por qualquer membro da equipe, profissional/admin só pelo admin.
--    (Antes o app mandava p_clinica nulo ao criar cliente e só o super admin
--    conseguia.) A observação interna passa a ser gravada.
-- Testes: supabase/tests/fase1_cadastro_seguro.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    -- Tipo nunca vem do cadastro: toda conta nova é cliente.
    INSERT INTO public.perfis (id, nome_completo, email, tipo, avatar_url, telefone, cargo, ativo)
    VALUES (
        NEW.id,
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name',
                              NEW.raw_user_meta_data->>'nome_completo', 'Usuário Novo')), ''),
        NEW.email,
        'cliente',
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'telefone',
                              NEW.raw_user_meta_data->>'phone', NEW.phone, '')), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'cargo'), ''),
        true
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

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

    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
        RAISE EXCEPTION 'E-mail % já cadastrado.', p_email;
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
        p_email,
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
        format('{"sub":"%s","email":"%s"}', v_user_id::text, p_email)::jsonb,
        'email', now(), now(), now(), p_email
    );

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, p_email, p_tipo,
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
