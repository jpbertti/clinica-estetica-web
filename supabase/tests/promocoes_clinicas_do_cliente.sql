-- ============================================================================
-- Testes: promoções das clínicas da cliente (agendamentos, favoritas, visitas).
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/promocoes_clinicas_do_cliente.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica,
-- renova, studio-aurea).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
-- Limpa o JWT depois do RESET ROLE (a trava de clínica suspensa lê o JWT).
CREATE FUNCTION pg_temp.sem_jwt() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- A lista da cliente logada, como texto: "slug:prioridade, ..." na ordem.
CREATE FUNCTION pg_temp.lista() RETURNS TEXT LANGUAGE sql AS $$
    SELECT COALESCE(string_agg(c.slug || ':' || m.prioridade, ', ' ORDER BY m.ord), '')
      FROM (SELECT x.*, row_number() OVER () AS ord FROM public.minhas_clinicas_promocao() x) m
      JOIN public.clinicas c ON c.id = m.clinica_id;
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; c3 UUID; p1 UUID; s1 UUID; p3 UUID; s3 UUID; cli1 UUID; cli2 UUID; ag UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT id INTO c3 FROM public.clinicas WHERE slug = 'studio-aurea';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p3 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c3 AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s3 FROM public.servicos WHERE clinica_id = c3 ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR c3 IS NULL OR p1 IS NULL OR s1 IS NULL OR p3 IS NULL OR s3 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    cli1 := '00000000-0000-4000-a000-0000000000d1';
    cli2 := '00000000-0000-4000-a000-0000000000d2';
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'teste.cli1@promo.test', '', now(), now(), now(), '{}', '{}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'teste.cli2@promo.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli1, 'Cliente Um', 'teste.cli1@promo.test', 'cliente'),
           (cli2, 'Cliente Dois', 'teste.cli2@promo.test', 'cliente')
    ON CONFLICT (id) DO NOTHING;

    -- Agendamento futuro na bella (prioridade 1) e favorita na renova (2).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli1, p1, s1, date_trunc('day', now()) + interval '47 days 4 hours 13 minutes', 100, 'pendente')
    RETURNING id INTO ag;
    INSERT INTO public.clinicas_favoritas (cliente_id, clinica_id) VALUES (cli1, c2);

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('c3', c3), ('p3', p3), ('s3', s3),
                            ('cli1', cli1), ('cli2', cli2), ('ag', ag);
END $$;

-- ── visitas ────────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT public.registrar_visita_clinica(pg_temp.id('c3'));
SELECT public.registrar_visita_clinica(pg_temp.id('c3'));
SELECT pg_temp.ok('P1 visita fica registrada, uma linha por clínica',
    (SELECT count(*) FROM public.clinicas_visitadas WHERE clinica_id = pg_temp.id('c3')) = 1);
SELECT pg_temp.ok('P2 ordem: agendamento futuro, favorita, visitada',
    pg_temp.lista() = 'bella-estetica:1, renova:2, studio-aurea:4', pg_temp.lista());
DO $$ BEGIN
    INSERT INTO public.clinicas_visitadas (cliente_id, clinica_id) VALUES (pg_temp.id('cli2'), pg_temp.id('c1'));
    PERFORM pg_temp.ok('P3 não registra visita em nome de outra pessoa', false);
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    PERFORM pg_temp.ok('P3 não registra visita em nome de outra pessoa', true);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- Atendimento já feito na studio-aurea: passa de visitada (4) para atendida (3).
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, criado_em)
VALUES (pg_temp.id('c3'), pg_temp.id('cli1'), pg_temp.id('p3'), pg_temp.id('s3'),
        now() - interval '20 days', 100, 'concluido', now() - interval '21 days');
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT pg_temp.ok('P4 atendimento passado vale mais que só visita',
    pg_temp.lista() = 'bella-estetica:1, renova:2, studio-aurea:3', pg_temp.lista());
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- Agendamento cancelado não conta.
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('ag');
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT pg_temp.ok('P5 agendamento cancelado não traz a clínica',
    pg_temp.lista() = 'renova:2, studio-aurea:3', pg_temp.lista());
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- Clínica inativa fica de fora, e visitar uma inativa não grava nada.
UPDATE public.clinicas SET ativo = false WHERE id = pg_temp.id('c2');
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT pg_temp.ok('P6 clínica inativa fica de fora', pg_temp.lista() = 'studio-aurea:3', pg_temp.lista());
SELECT public.registrar_visita_clinica(pg_temp.id('c2'));
SELECT pg_temp.ok('P7 visita a clínica inativa não grava',
    NOT EXISTS (SELECT 1 FROM public.clinicas_visitadas WHERE clinica_id = pg_temp.id('c2')));
RESET ROLE;
SELECT pg_temp.sem_jwt();
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('c2');

-- ── outra pessoa e visitante ───────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('P8 outra pessoa recebe a própria lista (vazia)', pg_temp.lista() = '', pg_temp.lista());
SELECT pg_temp.ok('P9 outra pessoa não vê as visitas de ninguém',
    (SELECT count(*) FROM public.clinicas_visitadas) = 0);
DELETE FROM public.clinicas_visitadas;
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('P10 outra pessoa não apaga as visitas de ninguém',
    EXISTS (SELECT 1 FROM public.clinicas_visitadas WHERE cliente_id = pg_temp.id('cli1')));

SELECT pg_temp.ok('P11 visitante não chama ' || f, NOT has_function_privilege('anon', f, 'EXECUTE'))
  FROM unnest(ARRAY['public.registrar_visita_clinica(uuid)', 'public.minhas_clinicas_promocao()']) f;
SELECT pg_temp.ok('P12 visitante não lê visitas',
    NOT has_table_privilege('anon', 'public.clinicas_visitadas', 'SELECT'));

-- ── guarda só as 20 mais recentes ──────────────────────────────────────────
INSERT INTO public.clinicas (nome_comercial, slug, ativo)
SELECT 'Teste visita ' || i, 'teste-visita-' || i, true FROM generate_series(1, 21) i;
SELECT pg_temp.como(pg_temp.id('cli1'));
DO $$
DECLARE i INT; v UUID;
BEGIN
    -- Uma de cada vez, em ordem: a teste-visita-1 é a mais antiga.
    FOR i IN 1..21 LOOP
        SELECT id INTO v FROM public.clinicas WHERE slug = 'teste-visita-' || i;
        PERFORM public.registrar_visita_clinica(v);
    END LOOP;
END $$;
SELECT pg_temp.ok('P13 ficam só as 20 visitas mais recentes',
    (SELECT count(*) FROM public.clinicas_visitadas) = 20
    AND NOT EXISTS (SELECT 1 FROM public.clinicas_visitadas v JOIN public.clinicas c ON c.id = v.clinica_id
                     WHERE c.slug IN ('studio-aurea', 'teste-visita-1')),
    (SELECT count(*) FROM public.clinicas_visitadas)::TEXT);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── conta excluída (LGPD) ──────────────────────────────────────────────────
UPDATE public.perfis SET ativo = false WHERE id = pg_temp.id('cli1');
SELECT pg_temp.ok('P14 conta excluída perde as visitas',
    NOT EXISTS (SELECT 1 FROM public.clinicas_visitadas WHERE cliente_id = pg_temp.id('cli1')));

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
