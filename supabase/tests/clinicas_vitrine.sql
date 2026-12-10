-- ============================================================================
-- Testes: lista de clínicas (nota das avaliações, busca por serviço, favoritas).
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/clinicas_vitrine.sql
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
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.visitante() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    SELECT set_config('role', 'anon', true);
$$;
-- Limpa o JWT depois do RESET ROLE: com "anon" no JWT, a trava de clínica
-- suspensa barraria reativar a clínica.
CREATE FUNCTION pg_temp.sem_jwt() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;

DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; cli1 UUID; cli2 UUID; ag UUID; i INT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    cli1 := '00000000-0000-4000-a000-0000000000c1';
    cli2 := '00000000-0000-4000-a000-0000000000c2';
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'teste.cli1@vitrine.test', '', now(), now(), now(), '{}', '{}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'teste.cli2@vitrine.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli1, 'Cliente Um', 'teste.cli1@vitrine.test', 'cliente'),
           (cli2, 'Cliente Dois', 'teste.cli2@vitrine.test', 'cliente')
    ON CONFLICT (id) DO NOTHING;

    -- Começa sem avaliações na clínica e dá duas notas: 5 e 4 (média 4,5).
    DELETE FROM public.avaliacoes WHERE clinica_id = c1;
    FOR i IN 1..2 LOOP
        -- Atendimento já feito: criado antes da data (a regra só barra marcar no passado).
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, criado_em)
        VALUES (c1, cli1, p1, s1, now() - (i * 30 || ' days')::interval + (i || ' hours')::interval, 100, 'concluido',
                now() - (i * 30 + 1 || ' days')::interval)
        RETURNING id INTO ag;
        INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
        VALUES (ag, c1, cli1, p1, 6 - i, 'comentário privado');
    END LOOP;

    INSERT INTO _ctx VALUES ('c1', c1), ('cli1', cli1), ('cli2', cli2);
END $$;

-- ── nota e busca, para quem não entrou ─────────────────────────────────────
SELECT pg_temp.visitante();
SELECT pg_temp.ok('V1 visitante vê a média e o total das avaliações',
    nota_media = 4.5 AND total_avaliacoes = 2,
    format('%s / %s', nota_media, total_avaliacoes))
  FROM public.clinicas_vitrine() WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.ok('V2 traz os serviços para a busca', length(servicos) > 0)
  FROM public.clinicas_vitrine() WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.ok('V3 visitante segue sem ler as avaliações em si',
    (SELECT count(*) FROM public.avaliacoes WHERE clinica_id = pg_temp.id('c1')) = 0);
SELECT pg_temp.ok('V4 clínica sem avaliações: total 0 e sem média',
    bool_and(total_avaliacoes = 0 AND nota_media IS NULL) IS NOT FALSE)
  FROM public.clinicas_vitrine() WHERE total_avaliacoes = 0;
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- Clínica inativa não aparece
UPDATE public.clinicas SET ativo = false WHERE id = pg_temp.id('c1');
SELECT pg_temp.visitante();
SELECT pg_temp.ok('V5 clínica inativa fica de fora',
    NOT EXISTS (SELECT 1 FROM public.clinicas_vitrine() WHERE clinica_id = pg_temp.id('c1')));
RESET ROLE;
SELECT pg_temp.sem_jwt();
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('c1');

-- ── favoritas ──────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli1'));
INSERT INTO public.clinicas_favoritas (clinica_id) VALUES (pg_temp.id('c1'));
SELECT pg_temp.ok('V6 cliente favorita uma clínica (dono = quem entrou)',
    EXISTS (SELECT 1 FROM public.clinicas_favoritas WHERE cliente_id = pg_temp.id('cli1')));
DO $$ BEGIN
    INSERT INTO public.clinicas_favoritas (cliente_id, clinica_id) VALUES (pg_temp.id('cli2'), pg_temp.id('c1'));
    PERFORM pg_temp.ok('V7 não favorita em nome de outra pessoa', false);
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    PERFORM pg_temp.ok('V7 não favorita em nome de outra pessoa', true);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('V8 outra pessoa não vê as favoritas de ninguém',
    (SELECT count(*) FROM public.clinicas_favoritas) = 0);
DELETE FROM public.clinicas_favoritas WHERE cliente_id = pg_temp.id('cli1');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V9 outra pessoa não apaga as favoritas de ninguém',
    EXISTS (SELECT 1 FROM public.clinicas_favoritas WHERE cliente_id = pg_temp.id('cli1')));

SELECT pg_temp.visitante();
DO $$ BEGIN
    PERFORM count(*) FROM public.clinicas_favoritas;
    PERFORM pg_temp.ok('V10 visitante não lê favoritas', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('V10 visitante não lê favoritas', true);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- Conta excluída: as favoritas saem junto
UPDATE public.perfis SET ativo = false WHERE id = pg_temp.id('cli1');
SELECT pg_temp.ok('V12 conta excluída perde as favoritas',
    NOT EXISTS (SELECT 1 FROM public.clinicas_favoritas WHERE cliente_id = pg_temp.id('cli1')));
UPDATE public.perfis SET ativo = true WHERE id = pg_temp.id('cli1');
INSERT INTO public.clinicas_favoritas (cliente_id, clinica_id) VALUES (pg_temp.id('cli1'), pg_temp.id('c1'));

SELECT pg_temp.como(pg_temp.id('cli1'));
DELETE FROM public.clinicas_favoritas WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.ok('V11 cliente desmarca a favorita',
    NOT EXISTS (SELECT 1 FROM public.clinicas_favoritas));
RESET ROLE;
SELECT pg_temp.sem_jwt();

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
