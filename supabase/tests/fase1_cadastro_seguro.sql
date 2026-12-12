-- ============================================================================
-- Testes da Fase 1 — cadastro seguro (handle_new_user e register_user_as_admin)
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/fase1_cadastro_seguro.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica, renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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

-- ── handle_new_user: o cadastro (como o servidor de Auth faz) ──────────────
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; p1 UUID;
    u_sa  UUID := '00000000-0000-4000-a000-0000000000e1';
    u_adm UUID := '00000000-0000-4000-a000-0000000000e2';
    u_ggl UUID := '00000000-0000-4000-a000-0000000000e3';
    v_tipo TEXT; v_nome TEXT; v_foto TEXT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c2)
     LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF p1 IS NULL THEN RAISE EXCEPTION 'Seed sem profissional na Bella.'; END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('p1', p1);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u_sa, 'authenticated', 'authenticated',
            'teste.cad1@fase1.test', '', now(), now(), now(), '{}',
            '{"nome_completo":"Invasor","tipo":"super_admin"}'),
           ('00000000-0000-0000-0000-000000000000', u_adm, 'authenticated', 'authenticated',
            'teste.cad2@fase1.test', '', now(), now(), now(), '{}',
            '{"nome_completo":"Quase Admin","tipo":"admin"}'),
           ('00000000-0000-0000-0000-000000000000', u_ggl, 'authenticated', 'authenticated',
            'teste.cad3@fase1.test', '', now(), now(), now(), '{"provider":"google"}',
            '{"full_name":"Cliente Google","avatar_url":"https://exemplo.test/foto.png"}');

    SELECT tipo INTO v_tipo FROM public.perfis WHERE id = u_sa;
    PERFORM pg_temp.ok('K1 signUp com tipo super_admin nasce cliente', v_tipo = 'cliente', v_tipo);
    SELECT tipo INTO v_tipo FROM public.perfis WHERE id = u_adm;
    PERFORM pg_temp.ok('K2 signUp com tipo admin nasce cliente', v_tipo = 'cliente', v_tipo);
    SELECT tipo, nome_completo, avatar_url INTO v_tipo, v_nome, v_foto FROM public.perfis WHERE id = u_ggl;
    PERFORM pg_temp.ok('K3 conta do Google usa nome e foto do Google',
        v_tipo = 'cliente' AND v_nome = 'Cliente Google' AND v_foto = 'https://exemplo.test/foto.png',
        v_tipo || ' / ' || v_nome);
    INSERT INTO _ctx VALUES ('u_sa', u_sa);
END $$;

-- ── register_user_as_admin ─────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));

DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad4@fase1.test', 'Senha@2026', 'Novo Super',
        'super_admin', pg_temp.id('c1'), 'admin');
    PERFORM pg_temp.ok('K4 admin de clínica não cria super admin', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K4 admin de clínica não cria super admin', true);
END $$;

DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad5@fase1.test', 'Senha@2026', 'Prof Alheio',
        'profissional', pg_temp.id('c2'), 'profissional');
    PERFORM pg_temp.ok('K5 admin não cadastra em clínica alheia', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K5 admin não cadastra em clínica alheia', true);
END $$;

DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad6@fase1.test', 'Senha@2026', 'Papel Estranho',
        'profissional', pg_temp.id('c1'), 'dono');
    PERFORM pg_temp.ok('K6 papel fora da lista recusado', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K6 papel fora da lista recusado', true);
END $$;

DO $$ BEGIN
    INSERT INTO _ctx VALUES ('k7', public.register_user_as_admin('teste.cad7@fase1.test', 'Senha@2026',
        'Cliente Balcão', 'cliente', pg_temp.id('c1'), 'profissional', 'Cliente', '11933330007'));
    INSERT INTO _ctx VALUES ('k8', public.register_user_as_admin('teste.cad8@fase1.test', 'Senha@2026',
        'Prof Nova', 'profissional', pg_temp.id('c1'), 'profissional', 'Esteticista', '11933330008',
        NULL, 'nota interna'));
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.ok('K7/K8 admin cadastra na própria clínica', false, SQLERRM);
END $$;
RESET ROLE;

SELECT pg_temp.ok('K7 admin cadastra cliente na própria clínica (sem vínculo)',
    p.tipo = 'cliente' AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc WHERE pc.profissional_id = p.id),
    p.tipo)
  FROM public.perfis p WHERE p.id = pg_temp.id('k7');
SELECT pg_temp.ok('K8 admin cadastra profissional na própria clínica',
    p.tipo = 'profissional' AND pc.papel = 'profissional', p.tipo || ' / ' || COALESCE(pc.papel, '-'))
  FROM public.perfis p
  LEFT JOIN public.profissional_clinicas pc ON pc.profissional_id = p.id AND pc.clinica_id = pg_temp.id('c1')
 WHERE p.id = pg_temp.id('k8');
SELECT pg_temp.ok('K9 observação interna é gravada no vínculo', observacoes_internas = 'nota interna', observacoes_internas)
  FROM public.profissional_clinicas WHERE profissional_id = pg_temp.id('k8') AND clinica_id = pg_temp.id('c1');

-- K12/K13: profissional cadastra cliente na clínica dela, mas não equipe
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$ BEGIN
    INSERT INTO _ctx VALUES ('k12', public.register_user_as_admin('teste.cad12@fase1.test', 'Senha@2026',
        'Cliente da Recepção', 'cliente', pg_temp.id('c1'), 'profissional'));
    PERFORM pg_temp.ok('K12 profissional cadastra cliente na própria clínica', true);
EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.ok('K12 profissional cadastra cliente na própria clínica', false, SQLERRM);
END $$;
DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad13@fase1.test', 'Senha@2026', 'Colega',
        'profissional', pg_temp.id('c1'), 'profissional');
    PERFORM pg_temp.ok('K13 profissional não cadastra profissional', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K13 profissional não cadastra profissional', true);
END $$;
RESET ROLE;

-- K10: cliente comum não chama a RPC
SELECT pg_temp.como(pg_temp.id('u_sa'));
DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad10@fase1.test', 'Senha@2026', 'X',
        'cliente', pg_temp.id('c1'), 'profissional');
    PERFORM pg_temp.ok('K10 cliente não cadastra usuários', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K10 cliente não cadastra usuários', true);
END $$;
RESET ROLE;

-- K11: anon nem executa
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('role', 'anon', true);
DO $$ BEGIN
    PERFORM public.register_user_as_admin('teste.cad11@fase1.test', 'Senha@2026', 'X',
        'cliente', pg_temp.id('c1'), 'profissional');
    PERFORM pg_temp.ok('K11 anon não executa a RPC', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('K11 anon não executa a RPC', true);
END $$;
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
