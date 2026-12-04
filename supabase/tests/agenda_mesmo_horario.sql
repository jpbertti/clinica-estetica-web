-- ============================================================================
-- Fase 3, item 3.2: dois agendamentos no mesmo horário do profissional
-- ----------------------------------------------------------------------------
-- verificar_disponibilidade_agendamento (trigger) recusa o atendimento que se
-- sobrepõe a outro do mesmo profissional, mesmo em outra clínica.
--
-- A parte R prova a corrida: duas reservas ao mesmo tempo. Sem trava, a
-- segunda não enxerga a primeira (ainda não gravada) e as duas passam. Uma
-- segunda conexão (dblink) segura a primeira reserva aberta enquanto esta
-- sessão tenta a mesma vaga.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/agenda_mesmo_horario.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
CREATE TEMP TABLE _dur (minutos INT);

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Executa e devolve "SQLSTATE: mensagem" do erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE || ': ' || SQLERRM;
END;
$$;
-- INSERT de um atendimento (como postgres, o servidor).
CREATE FUNCTION pg_temp.marcar(p_clinica TEXT, p_prof TEXT, p_srv TEXT, p_quando TIMESTAMPTZ,
                               p_status TEXT DEFAULT 'confirmado')
RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
         VALUES (%L, %L, %L, %L, %L, 100, %L)',
        pg_temp.id(p_clinica), pg_temp.id('cli'), pg_temp.id(p_prof), pg_temp.id(p_srv), p_quando, p_status));
$$;

-- ---------------------------------------------------------------------------
-- Dados (só leitura do seed: a conexão da parte R não vê o que esta
-- transação grava, então tudo o que ela usa já precisa estar no banco)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; s1 UUID; s2 UUID; cli UUID; dur INT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id, COALESCE(duracao_minutos, 60) INTO s1, dur
      FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    -- O seed não tem clientes: a admin da clínica faz o papel. O vínculo dela
    -- com a clínica é gravado pela outra conexão na parte R.
    SELECT pc.profissional_id INTO cli FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR s1 IS NULL OR s2 IS NULL OR cli IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    IF dur < 2 THEN
        RAISE EXCEPTION 'O serviço % dura menos de 2 minutos.', s1;
    END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('s1', s1), ('s2', s2), ('cli', cli);
    INSERT INTO _dur VALUES (dur);
END $$;

-- ---------------------------------------------------------------------------
-- R. Duas reservas ao mesmo tempo (antes de qualquer outra gravação)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_host TEXT := COALESCE(host(inet_server_addr()), '127.0.0.1');
    v_porta TEXT := COALESCE(inet_server_port()::text, '5432');
    v_conn TEXT;
    v_erro TEXT;
    v_criou BOOLEAN := false;
    v_quando TIMESTAMPTZ := timestamptz '2036-03-10 09:00:00-03';
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;
        -- Endereço desta mesma conexão: no Supabase o 127.0.0.1 é "trust" e
        -- o dblink recusa conexão sem senha para quem não é superusuário.
        v_conn := format('host=%s port=%s dbname=%s user=postgres password=postgres',
                         v_host, v_porta, current_database());
        PERFORM extensions.dblink_connect('corrida', v_conn);
    EXCEPTION WHEN OTHERS THEN
        v_erro := SQLERRM;
    END;

    IF v_erro IS NOT NULL THEN
        -- Sem segunda conexão não dá para provar a corrida: falha com o motivo.
        PERFORM pg_temp.ok('R0 segunda conexão (dblink) para testar a corrida', false, v_erro);
        RETURN;
    END IF;

    -- O vínculo da cliente com a clínica precisa estar gravado (visível às
    -- duas conexões). Sem isso, a segunda esperaria pelo vínculo, não pela
    -- agenda, e o teste passaria mesmo sem a trava.
    v_criou := extensions.dblink_exec('corrida', format(
        'INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (%L, %L, %L) ON CONFLICT DO NOTHING',
        pg_temp.id('c1'), pg_temp.id('cli'), 'servidor')) = 'INSERT 0 1';

    -- A primeira reserva fica aberta na outra conexão.
    PERFORM extensions.dblink_exec('corrida', 'BEGIN');
    PERFORM extensions.dblink_exec('corrida', format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
         VALUES (%L, %L, %L, %L, %L, 100, %L)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), v_quando, 'confirmado'));

    -- A segunda espera a primeira; sem trava, passaria na hora.
    PERFORM set_config('lock_timeout', '2s', true);
    v_erro := pg_temp.marcar('c1', 'p1', 's1', v_quando);
    PERFORM set_config('lock_timeout', '0', true);
    PERFORM pg_temp.ok('R1 a segunda reserva da mesma vaga espera a primeira (não passa junto)',
                       v_erro LIKE '55P03%', COALESCE(v_erro, 'passou: duas reservas no mesmo horário'));

    -- A primeira desiste: a vaga fica livre de novo.
    PERFORM extensions.dblink_exec('corrida', 'ROLLBACK');
    v_erro := pg_temp.marcar('c1', 'p1', 's1', v_quando);
    PERFORM pg_temp.ok('R2 sem a outra reserva aberta, a vaga é marcada normalmente', v_erro IS NULL, v_erro);

    -- Desfaz o vínculo gravado só para o teste.
    IF v_criou THEN
        PERFORM extensions.dblink_exec('corrida', format(
            'DELETE FROM public.clinica_clientes WHERE clinica_id = %L AND cliente_id = %L',
            pg_temp.id('c1'), pg_temp.id('cli')));
    END IF;
    PERFORM extensions.dblink_disconnect('corrida');
END $$;

-- ---------------------------------------------------------------------------
-- D. Um depois do outro
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('D1 primeiro atendimento do horário entra', r IS NULL, r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1', timestamptz '2036-03-03 09:00:00-03') AS r) x;
SELECT pg_temp.ok('D2 o mesmo horário de novo é recusado', r LIKE 'P0001: Horário indisponível%', r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1', timestamptz '2036-03-03 09:00:00-03') AS r) x;
SELECT pg_temp.ok('D3 começar no meio do outro é recusado', r LIKE 'P0001: Horário indisponível%', r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1',
            timestamptz '2036-03-03 09:00:00-03' + make_interval(mins => (SELECT minutos - 1 FROM _dur))) AS r) x;
SELECT pg_temp.ok('D4 terminar dentro do outro é recusado', r LIKE 'P0001: Horário indisponível%', r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1',
            timestamptz '2036-03-03 09:00:00-03' - make_interval(mins => (SELECT minutos - 1 FROM _dur))) AS r) x;
SELECT pg_temp.ok('D5 começar quando o outro termina é aceito', r IS NULL, r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1',
            timestamptz '2036-03-03 09:00:00-03' + make_interval(mins => (SELECT minutos FROM _dur))) AS r) x;
SELECT pg_temp.ok('D6 o mesmo profissional em outra clínica no mesmo horário é recusado',
                  r LIKE 'P0001: Horário indisponível%', r)
  FROM (SELECT pg_temp.marcar('c2', 'p1', 's2', timestamptz '2036-03-03 09:00:00-03') AS r) x;
SELECT pg_temp.marcar('c1', 'p1', 's1', timestamptz '2036-03-04 09:00:00-03', 'cancelado');
SELECT pg_temp.ok('D7 atendimento cancelado não conta como ocupado', r IS NULL, r)
  FROM (SELECT pg_temp.marcar('c1', 'p1', 's1', timestamptz '2036-03-04 09:00:00-03') AS r) x;

-- Remarcar para cima de outro também é recusado.
SELECT pg_temp.marcar('c1', 'p1', 's1', timestamptz '2036-03-05 09:00:00-03');
SELECT pg_temp.ok('D8 remarcar para o horário de outro atendimento é recusado',
                  r LIKE 'P0001: Horário indisponível%', r)
  FROM (SELECT pg_temp.chamar(format(
            'UPDATE public.agendamentos SET data_hora = %L WHERE profissional_id = %L AND data_hora = %L',
            timestamptz '2036-03-03 09:00:00-03', pg_temp.id('p1'), timestamptz '2036-03-05 09:00:00-03')) AS r) x;
SELECT pg_temp.ok('D9 só um atendimento ativo às 9h de 03/03',
                  count(*) = 1, count(*)::text)
  FROM public.agendamentos
 WHERE profissional_id = pg_temp.id('p1') AND data_hora = timestamptz '2036-03-03 09:00:00-03'
   AND status NOT IN ('cancelado', 'ausente');

-- ---------------------------------------------------------------------------
-- Resultado (o erro desfaz tudo)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n)
      INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
