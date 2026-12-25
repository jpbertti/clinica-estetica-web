-- ============================================================================
-- Auditoria de dezembro, P-14: lembrete de WhatsApp com nova tentativa
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/lembrete_com_nova_tentativa.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000014d1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT x.profissional_id INTO p1 FROM public.profissional_clinicas x
     WHERE x.clinica_id = c1 AND x.papel = 'profissional' AND x.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.p14@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente P14"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente P14', 'cliente.p14@seguranca.test', '11955550141', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('s1', s1), ('cli', cli);
    UPDATE public.perfis SET nome_completo = 'Cliente P14', telefone = '11955550141' WHERE id = cli;
    -- Só esta clínica manda lembrete neste teste.
    UPDATE public.lembretes_config SET ativo = false;
    INSERT INTO public.lembretes_config (clinica_id, ativo, antecedencia_horas) VALUES (c1, true, 24)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, antecedencia_horas = 24;
    DELETE FROM public.agendamentos WHERE clinica_id = c1 AND data_hora BETWEEN now() + interval '20 hours' AND now() + interval '27 hours';
END $$;
CREATE FUNCTION pg_temp.log(p TEXT) RETURNS public.lembretes_log LANGUAGE sql STABLE AS $$
    SELECT * FROM public.lembretes_log WHERE agendamento_id = pg_temp.id(p);
$$;
CREATE FUNCTION pg_temp.novo(p TEXT, p_em INTERVAL, p_criado INTERVAL) RETURNS VOID LANGUAGE sql AS $$
    WITH x AS (INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, criado_em)
               VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), now() + p_em, 100, 'confirmado', now() - p_criado) RETURNING id)
    INSERT INTO _ctx SELECT p, id FROM x;
$$;
ALTER TABLE public.agendamentos DISABLE TRIGGER USER; -- horários fora do expediente de propósito
SELECT pg_temp.novo('janela', interval '24 hours 30 minutes', interval '5 days');
SELECT pg_temp.novo('atrasado', interval '23 hours 15 minutes', interval '5 days');
SELECT pg_temp.novo('de_ultima_hora', interval '22 hours 5 minutes', interval '5 minutes');
SELECT pg_temp.novo('longe', interval '30 hours', interval '5 days');
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;

CREATE TEMP TABLE _r1 AS SELECT * FROM public.lembretes_reservar('meta');
SELECT pg_temp.ok('A1 reserva o da janela e o que um cron parado deixou para trás',
    (SELECT array_agg(agendamento_id ORDER BY data_hora) FROM _r1) = ARRAY[pg_temp.id('atrasado'), pg_temp.id('janela')]);
SELECT pg_temp.ok('A2 com o que a mensagem precisa', (SELECT bool_and(cliente = 'Cliente P14' AND telefone IS NOT NULL AND servico IS NOT NULL
    AND clinica IS NOT NULL AND template LIKE '%{{cliente}}%' AND tentativa = 1) FROM _r1));
SELECT pg_temp.ok('A3 outra execução ao mesmo tempo não pega os mesmos', NOT EXISTS (SELECT 1 FROM public.lembretes_reservar('meta')));

SELECT public.lembretes_resultado((pg_temp.log('atrasado')).id, 'enviado', '5511955550141', 'oi');
SELECT public.lembretes_resultado((pg_temp.log('janela')).id, 'falha', '5511955550141', 'oi', 'HTTP 500');
SELECT pg_temp.ok('B1 a falha marca nova tentativa em 15 minutos', (pg_temp.log('janela')).proxima_tentativa = now() + interval '15 minutes');
SELECT pg_temp.ok('B2 antes da hora ninguém pega', NOT EXISTS (SELECT 1 FROM public.lembretes_reservar('meta')));
UPDATE public.lembretes_log SET proxima_tentativa = now() WHERE id = (pg_temp.log('janela')).id;
SELECT pg_temp.ok('B3 na hora, só o que falhou volta', (SELECT array_agg(agendamento_id) = ARRAY[pg_temp.id('janela')] AND max(tentativa) = 2
    FROM public.lembretes_reservar('meta')));
SELECT public.lembretes_resultado((pg_temp.log('janela')).id, 'falha', '5511955550141', 'oi', 'HTTP 500');
SELECT pg_temp.ok('B4 a segunda espera é de 1 hora', (pg_temp.log('janela')).proxima_tentativa = now() + interval '1 hour');
UPDATE public.lembretes_log SET proxima_tentativa = now() WHERE id = (pg_temp.log('janela')).id;
SELECT count(*) FROM public.lembretes_reservar('meta');
SELECT public.lembretes_resultado((pg_temp.log('janela')).id, 'falha', '5511955550141', 'oi', 'HTTP 500');
SELECT pg_temp.ok('B5 depois da terceira, para', (pg_temp.log('janela')).tentativas = 3 AND (pg_temp.log('janela')).proxima_tentativa IS NULL);

-- Número que não existe não se repete; reserva abandonada volta.
UPDATE public.lembretes_log SET status = 'enviando', tentativas = 1 WHERE id = (pg_temp.log('janela')).id;
SELECT public.lembretes_resultado((pg_temp.log('janela')).id, 'falha', '55', 'oi', 'HTTP 400', false);
SELECT pg_temp.ok('C1 erro definitivo não repete', (pg_temp.log('janela')).proxima_tentativa IS NULL);
UPDATE public.lembretes_log SET status = 'enviando', tentativas = 1, proxima_tentativa = now() - interval '1 minute' WHERE id = (pg_temp.log('janela')).id;
SELECT pg_temp.ok('C2 envio interrompido volta para a fila', (SELECT count(*) = 1 FROM public.lembretes_reservar('meta')));
UPDATE public.lembretes_log SET status = 'falha', tentativas = 1, proxima_tentativa = now() WHERE id = (pg_temp.log('janela')).id;
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('janela');
SELECT pg_temp.ok('C3 agendamento cancelado não recebe', NOT EXISTS (SELECT 1 FROM public.lembretes_reservar('meta')));
SELECT pg_temp.ok('C4 só o servidor chama', NOT has_function_privilege('authenticated', 'public.lembretes_reservar(text, int, int)', 'execute'));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
