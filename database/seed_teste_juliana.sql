-- ============================================================================
-- SEED DE TESTE — Clínica Juliana (clínica 1)
-- ----------------------------------------------------------------------------
-- Insere, de forma IDEMPOTENTE (pode rodar várias vezes):
--   • 1 serviço
--   • 1 pacote (template + vínculo com o serviço)
--   • 1 avaliação (com a cadeia: profissional + cliente + agendamento concluído)
--
-- Rode no SQL Editor do Supabase (executa como `postgres`, ignora RLS).
-- Reutiliza profissional/cliente reais da clínica quando existem; só cria
-- usuários de teste se não houver. Usuários de teste: senha "Teste@123".
-- ============================================================================

DO $$
DECLARE
    v_clinica   UUID;
    v_categoria UUID;
    v_servico   UUID := '5e000001-0000-4000-8000-000000000001';
    v_pacote    UUID := '9ac00001-0000-4000-8000-000000000001';
    v_prof      UUID;
    v_cliente   UUID;
    v_agend     UUID := 'a6e00001-0000-4000-8000-000000000001';
    v_aval      UUID := 'a7a00001-0000-4000-8000-000000000001';
    v_preco     NUMERIC(10,2) := 180.00;
    v_quando    TIMESTAMPTZ := now() - interval '3 days';
BEGIN
    -- ------------------------------------------------------------------ clínica
    SELECT id INTO v_clinica FROM public.clinicas
    WHERE nome_comercial ILIKE '%juliana%' OR slug ILIKE '%juliana%'
    ORDER BY criado_em LIMIT 1;
    IF v_clinica IS NULL THEN
        v_clinica := '11111111-1111-1111-1111-111111111111';  -- fallback: seed
    END IF;
    RAISE NOTICE 'Clínica alvo: %', v_clinica;

    -- ----------------------------------------------------------------- categoria
    SELECT id INTO v_categoria FROM public.categorias
    WHERE clinica_id = v_clinica AND nome = 'Facial' LIMIT 1;
    IF v_categoria IS NULL THEN
        INSERT INTO public.categorias (clinica_id, nome, icone_url, ordem)
        VALUES (v_clinica, 'Facial', 'face', 1)
        ON CONFLICT (clinica_id, nome) DO NOTHING
        RETURNING id INTO v_categoria;
        IF v_categoria IS NULL THEN
            SELECT id INTO v_categoria FROM public.categorias
            WHERE clinica_id = v_clinica AND nome = 'Facial' LIMIT 1;
        END IF;
    END IF;

    -- ------------------------------------------------------------------- serviço
    INSERT INTO public.servicos (
        id, clinica_id, nome, descricao, preco, preco_promocional,
        data_inicio_promocao, data_fim_promocao, duracao_minutos,
        categoria_id, ativo, imagem_url
    ) VALUES (
        v_servico, v_clinica,
        'Limpeza de Pele Profunda',
        'Limpeza profunda com extração, esfoliação e máscara calmante. Renova e ilumina a pele.',
        v_preco, 149.90,
        now() - interval '1 day', now() + interval '30 days', 60,
        v_categoria, true,
        'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=800'
    )
    ON CONFLICT (id) DO NOTHING;

    -- -------------------------------------------------------------------- pacote
    INSERT INTO public.pacotes_templates (
        id, clinica_id, titulo, descricao, valor_total, valor_promocional,
        data_inicio_promocao, data_fim_promocao, quantidade_sessoes,
        imagem_url, categoria_id, ativo, comissao_percentual
    ) VALUES (
        v_pacote, v_clinica,
        'Pacote Revitalização Facial',
        '4 sessões de limpeza de pele profunda com resultado progressivo. Economia garantida.',
        640.00, 499.90,
        now() - interval '1 day', now() + interval '30 days', 4,
        'https://images.unsplash.com/photo-1512290923902-8a9f81dc2069?w=800',
        v_categoria, true, 0
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.pacote_servicos (pacote_id, servico_id, quantidade_sessoes)
    VALUES (v_pacote, v_servico, 4)
    ON CONFLICT (pacote_id, servico_id) DO NOTHING;

    -- ------------------------------------------------- profissional (reusa/cria)
    SELECT pc.profissional_id INTO v_prof
    FROM public.profissional_clinicas pc
    JOIN public.perfis p ON p.id = pc.profissional_id
    WHERE pc.clinica_id = v_clinica AND pc.ativo = true
      AND p.tipo IN ('profissional','admin')
    ORDER BY (p.tipo = 'profissional') DESC
    LIMIT 1;

    IF v_prof IS NULL THEN
        v_prof := 'a0000001-0000-4000-8000-000000000001';
        INSERT INTO auth.users (
            instance_id, id, aud, role, email, encrypted_password,
            email_confirmed_at, last_sign_in_at, raw_app_meta_data,
            raw_user_meta_data, is_super_admin, created_at, updated_at,
            confirmation_token, recovery_token, email_change_token_new, email_change
        ) VALUES (
            '00000000-0000-0000-0000-000000000000', v_prof,
            'authenticated', 'authenticated',
            'profissional.teste@juliana.test',
            extensions.crypt('Teste@123', extensions.gen_salt('bf')),
            now(), now(),
            jsonb_build_object('provider','email','providers',array['email']),
            jsonb_build_object('full_name','Mariana Souza (Teste)','tipo','profissional'),
            false, now(), now(), '', '', '', ''
        ) ON CONFLICT (id) DO NOTHING;

        INSERT INTO auth.identities (
            id, user_id, identity_data, provider, last_sign_in_at,
            created_at, updated_at, provider_id
        ) VALUES (
            gen_random_uuid(), v_prof,
            format('{"sub":"%s","email":"%s"}', v_prof::text, 'profissional.teste@juliana.test')::jsonb,
            'email', now(), now(), now(), 'profissional.teste@juliana.test'
        ) ON CONFLICT DO NOTHING;

        INSERT INTO public.perfis (id, nome_completo, email, tipo, cargo, ativo)
        VALUES (v_prof, 'Mariana Souza (Teste)', 'profissional.teste@juliana.test',
                'profissional', 'Esteticista', true)
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
        VALUES (v_prof, v_clinica, 'profissional', true)
        ON CONFLICT (profissional_id, clinica_id) DO NOTHING;
    END IF;

    -- ------------------------------------------------------ cliente (reusa/cria)
    SELECT id INTO v_cliente FROM public.perfis
    WHERE tipo = 'cliente' AND ativo = true
    ORDER BY criado_em LIMIT 1;

    IF v_cliente IS NULL THEN
        v_cliente := 'a0000002-0000-4000-8000-000000000002';
        INSERT INTO auth.users (
            instance_id, id, aud, role, email, encrypted_password,
            email_confirmed_at, last_sign_in_at, raw_app_meta_data,
            raw_user_meta_data, is_super_admin, created_at, updated_at,
            confirmation_token, recovery_token, email_change_token_new, email_change
        ) VALUES (
            '00000000-0000-0000-0000-000000000000', v_cliente,
            'authenticated', 'authenticated',
            'cliente.teste@juliana.test',
            extensions.crypt('Teste@123', extensions.gen_salt('bf')),
            now(), now(),
            jsonb_build_object('provider','email','providers',array['email']),
            jsonb_build_object('full_name','Ana Clara (Teste)','tipo','cliente'),
            false, now(), now(), '', '', '', ''
        ) ON CONFLICT (id) DO NOTHING;

        INSERT INTO auth.identities (
            id, user_id, identity_data, provider, last_sign_in_at,
            created_at, updated_at, provider_id
        ) VALUES (
            gen_random_uuid(), v_cliente,
            format('{"sub":"%s","email":"%s"}', v_cliente::text, 'cliente.teste@juliana.test')::jsonb,
            'email', now(), now(), now(), 'cliente.teste@juliana.test'
        ) ON CONFLICT DO NOTHING;

        INSERT INTO public.perfis (id, nome_completo, email, tipo, ativo)
        VALUES (v_cliente, 'Ana Clara (Teste)', 'cliente.teste@juliana.test', 'cliente', true)
        ON CONFLICT (id) DO NOTHING;
    END IF;

    -- ------------------------------------- agendamento concluído + avaliação
    -- (criado_em = data_hora para satisfazer o CHECK chk_data_hora_futura)
    IF NOT EXISTS (SELECT 1 FROM public.avaliacoes WHERE id = v_aval) THEN
        INSERT INTO public.agendamentos (
            id, clinica_id, cliente_id, profissional_id, servico_id,
            data_hora, valor_total, status, forma_pagamento, pago,
            data_pagamento, criado_em
        ) VALUES (
            v_agend, v_clinica, v_cliente, v_prof, v_servico,
            v_quando, v_preco, 'concluido', 'pix', true, v_quando, v_quando
        ) ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.avaliacoes (
            id, agendamento_id, clinica_id, cliente_id, profissional_id,
            nota, comentario, tags, fotos, criado_em
        ) VALUES (
            v_aval, v_agend, v_clinica, v_cliente, v_prof,
            5,
            'Atendimento impecável! A pele ficou renovada e a profissional foi super atenciosa.',
            '["Pontual","Ambiente agradável","Resultado excelente"]'::jsonb,
            '[]'::jsonb,
            v_quando + interval '2 hours'
        ) ON CONFLICT (id) DO NOTHING;
    END IF;

    RAISE NOTICE 'OK — serviço %, pacote %, avaliação % criados para a clínica %.',
        v_servico, v_pacote, v_aval, v_clinica;
END $$;
