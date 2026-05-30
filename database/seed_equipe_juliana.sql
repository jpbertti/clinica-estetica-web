-- ============================================================================
-- SEED DE EQUIPE — Clínica Juliana (clínica 1)
-- ----------------------------------------------------------------------------
-- Cria, de forma IDEMPOTENTE (pode rodar várias vezes):
--   • 1 ADMIN        (papel 'admin' na clínica)
--   • 1 PROFISSIONAL (papel 'profissional' na clínica)
-- e VINCULA o PROFISSIONAL ao serviço e ao pacote criados em
-- `seed_teste_juliana.sql` (tabelas profissional_servicos / profissional_pacotes).
-- O ADMIN NÃO é vinculado a serviço/pacote (não deve ser agendável).
--
-- Rode no SQL Editor do Supabase (executa como `postgres`, ignora RLS).
-- Rode DEPOIS de `seed_teste_juliana.sql` (ou tendo o serviço/pacote já criados).
-- Senha dos dois usuários: "Teste@123".
-- ============================================================================

DO $$
DECLARE
    v_clinica UUID;
    v_admin   UUID := 'b0000001-0000-4000-8000-000000000001';
    v_prof    UUID := 'b0000002-0000-4000-8000-000000000002';
    v_servico UUID;
    v_pacote  UUID;
BEGIN
    -- ------------------------------------------------------------------ clínica
    SELECT id INTO v_clinica FROM public.clinicas
    WHERE nome_comercial ILIKE '%juliana%' OR slug ILIKE '%juliana%'
    ORDER BY criado_em LIMIT 1;
    IF v_clinica IS NULL THEN
        v_clinica := '11111111-1111-1111-1111-111111111111';  -- fallback: seed
    END IF;
    RAISE NOTICE 'Clínica alvo: %', v_clinica;

    -- ----------------------------------------- serviço/pacote criados (resolve)
    SELECT id INTO v_servico FROM public.servicos
    WHERE id = '5e000001-0000-4000-8000-000000000001'
       OR (clinica_id = v_clinica AND nome = 'Limpeza de Pele Profunda')
    ORDER BY (id = '5e000001-0000-4000-8000-000000000001') DESC
    LIMIT 1;

    SELECT id INTO v_pacote FROM public.pacotes_templates
    WHERE id = '9ac00001-0000-4000-8000-000000000001'
       OR (clinica_id = v_clinica AND titulo = 'Pacote Revitalização Facial')
    ORDER BY (id = '9ac00001-0000-4000-8000-000000000001') DESC
    LIMIT 1;

    IF v_servico IS NULL THEN
        RAISE NOTICE 'Aviso: serviço não encontrado — rode seed_teste_juliana.sql antes.';
    END IF;
    IF v_pacote IS NULL THEN
        RAISE NOTICE 'Aviso: pacote não encontrado — rode seed_teste_juliana.sql antes.';
    END IF;

    -- =====================================================================
    -- ADMIN
    -- =====================================================================
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at, raw_app_meta_data,
        raw_user_meta_data, is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
        '00000000-0000-0000-0000-000000000000', v_admin,
        'authenticated', 'authenticated',
        'admin.juliana@juliana.test',
        extensions.crypt('123456', extensions.gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider','email','providers',array['email']),
        jsonb_build_object('full_name','Juliana Vieira (Admin)','tipo','admin'),
        false, now(), now(), '', '', '', ''
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at,
        created_at, updated_at, provider_id
    ) VALUES (
        gen_random_uuid(), v_admin,
        format('{"sub":"%s","email":"%s"}', v_admin::text, 'admin.juliana@juliana.test')::jsonb,
        'email', now(), now(), now(), 'admin.juliana@juliana.test'
    ) ON CONFLICT DO NOTHING;

    INSERT INTO public.perfis (id, nome_completo, email, tipo, cargo, ativo)
    VALUES (v_admin, 'Juliana Vieira (Admin)', 'admin.juliana@juliana.test',
            'admin', 'Administradora', true)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
    VALUES (v_admin, v_clinica, 'admin', true)
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = 'admin', ativo = true;

    -- =====================================================================
    -- PROFISSIONAL
    -- =====================================================================
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at, raw_app_meta_data,
        raw_user_meta_data, is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
        '00000000-0000-0000-0000-000000000000', v_prof,
        'authenticated', 'authenticated',
        'profissional.juliana@juliana.test',
        extensions.crypt('Teste@123', extensions.gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider','email','providers',array['email']),
        jsonb_build_object('full_name','Camila Ferreira (Profissional)','tipo','profissional'),
        false, now(), now(), '', '', '', ''
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at,
        created_at, updated_at, provider_id
    ) VALUES (
        gen_random_uuid(), v_prof,
        format('{"sub":"%s","email":"%s"}', v_prof::text, 'profissional.juliana@juliana.test')::jsonb,
        'email', now(), now(), now(), 'profissional.juliana@juliana.test'
    ) ON CONFLICT DO NOTHING;

    INSERT INTO public.perfis (id, nome_completo, email, tipo, cargo, ativo)
    VALUES (v_prof, 'Camila Ferreira (Profissional)', 'profissional.juliana@juliana.test',
            'profissional', 'Esteticista', true)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
    VALUES (v_prof, v_clinica, 'profissional', true)
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = 'profissional', ativo = true;

    -- =====================================================================
    -- VÍNCULOS COM SERVIÇO E PACOTE — SOMENTE O PROFISSIONAL
    -- O admin NÃO é vinculado: ele não deve aparecer como agendável.
    -- (limpa vínculos do admin caso tenham sido criados em execuções anteriores)
    -- =====================================================================
    DELETE FROM public.profissional_servicos WHERE profissional_id = v_admin;
    DELETE FROM public.profissional_pacotes  WHERE profissional_id = v_admin;

    IF v_servico IS NOT NULL THEN
        INSERT INTO public.profissional_servicos (profissional_id, servico_id)
        VALUES (v_prof, v_servico)
        ON CONFLICT (profissional_id, servico_id) DO NOTHING;
    END IF;

    IF v_pacote IS NOT NULL THEN
        INSERT INTO public.profissional_pacotes (profissional_id, pacote_id)
        VALUES (v_prof, v_pacote)
        ON CONFLICT (profissional_id, pacote_id) DO NOTHING;
    END IF;

    RAISE NOTICE 'OK — admin % e profissional % criados e vinculados (serviço %, pacote %).',
        v_admin, v_prof, v_servico, v_pacote;
END $$;
