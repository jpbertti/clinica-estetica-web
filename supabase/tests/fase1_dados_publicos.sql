-- ============================================================================
-- Testes da Fase 1 — dados expostos (perfis, configurações, avaliações)
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/fase1_dados_publicos.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica, renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; s1 UUID; p1 UUID; a1 UUID; ag UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000000d1';
    u3 UUID := '00000000-0000-4000-a000-0000000000d3';
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days');
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c2)
     LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR s1 IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'teste.dados1@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Dados Cliente"}'),
           ('00000000-0000-0000-0000-000000000000', u3, 'authenticated', 'authenticated',
            'teste.dados3@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Dados Estranho"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (u1, 'Dados Cliente', 'teste.dados1@fase1.test', '11911110001', 'cliente'),
           (u3, 'Dados Estranho', 'teste.dados3@fase1.test', '11922220003', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', telefone = EXCLUDED.telefone;

    UPDATE public.perfis SET cpf = '52998224725' WHERE id = p1;
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 33 WHERE profissional_id = p1 AND clinica_id = c1;

    -- u1 é cliente da Bella (atendimento marcado como concluído; o check exige data futura); u3 não tem vínculo
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '9 days 10 hours', 200, 'concluido')
    RETURNING id INTO ag;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('a1', a1), ('u1', u1), ('u3', u3), ('ag', ag);
END $$;

-- ── perfis ─────────────────────────────────────────────────────────────────
-- D1/D2: anon não lê linhas nem colunas sensíveis
SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('D1 anon não vê perfis', count(*) = 0, count(*)::text) FROM public.perfis;
DO $$ BEGIN
    PERFORM cpf FROM public.perfis LIMIT 1;
    PERFORM pg_temp.ok('D2 anon não lê CPF', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D2 anon não lê CPF', true);
END $$;
-- D3: vitrine pública por RPC (sem contato)
SELECT pg_temp.ok('D3 perfis_publicos mostra a equipe', count(*) = 1)
  FROM public.perfis_publicos(ARRAY[pg_temp.id('p1'), pg_temp.id('u1')]);
RESET ROLE;

-- D4: cliente sem vínculo não vê a equipe da clínica
SELECT pg_temp.como(pg_temp.id('u3'));
SELECT pg_temp.ok('D4 cliente sem vínculo não vê profissional', count(*) = 0)
  FROM public.perfis WHERE id = pg_temp.id('p1');
RESET ROLE;

-- D5: cliente da clínica vê nome do profissional, mas não CPF/comissão
SELECT pg_temp.como(pg_temp.id('u1'));
SELECT pg_temp.ok('D5 cliente vê o profissional que o atende', count(*) = 1)
  FROM public.perfis WHERE id = pg_temp.id('p1');
DO $$ BEGIN
    PERFORM comissao_agendamentos_percentual FROM public.perfis WHERE id = pg_temp.id('p1');
    PERFORM pg_temp.ok('D6 cliente não lê comissão', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D6 cliente não lê comissão', true);
END $$;
SELECT pg_temp.ok('D7 dados internos negados ao cliente', count(*) = 0)
  FROM public.perfis_dados_internos(ARRAY[pg_temp.id('p1')], pg_temp.id('c1'));
-- D8: o próprio usuário lê o próprio CPF pela RPC e não vê outros clientes
UPDATE public.perfis SET cpf = '11144477735' WHERE id = auth.uid();
SELECT pg_temp.ok('D8 próprio CPF pela RPC', cpf = '11144477735', cpf)
  FROM public.perfis_dados_internos(ARRAY[pg_temp.id('u1')]);
SELECT pg_temp.ok('D9 cliente não vê outro cliente', count(*) = 0)
  FROM public.perfis WHERE id = pg_temp.id('u3');
RESET ROLE;

-- D10: admin lê comissão da equipe (sem CPF)
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D10 admin lê comissão, não CPF',
    comissao_agendamentos_percentual = 33 AND cpf IS NULL)
  FROM public.perfis_dados_internos(ARRAY[pg_temp.id('p1')], pg_temp.id('c1'));

-- D11: profissional/admin não lista clientes de fora da clínica
SELECT pg_temp.ok('D11 equipe não vê cliente sem vínculo', count(*) = 0)
  FROM public.perfis WHERE id = pg_temp.id('u3');

-- D12–D14: busca de clientes
SELECT pg_temp.ok('D12 busca parcial acha cliente da clínica',
    EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), 'Dados') WHERE id = pg_temp.id('u1'))
    AND NOT EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), 'Dados') WHERE id = pg_temp.id('u3')));
SELECT pg_temp.ok('D13 cliente de fora só com e-mail/telefone exatos',
    EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), 'TESTE.dados3@fase1.test') WHERE id = pg_temp.id('u3'))
    AND EXISTS (SELECT 1 FROM public.buscar_clientes(pg_temp.id('c1'), '(11) 92222-0003') WHERE id = pg_temp.id('u3')));
DO $$ BEGIN
    PERFORM * FROM public.buscar_clientes(pg_temp.id('c2'), NULL);
    PERFORM pg_temp.ok('D14 busca em clínica alheia recusada', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D14 busca em clínica alheia recusada', true);
END $$;

-- ── configurações ──────────────────────────────────────────────────────────
SELECT pg_temp.ok('D15 membro lê taxas pela RPC', count(*) = 1)
  FROM public.config_financeira(pg_temp.id('c1'));
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    PERFORM taxa_debito FROM public.configuracoes_clinica LIMIT 1;
    PERFORM pg_temp.ok('D16 cliente não lê taxas', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D16 cliente não lê taxas', true);
END $$;
SELECT pg_temp.ok('D17 config_financeira vazia para cliente', count(*) = 0)
  FROM public.config_financeira(pg_temp.id('c1'));
SELECT pg_temp.ok('D18 cliente ainda lê dados públicos da clínica', count(*) = 1)
  FROM public.configuracoes_clinica WHERE clinica_id = pg_temp.id('c1') AND prazo_cancelamento_horas IS NOT NULL;

-- ── avaliações ─────────────────────────────────────────────────────────────
DO $$ BEGIN
    INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
    VALUES (pg_temp.id('ag'), pg_temp.id('c2'), pg_temp.id('u1'), pg_temp.id('p1'), 5, 'clínica errada');
    PERFORM pg_temp.ok('D19 avaliação com clínica trocada recusada', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D19 avaliação com clínica trocada recusada', true);
END $$;
INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
VALUES (pg_temp.id('ag'), pg_temp.id('c1'), pg_temp.id('u1'), pg_temp.id('p1'), 5, 'teste_dados');
SELECT pg_temp.ok('D20 cliente avalia o próprio atendimento', count(*) = 1)
  FROM public.avaliacoes WHERE comentario = 'teste_dados';
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('u3'));
SELECT pg_temp.ok('D21 estranho não lê avaliação alheia', count(*) = 0)
  FROM public.avaliacoes WHERE comentario = 'teste_dados';
DO $$ BEGIN
    INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
    VALUES (pg_temp.id('ag'), pg_temp.id('c1'), pg_temp.id('u3'), pg_temp.id('p1'), 1, 'falsa');
    PERFORM pg_temp.ok('D22 avaliação de atendimento alheio recusada', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('D22 avaliação de atendimento alheio recusada', true);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('D23 profissional lê avaliação recebida', count(*) = 1)
  FROM public.avaliacoes WHERE comentario = 'teste_dados';
RESET ROLE;

SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('D24 anon não lê avaliacoes direto', count(*) = 0) FROM public.avaliacoes;
SELECT pg_temp.ok('D25 vitrine de avaliações segue pela RPC', count(*) >= 1)
  FROM public.get_clinic_reviews(pg_temp.id('c1'), 50) WHERE comentario = 'teste_dados';
RESET ROLE;

-- Resultado (o erro desfaz tudo)
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
