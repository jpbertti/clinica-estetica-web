-- ============================================================================
-- Reagendar volta para "aguardando" (24/12)
-- ----------------------------------------------------------------------------
-- A cliente reagenda um agendamento que já estava confirmado: ele volta para
-- pendente (aguardando) e a confirmação de presença some, para ela confirmar de
-- novo no horário novo. Um agendamento pendente continua pendente.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/reagendar_volta_para_pendente.sql
--
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; s1 UUID; p1 UUID; agc UUID; agp UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000e1a01';
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days');
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR s1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (clínica bella-estetica incompleta).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'reagendar.pendente@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Reagendar Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Reagendar Teste', 'reagendar.pendente@exemplo.com', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '5 days 10 hours', 200, 'confirmado') RETURNING id INTO agc;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '6 days 10 hours', 200, 'pendente') RETURNING id INTO agp;
    -- A cliente já tinha confirmado a presença no confirmado (como o servidor grava).
    UPDATE public.agendamentos SET presenca_confirmada_em = now(), presenca_confirmada_por = 'cliente' WHERE id = agc;

    INSERT INTO _ctx VALUES ('u1', u1), ('agc', agc), ('agp', agp);
END $$;

-- ---------------------------------------------------------------------------
-- A cliente reagenda
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$
DECLARE r JSONB;
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days');
BEGIN
    r := public.cliente_reagendar_agendamento(pg_temp.id('agc'), dia + interval '13 days 15 hours');
    PERFORM pg_temp.ok('R1 reagendar um confirmado devolve pendente', r->>'status' = 'pendente', r::text);
    r := public.cliente_reagendar_agendamento(pg_temp.id('agp'), dia + interval '14 days 15 hours');
    PERFORM pg_temp.ok('R2 reagendar um pendente continua pendente', r->>'status' = 'pendente', r::text);
END $$;
RESET ROLE;

SELECT pg_temp.ok('R3 o confirmado ficou aguardando, no horário novo, sem a presença confirmada',
    a.status = 'pendente' AND a.presenca_confirmada_em IS NULL AND a.presenca_confirmada_por IS NULL
    AND a.remarcado_em IS NOT NULL,
    format('status=%s presenca=%s', a.status, a.presenca_confirmada_em))
  FROM public.agendamentos a WHERE a.id = pg_temp.id('agc');
SELECT pg_temp.ok('R4 o pendente segue pendente',
    a.status = 'pendente', a.status)
  FROM public.agendamentos a WHERE a.id = pg_temp.id('agp');

-- Resultado (o erro desfaz tudo). As falhas vêm primeiro.
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY ok, n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
