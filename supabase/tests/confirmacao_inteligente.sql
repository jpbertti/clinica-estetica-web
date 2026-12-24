-- ============================================================================
-- Item 13.6, PR A: confirmação inteligente
-- ----------------------------------------------------------------------------
-- Presença gravada só pelo servidor (o app não escreve), confirmar pela
-- cliente (app e link do lembrete) e pela clínica, remarcar zera, aviso de sem
-- confirmação (prazo, 2 h antes, uma vez só, admins e a profissional), lista
-- "Sem confirmação", liberar horário (sem falta, avisa a cliente) e a lista de
-- espera que combina com o horário.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/confirmacao_inteligente.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, j JSONB);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.anonimo() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'confirmacao.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ret(p TEXT) RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT j FROM _ret WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ret(TEXT) TO authenticated, anon;
-- Daqui a p_dias dias, às p_hora (Brasília).
CREATE FUNCTION pg_temp.quando(p_dias INT, p_hora INT) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE AS $$
    SELECT ((current_date + p_dias)::timestamp + make_interval(hours => p_hora)) AT TIME ZONE 'America/Sao_Paulo';
$$;
GRANT EXECUTE ON FUNCTION pg_temp.quando(INT, INT) TO authenticated, anon;
-- Agendamento (como dono) da cliente, com a profissional p1 (ou outra); guarda o id.
-- Cada um num dia diferente, para não sobrepor na agenda da profissional.
CREATE FUNCTION pg_temp.agendar(p_chave TEXT, p_cliente TEXT, p_quando TIMESTAMPTZ, p_prof TEXT DEFAULT 'p1')
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, valor_total)
    VALUES (pg_temp.id('c1'), pg_temp.id(p_cliente), pg_temp.id(p_prof), pg_temp.id('s1'), p_quando, 'pendente', 150)
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_chave, v);
END $$;
-- Lembrete enviado há p_horas horas.
CREATE FUNCTION pg_temp.lembrete(p_chave TEXT, p_horas NUMERIC) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO public.lembretes_log (clinica_id, agendamento_id, status, provider, criado_em)
    VALUES (pg_temp.id('c1'), pg_temp.id(p_chave), 'simulado', 'simulado', now() - make_interval(secs => p_horas * 3600));
$$;
CREATE FUNCTION pg_temp.ag(p_chave TEXT) RETURNS public.agendamentos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.agendamentos WHERE id = pg_temp.id(p_chave);
$$;
CREATE FUNCTION pg_temp.avisos(p_chave TEXT, p_user TEXT) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT count(*)::INT FROM public.notificacoes
     WHERE tipo = 'sem_confirmacao' AND user_id = pg_temp.id(p_user)
       AND metadata ->> 'agendamentoId' = pg_temp.id(p_chave)::TEXT;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; s1 UUID; s2 UUID;
    p2   UUID := '00000000-0000-4000-a000-000000013600';
    cli  UUID := '00000000-0000-4000-a000-000000013601';
    cli2 UUID := '00000000-0000-4000-a000-000000013602';
    cli3 UUID := '00000000-0000-4000-a000-000000013603';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE clinica_id = c1 AND profissional_id = p1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '',
           now(), now(), now(), '{}', '{}'
      FROM (VALUES (p2, 'confirma.prof@exemplo.com'), (cli, 'confirma.um@exemplo.com'),
                   (cli2, 'confirma.dois@exemplo.com'), (cli3, 'confirma.tres@exemplo.com')) u(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo, telefone)
    VALUES (p2, 'Paula Outra Teste', 'confirma.prof@exemplo.com', 'profissional', NULL),
           (cli, 'Ana Confirma Teste', 'confirma.um@exemplo.com', 'cliente', '11988887777'),
           (cli2, 'Bia Espera Teste', 'confirma.dois@exemplo.com', 'cliente', '11977776666'),
           (cli3, 'Cris Espera Teste', 'confirma.tres@exemplo.com', 'cliente', NULL)
    ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo, telefone = EXCLUDED.telefone;
    INSERT INTO public.profissional_clinicas (clinica_id, profissional_id, papel, ativo)
    VALUES (c1, p2, 'profissional', true) ON CONFLICT DO NOTHING;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, cli2, 'proprio'), (c1, cli3, 'proprio') ON CONFLICT DO NOTHING;

    -- A lista de espera do teste começa vazia.
    DELETE FROM public.lista_espera WHERE clinica_id = c1;

    -- Lembretes ligados; confirmação inteligente desligada até o teste A0.
    INSERT INTO public.lembretes_config (clinica_id, ativo, antecedencia_horas, confirmacao_ativa, confirmacao_prazo_horas)
    VALUES (c1, true, 24, false, 6)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, antecedencia_horas = 24,
                                           confirmacao_ativa = false, confirmacao_prazo_horas = 6;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('p2', p2), ('a1', a1), ('s1', s1), ('s2', s2),
                            ('cli', cli), ('cli2', cli2), ('cli3', cli3);
END $$;

-- ---------------------------------------------------------------------------
-- G. Só o servidor grava a presença
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status,
                                 presenca_confirmada_em, presenca_confirmada_por, presenca_aviso_em)
VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), pg_temp.quando(20, 10), 'pendente',
        now(), 'clinica', now());
RESET ROLE;
SELECT pg_temp.dono();
INSERT INTO _ctx SELECT 'g1', id FROM public.agendamentos
 WHERE cliente_id = pg_temp.id('cli') AND data_hora = pg_temp.quando(20, 10);
SELECT pg_temp.ok('G1 o app não cria agendamento já confirmado nem avisado',
    (pg_temp.ag('g1')).presenca_confirmada_em IS NULL AND (pg_temp.ag('g1')).presenca_aviso_em IS NULL
    AND (pg_temp.ag('g1')).presenca_confirmada_por IS NULL);
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.agendamentos SET presenca_confirmada_em = now(), presenca_confirmada_por = 'cliente',
                               liberado_em = now()
 WHERE id = pg_temp.id('g1');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G2 a equipe não grava a presença por UPDATE direto',
    (pg_temp.ag('g1')).presenca_confirmada_em IS NULL AND (pg_temp.ag('g1')).liberado_em IS NULL);

-- ---------------------------------------------------------------------------
-- C. Confirmar
-- ---------------------------------------------------------------------------
SELECT pg_temp.agendar('c_cli', 'cli', pg_temp.quando(21, 10));
SELECT pg_temp.agendar('c_cli_b', 'cli', pg_temp.quando(22, 10));
SELECT pg_temp.agendar('c_tok', 'cli', pg_temp.quando(23, 10));
SELECT pg_temp.agendar('c_canc', 'cli', pg_temp.quando(25, 10));
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('c_canc');

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C1 outra cliente não confirma o agendamento',
    pg_temp.erro(format($q$SELECT public.confirmar_presenca(%L)$q$, pg_temp.id('c_cli')))
      = pg_temp.texto('confirmacao.nao_encontrado'));
SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret SELECT 'c_cli', public.confirmar_presenca(pg_temp.id('c_cli'));
SELECT pg_temp.ok('C2 a cliente confirma pelo app: status confirmado, por cliente',
    (pg_temp.ret('c_cli') ->> 'confirmada_por') = 'cliente' AND (pg_temp.ret('c_cli') ->> 'status') = 'confirmado',
    pg_temp.ret('c_cli')::TEXT);
SELECT pg_temp.ok('C3 agendamento cancelado não se confirma',
    pg_temp.erro(format($q$SELECT public.confirmar_presenca(%L)$q$, pg_temp.id('c_canc')))
      = pg_temp.texto('confirmacao.encerrado'));
SELECT pg_temp.ok('C4 a cliente não usa a confirmação da clínica',
    pg_temp.erro(format($q$SELECT public.confirmar_presenca_clinica(%L)$q$, pg_temp.id('c_cli_b')))
      = pg_temp.texto('confirmacao.nao_encontrado'));

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('C5 outra profissional não confirma pela clínica',
    pg_temp.erro(format($q$SELECT public.confirmar_presenca_clinica(%L)$q$, pg_temp.id('c_cli_b')))
      = pg_temp.texto('confirmacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ret SELECT 'c_cli_b', public.confirmar_presenca_clinica(pg_temp.id('c_cli_b'));
SELECT pg_temp.ok('C6 a profissional do atendimento marca "Confirmou por telefone"',
    (pg_temp.ret('c_cli_b') ->> 'confirmada_por') = 'clinica', pg_temp.ret('c_cli_b')::TEXT);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C7 confirmada pela clínica, fica gravado quando',
    (pg_temp.ag('c_cli_b')).presenca_confirmada_em IS NOT NULL AND (pg_temp.ag('c_cli_b')).status = 'confirmado');

INSERT INTO _ctx SELECT 'tok', acao_token FROM public.agendamentos WHERE id = pg_temp.id('c_tok');
SELECT pg_temp.anonimo();
INSERT INTO _ret SELECT 'c_tok', public.agendamento_acao_token(pg_temp.id('tok'), 'confirmar');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('T1 "Confirmar" pelo link do lembrete grava a presença da cliente',
    (pg_temp.ret('c_tok') ->> 'ok')::BOOLEAN AND (pg_temp.ag('c_tok')).presenca_confirmada_por = 'cliente'
    AND (pg_temp.ag('c_tok')).presenca_confirmada_em IS NOT NULL, pg_temp.ret('c_tok')::TEXT);

UPDATE public.agendamentos SET data_hora = pg_temp.quando(24, 10) WHERE id = pg_temp.id('c_tok');
SELECT pg_temp.ok('R1 remarcar zera a confirmação e marca quando remarcou',
    (pg_temp.ag('c_tok')).presenca_confirmada_em IS NULL AND (pg_temp.ag('c_tok')).presenca_confirmada_por IS NULL
    AND (pg_temp.ag('c_tok')).remarcado_em IS NOT NULL);

-- ---------------------------------------------------------------------------
-- A. Aviso de sem confirmação
-- ---------------------------------------------------------------------------
SELECT pg_temp.agendar('a_prazo', 'cli', pg_temp.quando(26, 10));    -- lembrete há 7 h: avisa
SELECT pg_temp.agendar('a_cedo', 'cli', pg_temp.quando(27, 10));      -- lembrete há 2 h: ainda não
SELECT pg_temp.agendar('a_logo', 'cli', now() + interval '90 minutes'); -- faltam 2 h: avisa
SELECT pg_temp.agendar('a_recente', 'cli', now() + interval '100 minutes', 'p2'); -- lembrete há 10 min: ainda não
SELECT pg_temp.agendar('a_conf', 'cli', pg_temp.quando(28, 10));      -- confirmada: não
SELECT pg_temp.agendar('a_remarc', 'cli', pg_temp.quando(29, 10));    -- remarcada depois do lembrete: não
SELECT pg_temp.agendar('a_sem_lembrete', 'cli', pg_temp.quando(31, 10)); -- sem lembrete: não
SELECT pg_temp.lembrete('a_prazo', 7);
SELECT pg_temp.lembrete('a_cedo', 2);
SELECT pg_temp.lembrete('a_logo', 1);
SELECT pg_temp.lembrete('a_recente', 0.17);
SELECT pg_temp.lembrete('a_conf', 7);
SELECT pg_temp.lembrete('a_remarc', 7);
UPDATE public.agendamentos SET data_hora = pg_temp.quando(30, 10) WHERE id = pg_temp.id('a_remarc');
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT public.confirmar_presenca(pg_temp.id('a_conf'));
RESET ROLE;
SELECT pg_temp.dono();

INSERT INTO _ret SELECT 'a0', to_jsonb(public.fn_avisar_sem_confirmacao());
SELECT pg_temp.ok('A0 com a confirmação inteligente desligada, nada é avisado',
    (pg_temp.ret('a0'))::INT = 0 AND (pg_temp.ag('a_prazo')).presenca_aviso_em IS NULL, pg_temp.ret('a0')::TEXT);

UPDATE public.lembretes_config SET confirmacao_ativa = true WHERE clinica_id = pg_temp.id('c1');
INSERT INTO _ret SELECT 'a1', to_jsonb(public.fn_avisar_sem_confirmacao());
SELECT pg_temp.ok('A1 avisa quem passou do prazo (7 h > 6 h) e quem está a menos de 2 h',
    (pg_temp.ag('a_prazo')).presenca_aviso_em IS NOT NULL AND (pg_temp.ag('a_logo')).presenca_aviso_em IS NOT NULL,
    pg_temp.ret('a1')::TEXT);
SELECT pg_temp.ok('A2 não avisa dentro do prazo, lembrete de 10 min, confirmada, remarcada nem sem lembrete',
    (pg_temp.ag('a_cedo')).presenca_aviso_em IS NULL AND (pg_temp.ag('a_recente')).presenca_aviso_em IS NULL
    AND (pg_temp.ag('a_conf')).presenca_aviso_em IS NULL AND (pg_temp.ag('a_remarc')).presenca_aviso_em IS NULL
    AND (pg_temp.ag('a_sem_lembrete')).presenca_aviso_em IS NULL);
SELECT pg_temp.ok('A3 o admin e a profissional do atendimento recebem; outra profissional não',
    pg_temp.avisos('a_prazo', 'a1') = 1 AND pg_temp.avisos('a_prazo', 'p1') = 1 AND pg_temp.avisos('a_prazo', 'p2') = 0);
SELECT pg_temp.ok('A4 o aviso leva o telefone da cliente e o caminho do Início',
    (SELECT metadata ->> 'telefone' = '11988887777' AND metadata ->> 'url' = '/admin'
            AND metadata -> 'i18n' ->> 'titleKey' = 'notificacoes.semConfirmacao.title'
       FROM public.notificacoes WHERE tipo = 'sem_confirmacao' AND user_id = pg_temp.id('a1')
        AND metadata ->> 'agendamentoId' = pg_temp.id('a_prazo')::TEXT)
    AND (SELECT metadata ->> 'url' = '/profissional/inicio'
           FROM public.notificacoes WHERE tipo = 'sem_confirmacao' AND user_id = pg_temp.id('p1')
            AND metadata ->> 'agendamentoId' = pg_temp.id('a_prazo')::TEXT));
SELECT public.fn_avisar_sem_confirmacao();
SELECT pg_temp.ok('A5 rodar de novo não repete o aviso',
    pg_temp.avisos('a_prazo', 'a1') = 1 AND pg_temp.avisos('a_logo', 'p1') = 1);

-- ---------------------------------------------------------------------------
-- S. Lista "Sem confirmação"
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('S1 o admin vê os avisados sem confirmação',
    (SELECT array_agg(agendamento_id ORDER BY data_hora) FROM public.sem_confirmacao(pg_temp.id('c1')))
      @> ARRAY[pg_temp.id('a_prazo'), pg_temp.id('a_logo')]
    AND NOT EXISTS (SELECT 1 FROM public.sem_confirmacao(pg_temp.id('c1'))
                     WHERE agendamento_id IN (pg_temp.id('a_cedo'), pg_temp.id('a_conf'))));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('S2 a profissional vê os dela, com telefone e serviço',
    (SELECT cliente_telefone = '11988887777' AND servico_nome IS NOT NULL AND lembrete_em IS NOT NULL
       FROM public.sem_confirmacao(pg_temp.id('c1')) WHERE agendamento_id = pg_temp.id('a_prazo')));
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('S3 outra profissional não vê os da colega',
    NOT EXISTS (SELECT 1 FROM public.sem_confirmacao(pg_temp.id('c1'))));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('S4 a cliente não lê a lista',
    pg_temp.erro(format($q$SELECT * FROM public.sem_confirmacao(%L)$q$, pg_temp.id('c1')))
      = pg_temp.texto('confirmacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT public.confirmar_presenca(pg_temp.id('a_logo'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('S5 confirmou depois do aviso: sai da lista',
    NOT EXISTS (SELECT 1 FROM public.sem_confirmacao(pg_temp.id('c1')) WHERE agendamento_id = pg_temp.id('a_logo')));
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- E. Lista de espera que combina com o horário (a_prazo: daqui a 26 dias às 10:00, s1, p1)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_dia INT := EXTRACT(DOW FROM current_date + 26)::INT;
BEGIN
    INSERT INTO public.lista_espera (clinica_id, cliente_id, servico_id, profissional_id, dias_semana,
                                     hora_inicio, hora_fim, status, criado_em)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli3'), NULL, NULL, '{}', NULL, NULL, 'aguardando', now() - interval '3 days'),
           (pg_temp.id('c1'), pg_temp.id('cli2'), pg_temp.id('s1'), pg_temp.id('p1'), ARRAY[v_dia]::SMALLINT[],
            '09:00', '12:00', 'aguardando', now() - interval '1 day'),
           (pg_temp.id('c1'), pg_temp.id('cli2'), pg_temp.id('s1'), NULL, ARRAY[(v_dia + 1) % 7]::SMALLINT[],
            NULL, NULL, 'aguardando', now()),
           (pg_temp.id('c1'), pg_temp.id('cli3'), pg_temp.id('s1'), NULL, '{}', '14:00', '18:00', 'aguardando', now()),
           (pg_temp.id('c1'), pg_temp.id('cli3'), pg_temp.id('s2'), NULL, '{}', NULL, NULL, 'aguardando', now()),
           (pg_temp.id('c1'), pg_temp.id('cli2'), NULL, pg_temp.id('p2'), '{}', NULL, NULL, 'aguardando', now()),
           (pg_temp.id('c1'), pg_temp.id('cli3'), NULL, NULL, '{}', NULL, NULL, 'encaixado', now()),
           (pg_temp.id('c1'), pg_temp.id('cli'), NULL, NULL, '{}', NULL, NULL, 'aguardando', now());
END $$;

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E1 sem a permissão da lista de espera, a profissional não vê',
    pg_temp.erro(format($q$SELECT * FROM public.lista_espera_para_horario(%L)$q$, pg_temp.id('a_prazo')))
      = pg_temp.texto('confirmacao.sem_permissao_espera'));
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ret SELECT 'esp', COALESCE(jsonb_agg(to_jsonb(e)), '[]'::jsonb)
  FROM public.lista_espera_para_horario(pg_temp.id('a_prazo')) e;
SELECT pg_temp.ok('E2 só as duas que combinam: mesmo serviço e profissional primeiro, depois quem aceita qualquer um',
    jsonb_array_length(pg_temp.ret('esp')) = 2
    AND (pg_temp.ret('esp') -> 0 ->> 'cliente_id')::UUID = pg_temp.id('cli2')
    AND (pg_temp.ret('esp') -> 0 ->> 'mesmo_servico')::BOOLEAN
    AND (pg_temp.ret('esp') -> 1 ->> 'cliente_id')::UUID = pg_temp.id('cli3')
    AND NOT (pg_temp.ret('esp') -> 1 ->> 'mesmo_servico')::BOOLEAN, pg_temp.ret('esp')::TEXT);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- L. Liberar horário
-- ---------------------------------------------------------------------------
INSERT INTO public.politica_faltas (clinica_id, taxa_ativa, taxa_tipo, taxa_valor, taxa_na_falta)
VALUES (pg_temp.id('c1'), true, 'fixo', 50, true)
ON CONFLICT (clinica_id) DO UPDATE SET taxa_ativa = true, taxa_tipo = 'fixo', taxa_valor = 50, taxa_na_falta = true;
UPDATE public.agendamentos SET politica_taxa = '{"tipo":"fixo","valor":50,"na_falta":true}'
 WHERE id = pg_temp.id('a_prazo');

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('L1 outra profissional não libera o horário',
    pg_temp.erro(format($q$SELECT public.liberar_horario(%L)$q$, pg_temp.id('a_prazo')))
      = pg_temp.texto('confirmacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('L2 a cliente não libera o horário',
    pg_temp.erro(format($q$SELECT public.liberar_horario(%L)$q$, pg_temp.id('a_prazo')))
      = pg_temp.texto('confirmacao.nao_encontrado'));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('L3 a cliente já confirmou: não libera',
    pg_temp.erro(format($q$SELECT public.liberar_horario(%L)$q$, pg_temp.id('a_conf')))
      = pg_temp.texto('confirmacao.ja_confirmada'));
INSERT INTO _ret SELECT 'lib', public.liberar_horario(pg_temp.id('a_prazo'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('L4 a profissional libera: cancelado, com quem e quando',
    (pg_temp.ret('lib') ->> 'ok')::BOOLEAN AND (pg_temp.ag('a_prazo')).status = 'cancelado'
    AND (pg_temp.ag('a_prazo')).liberado_por = pg_temp.id('p1') AND (pg_temp.ag('a_prazo')).liberado_em IS NOT NULL,
    pg_temp.ret('lib')::TEXT);
SELECT pg_temp.ok('L5 não conta como falta nem gera taxa',
    NOT EXISTS (SELECT 1 FROM public.faltas_ocorrencias WHERE agendamento_id = pg_temp.id('a_prazo')));
SELECT pg_temp.ok('L6 a cliente recebe o aviso de horário liberado, com o link da clínica',
    (SELECT count(*) = 1 AND bool_and(metadata ->> 'url' LIKE '/c/%')
       FROM public.notificacoes
      WHERE user_id = pg_temp.id('cli') AND tipo = 'horario_liberado'
        AND metadata ->> 'agendamentoId' = pg_temp.id('a_prazo')::TEXT));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('L7 liberado não sai de novo nem aparece na lista',
    pg_temp.erro(format($q$SELECT public.liberar_horario(%L)$q$, pg_temp.id('a_prazo')))
      = pg_temp.texto('confirmacao.encerrado')
    AND NOT EXISTS (SELECT 1 FROM public.sem_confirmacao(pg_temp.id('c1')) WHERE agendamento_id = pg_temp.id('a_prazo')));
SELECT pg_temp.ok('L8 a lista de espera ainda abre depois de liberar',
    (SELECT count(*) FROM public.lista_espera_para_horario(pg_temp.id('a_prazo'))) = 2);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('Q1 a configuração recusa prazo fora de 1 a 48 horas',
    pg_temp.erro(format($q$UPDATE public.lembretes_config SET confirmacao_prazo_horas = 49 WHERE clinica_id = %L$q$,
                        pg_temp.id('c1'))) IS NOT NULL);
SELECT pg_temp.ok('Q2 o cron está agendado a cada 15 minutos',
    EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'avisar_sem_confirmacao' AND schedule = '*/15 * * * *'));
SELECT pg_temp.ok('Q3 o app não chama o aviso direto',
    NOT has_function_privilege('authenticated', 'public.fn_avisar_sem_confirmacao()', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.liberar_horario(uuid)', 'EXECUTE'));

-- Resultado (o erro desfaz tudo). Falhas primeiro: o runner mostra só o começo.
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
