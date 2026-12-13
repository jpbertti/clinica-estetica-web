-- ============================================================================
-- Auditoria 12/12, V6 (decisão D3): convite por e-mail
-- ----------------------------------------------------------------------------
-- Antes, toda conta criada no banco (fn_criar_usuario_auth) nascia com o
-- e-mail confirmado: a clínica podia criar a conta de uma cliente com uma
-- senha que a equipe conhecia, e qualquer um podia cadastrar uma clínica com
-- o e-mail de outra pessoa.
--
-- Agora a conta nasce SEM confirmação. O Auth não deixa entrar com senha até
-- a pessoa abrir o link do e-mail (conferido com o Auth de verdade em
-- scripts/ci/testes-auth.mjs):
--   - equipe (profissional ou admin): convite com o link de criar a senha
--     (tarefa convite_equipe da send-email). A senha que o app manda em
--     p_password é ignorada: a conta nasce com uma aleatória;
--   - cliente cadastrada pela equipe: as boas-vindas da clínica (que já
--     existiam) levam o link de criar a senha;
--   - importação: continua sem e-mail; a cliente entra pelo "Esqueci a senha";
--   - dono da clínica: a cadastrar-clinica manda o link de confirmação com as
--     boas-vindas; a senha que ele escolheu continua valendo.
-- Abrir o link de criar senha confirma o e-mail e o Auth apaga a senha
-- anterior; o "Esqueci a senha" faz o mesmo, por isso também serve de convite.
--
-- A cliente que se cadastra sozinha pelo app não muda (decisão de 08/12): a
-- conta é criada pelo Auth, já confirmada. As boas-vindas do Lembrê continuam
-- só para ela: a conta criada aqui leva origem 'servidor' e fica de fora.
--
-- Contas que já existem não mudam.
-- ============================================================================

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
        NULL, NULL,
        jsonb_build_object('provider', 'email', 'providers', array['email'], 'origem', 'servidor'),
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
    -- p_password fica na assinatura (o app antigo ainda manda), mas não é usada:
    -- quem entra cria a própria senha pelo link do e-mail (auditoria 12/12, V6).
    v_senha   TEXT := gen_random_uuid()::text || gen_random_uuid()::text;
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

    v_user_id := public.fn_criar_usuario_auth(v_email, v_senha, jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url));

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

    -- Convite da equipe: o e-mail leva o link de criar a senha. A cliente
    -- recebe as boas-vindas da clínica (trigger em clinica_clientes).
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') AND v_email NOT LIKE '%@importado.invalid' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'convite_equipe',
                'clinicaId', p_clinica,
                'usuarioId', v_user_id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'register_user_as_admin: convite não enviado: %', SQLERRM;
        END;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF session_user = 'supabase_auth_admin'
       AND COALESCE(NEW.raw_app_meta_data->>'origem', '') <> 'servidor'
       AND NEW.email_confirmed_at IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_conta',
                'usuarioId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_conta: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_conta() FROM PUBLIC, anon, authenticated;
