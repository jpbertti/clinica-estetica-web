-- ============================================================================
-- SEED DE DEMONSTRAÇÃO
-- ----------------------------------------------------------------------------
-- Cria dados de teste:
--   * 1 super admin  (super@demo.com / 123456)
--   * 3 clínicas
--   * 1 admin por clínica   (admin.<slug>@demo.com / 123456)
--   * 2 profissionais por clínica          (senha 123456)
--   * 2 serviços por clínica, vinculados aos 2 profissionais
--   * 2 pacotes por clínica, vinculados aos 2 profissionais
--
-- Extras (pra deixar a clínica utilizável de verdade): assinatura ATIVA,
-- linha de configuracoes_clinica e horário de trabalho seg–sex 08–18 dos profs.
--
-- Idempotente: rode quantas vezes quiser.
--   * usuários: pulados se o e-mail já existir;
--   * clínicas: puladas se o slug já existir (e, nesse caso, todo o conteúdo
--     daquela clínica também é pulado).
--
-- COMO RODAR: cole TODO este arquivo no SQL Editor do Supabase e execute.
-- A senha de todos é 123456 (e-mail já confirmado, pode logar direto).
-- ============================================================================

SET search_path = public, extensions;

-- Helper temporário: cria (ou reaproveita) um usuário de Auth + perfil.
-- Vive só nesta sessão (pg_temp); some sozinho ao terminar.
CREATE OR REPLACE FUNCTION pg_temp.seed_user(
  p_email    text,
  p_password text,
  p_nome     text,
  p_tipo     text,
  p_telefone text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SET search_path = public, extensions
AS $fn$
DECLARE
  v_id uuid;
BEGIN
  -- Reaproveita o auth user se já existir (não mexe na senha); senão, cria.
  SELECT id INTO v_id FROM auth.users WHERE email = p_email;

  IF v_id IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, last_sign_in_at,
      raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      gen_random_uuid(),
      'authenticated', 'authenticated',
      p_email,
      crypt(p_password, gen_salt('bf')),
      now(), now(),
      jsonb_build_object('provider', 'email', 'providers', array['email']),
      jsonb_build_object('full_name', p_nome, 'tipo', p_tipo),
      false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_id;

    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    ) VALUES (
      gen_random_uuid(), v_id,
      jsonb_build_object('sub', v_id::text, 'email', p_email),
      'email', now(), now(), now(), p_email
    );
  END IF;

  -- Garante o perfil SEMPRE (mesmo se o auth user já existia). É isto que evita
  -- o erro "conta sem perfil" no login. Remove perfil órfão de mesmo e-mail.
  DELETE FROM public.perfis WHERE email = p_email AND id <> v_id;

  INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo, criado_em, ultimo_login)
  VALUES (v_id, p_nome, p_email, NULLIF(btrim(p_telefone), ''), p_tipo, true, now(), now())
  ON CONFLICT (id) DO UPDATE SET
    nome_completo = EXCLUDED.nome_completo,
    telefone      = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
    tipo          = EXCLUDED.tipo,
    ativo         = true;

  RETURN v_id;
END;
$fn$;

DO $$
DECLARE
  v_plano_id   uuid;
  v_sa_id      uuid;

  v_clinica_id uuid;
  v_admin      uuid;
  v_prof1      uuid;
  v_prof2      uuid;
  v_serv1      uuid;
  v_serv2      uuid;
  v_pac1       uuid;
  v_pac2       uuid;
  v_email_admin text;
  v_email1     text;
  v_email2     text;

  i int;
  d int;

  -- Dados das 3 clínicas (índice i = clínica).
  v_clin_nome  text[] := array['Espaço Bella Estética', 'Clínica Renova', 'Studio Áurea'];
  v_clin_slug  text[] := array['bella-estetica',        'renova',         'studio-aurea'];
  v_clin_cid   text[] := array['São Paulo',             'Rio de Janeiro', 'Belo Horizonte'];
  v_clin_uf    text[] := array['SP',                    'RJ',             'MG'];

  -- 2 profissionais por clínica (i = clínica, j = 1..2).
  v_prof_nome  text[] := array[
    array['Ana Souza',   'Bruno Lima'],
    array['Carla Mendes','Diego Rocha'],
    array['Elaine Costa','Felipe Alves']
  ];

  -- 2 serviços por clínica.
  v_serv_nome  text[] := array[
    array['Limpeza de Pele Profunda', 'Massagem Relaxante'],
    array['Peeling Facial',           'Drenagem Linfática'],
    array['Microagulhamento',         'Massagem Modeladora']
  ];

  -- 2 pacotes por clínica.
  v_pac_nome   text[] := array[
    array['Pacote Facial Glow (5 sessões)',  'Pacote Corporal Detox (10 sessões)'],
    array['Pacote Renovação Facial (5 ses.)','Pacote Modelador (10 sessões)'],
    array['Pacote Skin Care (5 sessões)',    'Pacote Bem-Estar (10 sessões)']
  ];
BEGIN
  -- ----------------------------------------------------------------------
  -- Plano dedicado do seed, com ACESSO TOTAL e INATIVO.
  -- * ACESSO TOTAL ("Acesso a todos os recursos"): libera tudo em
  --   fn_clinic_has_feature, evitando os triggers de enforcement (ex.: a
  --   feature "pacotes_produtos" exigida ao criar pacotes). Por isso não
  --   reutilizamos um plano real, que pode ter recursos restritos.
  -- * ativo=false: NÃO aparece na vitrine de planos da landing/cadastro (que
  --   listam só ativos), mas continua válido como plano das clínicas de seed.
  -- ----------------------------------------------------------------------
  SELECT id INTO v_plano_id
  FROM public.planos_assinatura WHERE nome = 'Demo (seed)' LIMIT 1;

  IF v_plano_id IS NULL THEN
    INSERT INTO public.planos_assinatura (nome, descricao, preco_mensal, ativo, ordem, recursos, recursos_codigos)
    VALUES ('Demo (seed)', 'Plano de demonstracao (seed) - acesso total', 0, false, 999,
            '["Acesso a todos os recursos"]'::jsonb,
            ARRAY['nfe', 'pacotes_produtos', 'promocoes_destaque', 'relatorios_avancados', 'multi_clinica', 'api_integracoes'])
    RETURNING id INTO v_plano_id;
  ELSE
    -- Garante que fique inativo (some da vitrine), mesmo se foi criado ativo antes.
    UPDATE public.planos_assinatura SET ativo = false WHERE id = v_plano_id;
  END IF;

  -- ----------------------------------------------------------------------
  -- Super admin (sem vínculo de clínica).
  -- ----------------------------------------------------------------------
  v_sa_id := pg_temp.seed_user('super@demo.com', '123456', 'Super Admin Demo', 'super_admin');
  RAISE NOTICE 'Super admin: % (super@demo.com / 123456)', v_sa_id;

  -- ----------------------------------------------------------------------
  -- 3 clínicas
  -- ----------------------------------------------------------------------
  FOR i IN 1..3 LOOP
    SELECT id INTO v_clinica_id FROM public.clinicas WHERE slug = v_clin_slug[i];
    IF v_clinica_id IS NOT NULL THEN
      RAISE NOTICE 'Clínica "%" (slug %) já existe — pulando.', v_clin_nome[i], v_clin_slug[i];
      CONTINUE;
    END IF;

    INSERT INTO public.clinicas (nome_comercial, slug, cidade, uf, descricao, ativo)
    VALUES (v_clin_nome[i], v_clin_slug[i], v_clin_cid[i], v_clin_uf[i],
            'Clínica de estética (dados de demonstração).', true)
    RETURNING id INTO v_clinica_id;

    -- configuração + assinatura ativa (deixa a clínica liberada no app).
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, cidade, uf)
    VALUES (v_clinica_id, v_clin_nome[i], v_clin_cid[i], v_clin_uf[i])
    ON CONFLICT (clinica_id) DO NOTHING;

    INSERT INTO public.assinaturas_clinicas
      (clinica_id, plano_id, status, ciclo, data_inicio, proximo_vencimento)
    VALUES
      (v_clinica_id, v_plano_id, 'ativa', 'mensal', now(), now() + interval '1 month')
    ON CONFLICT (clinica_id) DO NOTHING;

    -- Admin da clínica (login do painel /admin).
    v_email_admin := 'admin.' || v_clin_slug[i] || '@demo.com';
    v_admin := pg_temp.seed_user(v_email_admin, '123456', 'Admin ' || v_clin_nome[i], 'admin', NULL);
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_admin, v_clinica_id, 'admin')
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = 'admin', ativo = true;

    -- 2 profissionais (e-mail derivado do slug → único).
    v_email1 := lower(split_part(v_prof_nome[i][1], ' ', 1)) || '.' || v_clin_slug[i] || '@demo.com';
    v_email2 := lower(split_part(v_prof_nome[i][2], ' ', 1)) || '.' || v_clin_slug[i] || '@demo.com';
    v_prof1 := pg_temp.seed_user(v_email1, '123456', v_prof_nome[i][1], 'profissional', NULL);
    v_prof2 := pg_temp.seed_user(v_email2, '123456', v_prof_nome[i][2], 'profissional', NULL);

    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_prof1, v_clinica_id, 'profissional'), (v_prof2, v_clinica_id, 'profissional')
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = 'profissional', ativo = true;

    -- Horário seg–sex 08–18 dos 2 profissionais (pra ficarem agendáveis).
    FOR d IN 1..5 LOOP
      INSERT INTO public.horarios_trabalho_profissional
        (profissional_id, clinica_id, dia_semana, hora_inicio, hora_fim, fechado)
      VALUES
        (v_prof1, v_clinica_id, d, '08:00', '18:00', false),
        (v_prof2, v_clinica_id, d, '08:00', '18:00', false)
      ON CONFLICT (profissional_id, clinica_id, dia_semana) DO NOTHING;
    END LOOP;

    -- 2 serviços.
    INSERT INTO public.servicos (clinica_id, nome, descricao, preco, duracao_minutos, ativo)
    VALUES (v_clinica_id, v_serv_nome[i][1], 'Serviço de demonstração.', 150.00, 60, true)
    RETURNING id INTO v_serv1;
    INSERT INTO public.servicos (clinica_id, nome, descricao, preco, duracao_minutos, ativo)
    VALUES (v_clinica_id, v_serv_nome[i][2], 'Serviço de demonstração.', 120.00, 50, true)
    RETURNING id INTO v_serv2;

    -- Vincula os 2 serviços aos 2 profissionais.
    INSERT INTO public.profissional_servicos (profissional_id, servico_id) VALUES
      (v_prof1, v_serv1), (v_prof1, v_serv2),
      (v_prof2, v_serv1), (v_prof2, v_serv2)
    ON CONFLICT DO NOTHING;

    -- 2 pacotes.
    INSERT INTO public.pacotes_templates (clinica_id, titulo, descricao, valor_total, quantidade_sessoes, ativo)
    VALUES (v_clinica_id, v_pac_nome[i][1], 'Pacote de demonstração.', 650.00, 5, true)
    RETURNING id INTO v_pac1;
    INSERT INTO public.pacotes_templates (clinica_id, titulo, descricao, valor_total, quantidade_sessoes, ativo)
    VALUES (v_clinica_id, v_pac_nome[i][2], 'Pacote de demonstração.', 1100.00, 10, true)
    RETURNING id INTO v_pac2;

    -- Conteúdo dos pacotes (cada um aponta pra um serviço).
    INSERT INTO public.pacote_servicos (pacote_id, servico_id, quantidade_sessoes) VALUES
      (v_pac1, v_serv1, 5),
      (v_pac2, v_serv2, 10)
    ON CONFLICT DO NOTHING;

    -- Vincula os 2 pacotes aos 2 profissionais.
    INSERT INTO public.profissional_pacotes (profissional_id, pacote_id) VALUES
      (v_prof1, v_pac1), (v_prof1, v_pac2),
      (v_prof2, v_pac1), (v_prof2, v_pac2)
    ON CONFLICT DO NOTHING;

    RAISE NOTICE 'Clínica "%" criada: % (admin: %, profissionais: %, %)',
      v_clin_nome[i], v_clinica_id, v_email_admin, v_email1, v_email2;
  END LOOP;

  RAISE NOTICE 'Seed concluído. Senha de todos: 123456';
END $$;
