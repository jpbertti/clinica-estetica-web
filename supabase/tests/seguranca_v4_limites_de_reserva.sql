-- ============================================================================
-- Auditoria 12/12, V4: reserva em massa e lista de espera sem limite
-- ----------------------------------------------------------------------------
-- Quando a própria cliente reserva: no máximo 5 agendamentos em aberto
-- (pendentes ou confirmados, futuros, fora sessão de pacote) por clínica (13.2)
-- e 5 reservas criadas por hora. Lista de espera: uma entrada aberta por
-- clínica. A equipe da clínica não tem limite.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_v4_limites_de_reserva.sql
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
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.sem_jwt() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Tenta reservar como a pessoa logada; devolve a mensagem do erro ou NULL.
CREATE FUNCTION pg_temp.reserva(p_clinica TEXT, p_prof TEXT, p_serv TEXT, p_quando TIMESTAMPTZ,
                                p_criado_em TIMESTAMPTZ DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    IF p_criado_em IS NULL THEN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id(p_clinica), pg_temp.id('cli'), pg_temp.id(p_prof), pg_temp.id(p_serv), p_quando, 'pendente');
    ELSE
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, criado_em)
        VALUES (pg_temp.id(p_clinica), pg_temp.id('cli'), pg_temp.id(p_prof), pg_temp.id(p_serv), p_quando, 'pendente', p_criado_em);
    END IF;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;
CREATE FUNCTION pg_temp.reserva_de(p_cli TEXT, p_clinica TEXT, p_prof TEXT, p_serv TEXT, p_quando TIMESTAMPTZ)
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
    VALUES (pg_temp.id(p_clinica), pg_temp.id(p_cli), pg_temp.id(p_prof), pg_temp.id(p_serv), p_quando, 'pendente');
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;
CREATE FUNCTION pg_temp.espera(p_clinica TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.lista_espera (clinica_id, cliente_id) VALUES (pg_temp.id(p_clinica), pg_temp.id('cli'));
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;

DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; p1 UUID; p2 UUID; s1 UUID; s2 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000000f4';
    cli2 UUID := '00000000-0000-4000-a000-0000000000f5';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR p1 IS NULL OR p2 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'reserva.v4@auditoria.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente V4', 'reserva.v4@auditoria.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'reserva2.v4@auditoria.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli2, 'Cliente V4 Dois', 'reserva2.v4@auditoria.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli2, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('p1', p1), ('p2', p2),
                            ('s1', s1), ('s2', s2), ('cli', cli), ('cli2', cli2);
END $$;

-- ── Em aberto por clínica ──────────────────────────────────────────────────
-- As reservas saem da conta "por hora" para testar só o limite em aberto.
CREATE FUNCTION pg_temp.envelhecer() RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.agendamentos SET criado_em = criado_em - interval '2 hours'
     WHERE cliente_id = pg_temp.id('cli') AND criado_em > now() - interval '1 hour';
$$;
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R1 a cliente reserva 5 horários na Bella',
    pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-03 09:00-03') IS NULL
    AND pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-04 09:00-03') IS NULL
    AND pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-05 09:00-03') IS NULL
    AND pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-06 09:00-03') IS NULL
    AND pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-07 09:00-03') IS NULL);
SELECT pg_temp.ok('R2 a 6ª em aberto na mesma clínica é recusada com mensagem',
    r = public.msg('reserva.limite_pendentes'), r)
  FROM (SELECT pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-08 09:00-03') AS r) x;
SELECT pg_temp.ok('R3 a tela pergunta antes e recebe a mesma mensagem',
    public.limite_reserva_cliente(pg_temp.id('c1')) = public.msg('reserva.limite_pendentes'),
    public.limite_reserva_cliente(pg_temp.id('c1')));
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.envelhecer();
-- A clínica confirma uma: confirmada continua em aberto.
UPDATE public.agendamentos SET status = 'confirmado'
 WHERE cliente_id = pg_temp.id('cli') AND data_hora = timestamptz '2033-01-04 09:00-03';
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R4 confirmada também conta: segue no limite',
    public.limite_reserva_cliente(pg_temp.id('c1')) = public.msg('reserva.limite_pendentes'),
    public.limite_reserva_cliente(pg_temp.id('c1')));
SELECT pg_temp.ok('R4b sem limite na outra clínica, a pergunta volta vazia',
    public.limite_reserva_cliente(pg_temp.id('c2')) IS NULL);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- A clínica cancela uma: abre vaga para outra.
UPDATE public.agendamentos SET status = 'cancelado'
 WHERE cliente_id = pg_temp.id('cli') AND data_hora = timestamptz '2033-01-05 09:00-03';
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R5 cancelada não conta: reserva de novo na Bella',
    r IS NULL, r)
  FROM (SELECT pg_temp.reserva('c1', 'p1', 's1', timestamptz '2033-01-09 09:00-03') AS r) x;

-- ── Criadas por hora (todas as clínicas) ───────────────────────────────────
-- Já criou 1 nesta hora; mais 3 na Renova somam 4. A 5ª passa; a 6ª não.
SELECT pg_temp.ok('R6 a 5ª reserva da hora passa (outra clínica)',
    pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-13 10:00-03') IS NULL
    AND pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-14 10:00-03') IS NULL
    AND pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-17 10:00-03') IS NULL
    AND r IS NULL, r)
  FROM (SELECT pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-10 10:00-03') AS r) x;
SELECT pg_temp.ok('R7 a 6ª reserva na mesma hora é recusada com mensagem',
    r = public.msg('reserva.limite_hora'), r)
  FROM (SELECT pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-11 10:00-03') AS r) x;
SELECT pg_temp.ok('R8 mandar criado_em no passado não escapa do limite',
    r = public.msg('reserva.limite_hora'), r)
  FROM (SELECT pg_temp.reserva('c2', 'p2', 's2', timestamptz '2033-01-12 10:00-03',
                               now() - interval '3 hours') AS r) x;
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('R9 ficaram 10 reservas da cliente (as recusadas não entraram)',
    count(*) = 10, count(*)::text)
  FROM public.agendamentos WHERE cliente_id = pg_temp.id('cli') AND data_hora >= '2033-01-01';

-- ── A equipe não tem limite ────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE i INT; v_erro TEXT; v_falhas INT := 0;
BEGIN
    FOR i IN 1..6 LOOP
        BEGIN
            INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
            VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
                    timestamptz '2033-02-01 09:00-03' + make_interval(days => i), 'pendente');
        EXCEPTION WHEN OTHERS THEN
            v_falhas := v_falhas + 1; v_erro := SQLERRM;
        END;
    END LOOP;
    PERFORM pg_temp.ok('R10 a equipe agenda 6 pendentes para a cliente sem limite', v_falhas = 0, v_erro);
END $$;
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- O que a equipe marca para a cliente não gasta o limite dela.
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
SELECT pg_temp.id('c1'), pg_temp.id('cli2'), pg_temp.id('p1'), pg_temp.id('s1'),
       timestamptz '2033-03-01 14:00-03' + make_interval(days => i), 'pendente'
  FROM generate_series(1, 6) i;
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('R11 com 6 pendentes marcados pela equipe, a cliente ainda reserva sozinha',
    public.limite_reserva_cliente(pg_temp.id('c1')) IS NULL
    AND pg_temp.reserva_de('cli2', 'c1', 'p1', 's1', timestamptz '2033-03-20 14:00-03') IS NULL);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── Lista de espera ────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('W1 a cliente entra na lista de espera da Bella', r IS NULL, r)
  FROM (SELECT pg_temp.espera('c1') AS r) x;
SELECT pg_temp.ok('W2 a 2ª entrada aberta na mesma clínica é recusada com mensagem',
    r = public.msg('lista_espera.ja_na_lista'), r)
  FROM (SELECT pg_temp.espera('c1') AS r) x;
SELECT pg_temp.ok('W3 na outra clínica pode', r IS NULL, r)
  FROM (SELECT pg_temp.espera('c2') AS r) x;
RESET ROLE;
SELECT pg_temp.sem_jwt();

UPDATE public.lista_espera SET status = 'encaixado'
 WHERE cliente_id = pg_temp.id('cli') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('W4 depois de encaixada, pode entrar de novo', r IS NULL, r)
  FROM (SELECT pg_temp.espera('c1') AS r) x;
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('W5 a equipe pode pôr a cliente de novo (outro serviço)', r IS NULL, r)
  FROM (SELECT pg_temp.espera('c1') AS r) x;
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
