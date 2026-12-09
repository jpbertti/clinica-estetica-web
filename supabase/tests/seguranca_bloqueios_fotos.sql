-- ============================================================================
-- Testes: bloqueios da agenda sem dados internos para o público e limites do
-- bucket 'antes-depois'.
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/seguranca_bloqueios_fotos.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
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
    c1 UUID; p1 UUID; a1 UUID; b1 UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000000b1';
    dia DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'teste.bloq1@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Bloq Cliente"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Bloq Cliente', 'teste.bloq1@seguranca.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.bloqueios_agenda (clinica_id, profissional_id, usuario_id, data, dia_todo, motivo)
    VALUES (c1, p1, p1, dia, true, 'teste_bloq consulta médica')
    RETURNING id INTO b1;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('u1', u1), ('b1', b1);
END $$;

-- ── leitura direta da tabela ───────────────────────────────────────────────
SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('B1 anon vê data e horário do bloqueio', count(*) = 1, count(*)::text)
  FROM (SELECT id, clinica_id, profissional_id, data, dia_todo, hora_inicio, hora_fim
          FROM public.bloqueios_agenda WHERE id = pg_temp.id('b1')) x;
DO $$ BEGIN
    PERFORM motivo FROM public.bloqueios_agenda LIMIT 1;
    PERFORM pg_temp.ok('B2 anon não lê o motivo', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('B2 anon não lê o motivo', true);
END $$;
DO $$ BEGIN
    PERFORM usuario_id FROM public.bloqueios_agenda LIMIT 1;
    PERFORM pg_temp.ok('B3 anon não lê quem bloqueou', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('B3 anon não lê quem bloqueou', true);
END $$;
SELECT pg_temp.ok('B4 anon recebe o bloqueio pela RPC, sem motivo',
    count(*) = 1 AND bool_and(motivo IS NULL AND usuario_id IS NULL AND criado_por IS NULL))
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date, NULL)
 WHERE id = pg_temp.id('b1');
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    PERFORM motivo FROM public.bloqueios_agenda LIMIT 1;
    PERFORM pg_temp.ok('B5 cliente logado não lê o motivo', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('B5 cliente logado não lê o motivo', true);
END $$;
SELECT pg_temp.ok('B6 cliente recebe o bloqueio pela RPC, sem motivo',
    count(*) = 1 AND bool_and(motivo IS NULL AND usuario_id IS NULL))
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date, NULL)
 WHERE id = pg_temp.id('b1');
RESET ROLE;

-- ── equipe da clínica ──────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B7 profissional da clínica lê o motivo pela RPC',
    count(*) = 1 AND bool_and(motivo = 'teste_bloq consulta médica'))
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date, NULL)
 WHERE id = pg_temp.id('b1');
INSERT INTO public.bloqueios_agenda (clinica_id, profissional_id, data, dia_todo, motivo)
VALUES (pg_temp.id('c1'), pg_temp.id('p1'), current_date + 61, true, 'teste_bloq criado');
SELECT pg_temp.ok('B8 profissional ainda cria bloqueio', count(*) = 1)
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date + 61, current_date + 61)
 WHERE motivo = 'teste_bloq criado';
DELETE FROM public.bloqueios_agenda WHERE id = pg_temp.id('b1');
RESET ROLE;
SELECT pg_temp.ok('B9 profissional ainda apaga o próprio bloqueio', count(*) = 0)
  FROM public.bloqueios_agenda WHERE id = pg_temp.id('b1');

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B10 admin lê o motivo pela RPC', count(*) = 1)
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date + 61, current_date + 61)
 WHERE motivo = 'teste_bloq criado';
SELECT pg_temp.ok('B11 período respeita a data final', count(*) = 0)
  FROM public.bloqueios_agenda_periodo(pg_temp.id('c1'), current_date, current_date + 1)
 WHERE motivo = 'teste_bloq criado';
RESET ROLE;

-- ── bucket antes-depois ────────────────────────────────────────────────────
SELECT pg_temp.ok('B12 antes-depois tem limite de tamanho',
    file_size_limit IS NOT NULL AND file_size_limit <= 10485760, file_size_limit::text)
  FROM storage.buckets WHERE id = 'antes-depois';
SELECT pg_temp.ok('B13 antes-depois só aceita imagem',
    allowed_mime_types IS NOT NULL
    AND allowed_mime_types <@ ARRAY['image/jpeg', 'image/png', 'image/webp'],
    allowed_mime_types::text)
  FROM storage.buckets WHERE id = 'antes-depois';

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
