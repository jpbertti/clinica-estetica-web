-- ============================================================================
-- Item 12.5: satisfação nas avaliações
-- ----------------------------------------------------------------------------
-- O convite na conclusão (uma vez por atendimento), o lembrete por e-mail em
-- 2 dias (uma vez, sem conta importada, dentro do limite diário), os avisos
-- da avaliação saindo do banco (agradecimento, profissional, painel, nota
-- baixa), a lista "Para retornar" (quem vê, quem resolve, volta se a nota
-- desce), o índice de satisfação e o link do Google.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/satisfacao_avaliacoes.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, t TEXT, i INT, j JSONB);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

-- As funções do servidor só são anotadas.
CREATE TEMP TABLE _chamadas (n SERIAL, funcao TEXT, corpo JSONB);
GRANT ALL ON _chamadas TO authenticated, anon;
GRANT USAGE ON SEQUENCE _chamadas_n_seq TO authenticated, anon;
CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    INSERT INTO pg_temp._chamadas (funcao, corpo) VALUES (p_name, p_body) RETURNING n::bigint;
$$;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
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
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'satisfacao.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;

-- A cliente da sessão avalia (com a RLS e o guarda do app).
CREATE FUNCTION pg_temp.avaliar(p_ag TEXT, p_nota INT, p_comentario TEXT DEFAULT NULL) RETURNS TEXT
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
    SELECT a.id, a.clinica_id, a.cliente_id, a.profissional_id, p_nota, p_comentario
      FROM public.agendamentos a WHERE a.id = pg_temp.id(p_ag);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.avaliar(TEXT, INT, TEXT) TO authenticated;
CREATE FUNCTION pg_temp.mudar_nota(p_ag TEXT, p_nota INT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.avaliacoes SET nota = p_nota WHERE agendamento_id = pg_temp.id(p_ag);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.mudar_nota(TEXT, INT) TO authenticated;
-- Muda o status do atendimento (como dono).
CREATE FUNCTION pg_temp.status(p_ag TEXT, p_status TEXT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.agendamentos SET status = p_status WHERE id = pg_temp.id(p_ag);
$$;
CREATE FUNCTION pg_temp.notifs(p_user TEXT, p_tipo TEXT, p_ag TEXT DEFAULT NULL) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM public.notificacoes
     WHERE user_id = pg_temp.id(p_user) AND tipo = p_tipo
       AND (p_ag IS NULL OR metadata ->> 'agendamentoId' = pg_temp.id(p_ag)::text);
$$;
CREATE FUNCTION pg_temp.lembretes(p_ag TEXT) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM _chamadas
     WHERE funcao = 'send-email' AND corpo ->> 'tarefa' = 'avaliacao_lembrete'
       AND corpo ->> 'agendamentoId' = pg_temp.id(p_ag)::text;
$$;
CREATE FUNCTION pg_temp.convidado_ha(p_ag TEXT, p_dias INT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.avaliacoes_convites SET convidado_em = now() - make_interval(days => p_dias)
     WHERE agendamento_id = pg_temp.id(p_ag);
$$;
-- Guarda o resultado de uma função (ou o erro) em _ret.
CREATE FUNCTION pg_temp.guardar(p_k TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v JSONB;
BEGIN
    EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) FROM (' || p_sql || ') x' INTO v;
    INSERT INTO _ret (k, j) VALUES (p_k, v);
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _ret (k, t) VALUES (p_k, SQLERRM);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.guardar(TEXT, TEXT) TO authenticated;
CREATE FUNCTION pg_temp.ret_j(p_k TEXT) RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT j FROM _ret WHERE k = p_k;
$$;
CREATE FUNCTION pg_temp.ret_t(p_k TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT t FROM _ret WHERE k = p_k;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ret_j(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION pg_temp.ret_t(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; a1 UUID; a2 UUID; s1 UUID;
    r RECORD;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR a1 IS NULL OR a2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, p2, a1, a2);
    UPDATE public.servicos SET nome = 'Limpeza de pele teste 12.5' WHERE id = s1;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('a1', a1), ('a2', a2), ('s1', s1);

    -- k, nome, e-mail
    FOR r IN SELECT * FROM (VALUES
        ('cliA', 'Ana Satisfação Teste',   'ana.satisfacao@exemplo.com'),
        ('cliB', 'Bruna Importada Teste',  'sem-email.satisf12345@importado.invalid'),
        ('cliC', 'Carla Nota Baixa Teste', 'carla.satisfacao@exemplo.com')
    ) v(k, nome, email) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                                email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
        VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.id(r.k), 'authenticated', 'authenticated',
                r.email, '', now(), now(), now(), '{}', json_build_object('full_name', r.nome)::jsonb);
        INSERT INTO public.perfis (id, nome_completo, email, tipo)
        VALUES (pg_temp.id(r.k), r.nome, r.email, 'cliente')
        ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo, email = EXCLUDED.email;
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (c1, pg_temp.id(r.k), 'proprio')
        ON CONFLICT DO NOTHING;
    END LOOP;

    -- A Ana tem o push ligado num aparelho: sem aparelho, o gatilho nem chama a send-push.
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
    VALUES (pg_temp.id('cliA'), 'https://push.example.test/satisfacao-ana', 'chave', 'auth');

    -- Atendimentos no passado, ainda confirmados (criado_em antes, pela regra da data futura).
    FOR r IN SELECT * FROM (VALUES
        ('agA', 'cliA', p1, timestamptz '2020-03-02 09:00:00-03'),
        ('agB', 'cliB', p1, timestamptz '2020-03-03 09:00:00-03'),
        ('agC', 'cliC', p1, timestamptz '2020-03-04 09:00:00-03'),
        ('agD', 'cliA', p1, timestamptz '2020-03-05 09:00:00-03'),
        ('agE', 'cliA', p2, timestamptz '2020-03-06 09:00:00-03'),
        ('agF', 'cliA', p2, timestamptz '2020-03-09 09:00:00-03'),
        ('agG', 'cliA', p1, timestamptz '2020-03-10 09:00:00-03')
    ) v(k, cli, prof, quando) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO public.agendamentos (id, clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         valor_total, status, criado_em)
        VALUES (pg_temp.id(r.k), c1, pg_temp.id(r.cli), r.prof, s1,
                r.quando, 100, 'confirmado', timestamptz '2020-03-01 09:00:00-03');
    END LOOP;

    -- Para o índice: atendimentos já concluídos e avaliados em 2020 (fora dos outros testes).
    -- k, profissional, nota, dia (um por dia: a mesma profissional não sobrepõe)
    FOR r IN SELECT * FROM (VALUES
        ('i1', p1, 5, 3), ('i2', p1, 5, 4), ('i3', p1, 4, 5), ('i4', p1, 2, 6),
        ('i5', p2, 5, 3), ('i6', p2, 3, 4)
    ) v(k, prof, nota, dia) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO public.agendamentos (id, clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         valor_total, status, criado_em)
        VALUES (pg_temp.id(r.k), c1, pg_temp.id('cliA'), r.prof, s1,
                timestamptz '2020-02-01 09:00:00-03' + make_interval(days => r.dia - 1), 100, 'concluido',
                timestamptz '2020-02-01 08:00:00-03');
        INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, criado_em)
        VALUES (pg_temp.id(r.k), c1, pg_temp.id('cliA'), r.prof, r.nota, timestamptz '2020-02-01 12:00:00-03' + make_interval(days => r.dia - 1));
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- C. Convite na conclusão
-- ---------------------------------------------------------------------------
SELECT pg_temp.status('agA', 'concluido');
SELECT pg_temp.ok('C1 concluir o atendimento convida a cliente uma vez',
    (SELECT count(*) FROM public.avaliacoes_convites WHERE agendamento_id = pg_temp.id('agA')) = 1
    AND pg_temp.notifs('cliA', 'avaliar', 'agA') = 1);
SELECT pg_temp.ok('C2 o convite abre a tela de avaliação, com push e textos nos dois idiomas',
    (SELECT metadata ->> 'url' = '/avaliar-atendimento?id=' || pg_temp.id('agA')
            AND metadata ->> 'link' = metadata ->> 'url'
            AND metadata -> 'i18n' ->> 'msgKey' = 'notificacoes.avaliar.msg'
            AND metadata -> 'i18n' -> 'params' ->> 'servico' = 'Limpeza de pele teste 12.5'
            AND mensagem LIKE 'Conte como foi seu atendimento de Limpeza de pele teste 12.5 em %'
            AND mensagem NOT LIKE '%✨%'
       FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'avaliar'
        AND metadata ->> 'agendamentoId' = pg_temp.id('agA')::text));
SELECT pg_temp.ok('C3 o push sai com o link do convite',
    EXISTS (SELECT 1 FROM _chamadas WHERE funcao = 'send-push'
             AND corpo ->> 'userId' = pg_temp.id('cliA')::text
             AND corpo ->> 'url' = '/avaliar-atendimento?id=' || pg_temp.id('agA')));
SELECT pg_temp.status('agA', 'confirmado');
SELECT pg_temp.status('agA', 'concluido');
SELECT pg_temp.ok('C4 desfazer e concluir de novo não repete o convite',
    pg_temp.notifs('cliA', 'avaliar', 'agA') = 1);
SELECT pg_temp.status('agB', 'concluido');
SELECT pg_temp.status('agC', 'concluido');
SELECT pg_temp.status('agD', 'concluido');
SELECT pg_temp.status('agE', 'concluido');
SELECT pg_temp.status('agF', 'concluido');
SELECT pg_temp.status('agG', 'concluido');
SELECT pg_temp.ok('C5 cada atendimento concluído tem o próprio convite',
    (SELECT count(*) FROM public.avaliacoes_convites
      WHERE agendamento_id IN (pg_temp.id('agA'), pg_temp.id('agB'), pg_temp.id('agC'), pg_temp.id('agD'),
                               pg_temp.id('agE'), pg_temp.id('agF'), pg_temp.id('agG'))) = 7);

-- Já avaliado: concluir de novo não convida.
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.ok('C6 a cliente avalia o atendimento concluído', pg_temp.avaliar('agE', 4) IS NULL);
RESET ROLE;
DELETE FROM public.avaliacoes_convites WHERE agendamento_id = pg_temp.id('agE');
SELECT pg_temp.status('agE', 'confirmado');
SELECT pg_temp.status('agE', 'concluido');
SELECT pg_temp.ok('C7 atendimento já avaliado não recebe convite',
    NOT EXISTS (SELECT 1 FROM public.avaliacoes_convites WHERE agendamento_id = pg_temp.id('agE'))
    AND pg_temp.notifs('cliA', 'avaliar', 'agE') = 1);

-- ---------------------------------------------------------------------------
-- L. Lembrete por e-mail
-- ---------------------------------------------------------------------------
-- agA (3 dias, e-mail bom), agB (3 dias, importada), agC (1 dia), agD (8 dias),
-- agG (3 dias, mas já avaliado).
SELECT pg_temp.convidado_ha('agA', 3);
SELECT pg_temp.convidado_ha('agB', 3);
SELECT pg_temp.convidado_ha('agC', 1);
SELECT pg_temp.convidado_ha('agD', 8);
SELECT pg_temp.convidado_ha('agG', 3);
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.avaliar('agG', 5);
RESET ROLE;
INSERT INTO _ret (k, i) VALUES ('emails0', public.fn_emails_avisos_hoje());
INSERT INTO _ret (k, i) VALUES ('lembrar1', public.fn_lembrar_avaliacoes());
SELECT pg_temp.ok('L1 sem nota em 2 dias: um e-mail de lembrete',
    pg_temp.lembretes('agA') = 1
    AND (SELECT lembrete_em IS NOT NULL AND lembrete_email FROM public.avaliacoes_convites
          WHERE agendamento_id = pg_temp.id('agA')));
SELECT pg_temp.ok('L2 conta importada não recebe e-mail e não é lembrada de novo',
    pg_temp.lembretes('agB') = 0
    AND (SELECT lembrete_em IS NOT NULL AND NOT lembrete_email FROM public.avaliacoes_convites
          WHERE agendamento_id = pg_temp.id('agB')));
SELECT pg_temp.ok('L3 antes de 2 dias, depois de 7 dias ou já avaliado: sem lembrete',
    pg_temp.lembretes('agC') = 0 AND pg_temp.lembretes('agD') = 0 AND pg_temp.lembretes('agG') = 0
    AND (SELECT count(*) FROM public.avaliacoes_convites
          WHERE agendamento_id IN (pg_temp.id('agC'), pg_temp.id('agD'), pg_temp.id('agG'))
            AND lembrete_em IS NOT NULL) = 0);
SELECT pg_temp.ok('L4 o lembrete conta no limite diário dos e-mails de aviso',
    public.fn_emails_avisos_hoje() = (SELECT i FROM _ret WHERE k = 'emails0') + 1,
    public.fn_emails_avisos_hoje()::text);
SELECT public.fn_lembrar_avaliacoes();
SELECT pg_temp.ok('L5 rodar de novo não repete o lembrete', pg_temp.lembretes('agA') = 1);

-- Limite: completa os 80 do dia com envios de orientações e convida há 3 dias.
INSERT INTO public.orientacoes_enviadas (clinica_id, cliente_id, clinica_nome, titulo, texto, origem, email)
SELECT pg_temp.id('c1'), pg_temp.id('cliA'), 'Clínica', 'Teste limite 12.5', 'Texto', 'manual', true
  FROM generate_series(1, GREATEST(0, 80 - public.fn_emails_avisos_hoje()));
SELECT pg_temp.convidado_ha('agF', 3);
SELECT public.fn_lembrar_avaliacoes();
SELECT pg_temp.ok('L6 passou do limite do dia: o lembrete fica para amanhã',
    pg_temp.lembretes('agF') = 0
    AND (SELECT lembrete_em IS NULL FROM public.avaliacoes_convites WHERE agendamento_id = pg_temp.id('agF')));
DELETE FROM public.orientacoes_enviadas WHERE titulo = 'Teste limite 12.5';

-- ---------------------------------------------------------------------------
-- A. Avisos da avaliação (saem do banco)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.ok('A1 a cliente avalia com nota 5', pg_temp.avaliar('agA', 5, 'Amei o atendimento') IS NULL);
RESET ROLE;
SELECT pg_temp.ok('A2 a cliente recebe o agradecimento, sem emoji e com as chaves de idioma',
    (SELECT count(*) = 1 AND bool_and(titulo = 'Avaliação recebida'
                                      AND metadata -> 'i18n' ->> 'msgKey' = 'notificacoes.evaluation.msg'
                                      AND metadata -> 'i18n' ->> 'dt' IS NOT NULL)
       FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'avaliacao'
        AND metadata ->> 'agendamentoId' = pg_temp.id('agA')::text));
SELECT pg_temp.ok('A3 a profissional recebe "Nova avaliação" com a nota',
    (SELECT count(*) = 1 AND bool_and((metadata ->> 'nota')::int = 5
                                      AND mensagem = 'Ana Satisfação Teste avaliou Limpeza de pele teste 12.5 com 5 de 5 estrelas.')
       FROM public.notificacoes WHERE user_id = pg_temp.id('p1') AND tipo = 'avaliacao_recebida'
        AND metadata ->> 'agendamentoId' = pg_temp.id('agA')::text));
SELECT pg_temp.ok('A4 a atividade entra no painel com o comentário',
    EXISTS (SELECT 1 FROM public.dashboard_atividades
             WHERE clinica_id = pg_temp.id('c1') AND tipo = 'avaliacao'
               AND metadata ->> 'agendamentoId' = pg_temp.id('agA')::text
               AND descricao LIKE '%"Amei o atendimento"'));
SELECT pg_temp.ok('A5 nota 5 não avisa como nota baixa',
    pg_temp.notifs('a1', 'avaliacao_baixa', 'agA') = 0 AND pg_temp.notifs('p1', 'avaliacao_baixa', 'agA') = 0);

SELECT pg_temp.como(pg_temp.id('cliC'));
SELECT pg_temp.ok('A6 a cliente avalia com nota 2', pg_temp.avaliar('agC', 2, 'Esperei muito') IS NULL);
RESET ROLE;
SELECT pg_temp.ok('A7 nota baixa avisa o admin, que vai para "Para retornar"',
    (SELECT count(*) = 1 AND bool_and(metadata ->> 'url' = '/admin/dashboard/detalhes/avaliacoes'
                                      AND titulo = 'Avaliação baixa: 2 de 5'
                                      AND mensagem LIKE '%"Esperei muito"%'
                                      AND metadata -> 'i18n' ->> 'msgKey' = 'notificacoes.avaliacaoBaixa.msgComentario')
       FROM public.notificacoes WHERE user_id = pg_temp.id('a1') AND tipo = 'avaliacao_baixa'
        AND metadata ->> 'agendamentoId' = pg_temp.id('agC')::text));
SELECT pg_temp.ok('A8 e a profissional do atendimento, uma vez, sem o "Nova avaliação"',
    (SELECT count(*) = 1 AND bool_and(metadata ->> 'url' = '/profissional')
       FROM public.notificacoes WHERE user_id = pg_temp.id('p1') AND tipo = 'avaliacao_baixa'
        AND metadata ->> 'agendamentoId' = pg_temp.id('agC')::text)
    AND pg_temp.notifs('p1', 'avaliacao_recebida', 'agC') = 0);
SELECT pg_temp.ok('A9 o admin de outra clínica e a outra profissional não recebem',
    pg_temp.notifs('a2', 'avaliacao_baixa', 'agC') = 0 AND pg_temp.notifs('p2', 'avaliacao_baixa', 'agC') = 0);
SELECT pg_temp.como(pg_temp.id('cliC'));
UPDATE public.avaliacoes SET comentario = 'Esperei muito, mas fui bem atendida'
 WHERE agendamento_id = pg_temp.id('agC');
RESET ROLE;
SELECT pg_temp.ok('A10 mudar só o comentário não avisa de novo',
    pg_temp.notifs('a1', 'avaliacao_baixa', 'agC') = 1 AND pg_temp.notifs('cliC', 'avaliacao', 'agC') = 1);

-- ---------------------------------------------------------------------------
-- R. Para retornar
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.guardar('r1', format('SELECT * FROM public.avaliacoes_para_retornar(%L)', pg_temp.id('c1')));
RESET ROLE;
SELECT pg_temp.ok('R1 o admin vê a nota baixa em "Para retornar", com o telefone e o comentário',
    EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('r1')) e
             WHERE e ->> 'agendamento_id' = pg_temp.id('agC')::text
               AND (e ->> 'nota')::int = 2
               AND e ->> 'cliente_nome' = 'Carla Nota Baixa Teste'
               AND e ->> 'comentario' = 'Esperei muito, mas fui bem atendida')
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('r1')) e
                     WHERE e ->> 'agendamento_id' = pg_temp.id('agA')::text),
    pg_temp.ret_t('r1'));
INSERT INTO _ctx SELECT 'avC', id FROM public.avaliacoes WHERE agendamento_id = pg_temp.id('agC');
INSERT INTO _ctx SELECT 'avA', id FROM public.avaliacoes WHERE agendamento_id = pg_temp.id('agA');

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('R2 a profissional não abre a lista nem resolve',
    pg_temp.erro(format('SELECT * FROM public.avaliacoes_para_retornar(%L)', pg_temp.id('c1')))
        = pg_temp.texto('satisfacao.sem_permissao')
    AND pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avC'), 'Liguei'))
        = pg_temp.texto('satisfacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('R3 o admin de outra clínica não vê nem resolve',
    pg_temp.erro(format('SELECT * FROM public.avaliacoes_para_retornar(%L)', pg_temp.id('c1')))
        = pg_temp.texto('satisfacao.sem_permissao')
    AND pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avC'), 'Liguei'))
        = pg_temp.texto('satisfacao.avaliacao_invalida'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('R4 resolver pede a observação e só vale para nota de 1 a 3',
    pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avC'), '   '))
        = pg_temp.texto('satisfacao.observacao_invalida')
    AND pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avC'), repeat('a', 501)))
        = pg_temp.texto('satisfacao.observacao_invalida')
    AND pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avA'), 'Liguei'))
        = pg_temp.texto('satisfacao.nao_precisa_retorno'));
SELECT pg_temp.ok('R5 o admin marca como resolvida',
    pg_temp.erro(format('SELECT public.resolver_avaliacao(%L, %L)', pg_temp.id('avC'), '  Liguei e remarquei  ')) IS NULL);
SELECT pg_temp.guardar('r2', format('SELECT * FROM public.avaliacoes_para_retornar(%L)', pg_temp.id('c1')));
SELECT pg_temp.ok('R6 resolvida sai da lista e guarda quem resolveu e a observação',
    NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('r2')) e
                 WHERE e ->> 'agendamento_id' = pg_temp.id('agC')::text)
    AND (SELECT observacao = 'Liguei e remarquei' AND resolvida_por = pg_temp.id('a1')
           FROM public.avaliacoes_retornos WHERE avaliacao_id = pg_temp.id('avC')));

SELECT pg_temp.como(pg_temp.id('cliC'));
SELECT pg_temp.ok('R7 a cliente não vê a resolução nem grava nela',
    NOT EXISTS (SELECT 1 FROM public.avaliacoes_retornos)
    AND pg_temp.erro(format($q$INSERT INTO public.avaliacoes_retornos (avaliacao_id, clinica_id, observacao)
                               VALUES (%L, %L, 'x')$q$, pg_temp.id('avC'), pg_temp.id('c1'))) LIKE '%permission denied%');
SELECT pg_temp.mudar_nota('agC', 4);
SELECT pg_temp.mudar_nota('agC', 1);
RESET ROLE;
SELECT pg_temp.ok('R8 a nota desceu de novo: avisa outra vez e volta para a lista',
    pg_temp.notifs('a1', 'avaliacao_baixa', 'agC') = 2
    AND NOT EXISTS (SELECT 1 FROM public.avaliacoes_retornos WHERE avaliacao_id = pg_temp.id('avC')));
SELECT pg_temp.como(pg_temp.id('cliC'));
SELECT pg_temp.mudar_nota('agC', 5);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.guardar('r3', format('SELECT * FROM public.avaliacoes_para_retornar(%L)', pg_temp.id('c1')));
RESET ROLE;
SELECT pg_temp.ok('R9 a cliente subiu a nota para 5: sai da lista sozinha, sem novo aviso',
    NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('r3')) e
                 WHERE e ->> 'agendamento_id' = pg_temp.id('agC')::text)
    AND pg_temp.notifs('a1', 'avaliacao_baixa', 'agC') = 2
    AND pg_temp.notifs('p1', 'avaliacao_recebida', 'agC') = 0);

-- ---------------------------------------------------------------------------
-- I. Índice de satisfação (avaliações de fevereiro de 2020)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.guardar('i1', format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L)',
    pg_temp.id('c1'), '2020-02-01 00:00:00-03', '2020-02-29 23:59:59-03'));
SELECT pg_temp.guardar('i2', format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L, %L)',
    pg_temp.id('c1'), '2020-02-01 00:00:00-03', '2020-02-29 23:59:59-03', pg_temp.id('p2')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.guardar('i3', format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L)',
    pg_temp.id('c1'), '2020-02-01 00:00:00-03', '2020-02-29 23:59:59-03'));
SELECT pg_temp.ok('I1 profissional não vê a satisfação de outra',
    pg_temp.erro(format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L, %L)',
        pg_temp.id('c1'), '2020-02-01', '2020-03-01', pg_temp.id('p2'))) = pg_temp.texto('satisfacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('I2 admin de outra clínica não vê',
    pg_temp.erro(format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L)',
        pg_temp.id('c1'), '2020-02-01', '2020-03-01')) = pg_temp.texto('satisfacao.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('I3 período invertido é recusado',
    pg_temp.erro(format('SELECT * FROM public.satisfacao_resumo(%L, %L, %L)',
        pg_temp.id('c1'), '2020-03-01', '2020-02-01')) = pg_temp.texto('satisfacao.periodo_invalido'));
RESET ROLE;
SELECT pg_temp.ok('I4 admin: uma linha por profissional, com média, distribuição e índice',
    jsonb_array_length(pg_temp.ret_j('i1')) = 2
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('i1')) e
                 WHERE e ->> 'profissional_id' = pg_temp.id('p1')::text
                   AND (e ->> 'total')::int = 4 AND (e ->> 'media')::numeric = 4.00
                   AND (e ->> 'nota5')::int = 2 AND (e ->> 'nota4')::int = 1 AND (e ->> 'nota2')::int = 1
                   AND (e ->> 'indice')::int = 25)
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.ret_j('i1')) e
                 WHERE e ->> 'profissional_id' = pg_temp.id('p2')::text
                   AND (e ->> 'total')::int = 2 AND (e ->> 'indice')::int = 0),
    COALESCE(pg_temp.ret_j('i1')::text, pg_temp.ret_t('i1')));
SELECT pg_temp.ok('I5 admin filtra por profissional',
    jsonb_array_length(pg_temp.ret_j('i2')) = 1
    AND pg_temp.ret_j('i2') -> 0 ->> 'profissional_id' = pg_temp.id('p2')::text,
    COALESCE(pg_temp.ret_j('i2')::text, pg_temp.ret_t('i2')));
SELECT pg_temp.ok('I6 a profissional vê só a dela',
    jsonb_array_length(pg_temp.ret_j('i3')) = 1
    AND pg_temp.ret_j('i3') -> 0 ->> 'profissional_id' = pg_temp.id('p1')::text
    AND (pg_temp.ret_j('i3') -> 0 ->> 'indice')::int = 25,
    COALESCE(pg_temp.ret_j('i3')::text, pg_temp.ret_t('i3')));

-- ---------------------------------------------------------------------------
-- G. Link de avaliação no Google
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('G1 só aceita https://',
    pg_temp.erro(format($q$UPDATE public.configuracoes_clinica SET link_avaliacao_google = 'http://g.page/r/x'
                           WHERE clinica_id = %L$q$, pg_temp.id('c1'))) LIKE '%chk_config_link_avaliacao_google%'
    AND pg_temp.erro(format($q$UPDATE public.configuracoes_clinica SET link_avaliacao_google = 'https://g.page/r/x y'
                               WHERE clinica_id = %L$q$, pg_temp.id('c1'))) LIKE '%chk_config_link_avaliacao_google%');
UPDATE public.configuracoes_clinica SET link_avaliacao_google = 'https://g.page/r/teste-12-5/review'
 WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.ok('G2 o admin salva o link e a cliente lê',
    (SELECT link_avaliacao_google FROM public.configuracoes_clinica WHERE clinica_id = pg_temp.id('c1'))
        = 'https://g.page/r/teste-12-5/review');
RESET ROLE;
SELECT pg_temp.ok('G3 o visitante também lê a coluna',
    has_column_privilege('anon', 'public.configuracoes_clinica', 'link_avaliacao_google', 'SELECT'));

-- ---------------------------------------------------------------------------
-- S. Privilégios
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('S1 anon não chama as funções novas',
    NOT has_function_privilege('anon', 'public.satisfacao_resumo(uuid, timestamptz, timestamptz, uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.avaliacoes_para_retornar(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.resolver_avaliacao(uuid, text)', 'EXECUTE'));
SELECT pg_temp.ok('S2 o app não chama as funções internas',
    NOT has_function_privilege('authenticated', 'public.fn_avaliacao_convidar()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_avaliacao_avisos()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_lembrar_avaliacoes()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_emails_avisos_hoje()', 'EXECUTE'));
SELECT pg_temp.ok('S3 o app não lê nem grava os convites e não grava as resoluções',
    NOT has_table_privilege('authenticated', 'public.avaliacoes_convites', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.avaliacoes_convites', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.avaliacoes_retornos', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.avaliacoes_retornos', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.avaliacoes_retornos', 'SELECT'));
SELECT pg_temp.ok('S4 o cron do lembrete está agendado às 09:10',
    EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembrar_avaliacoes' AND schedule = '10 12 * * *'));

-- Resultado (o erro desfaz tudo). As falhas vêm primeiro: o CI mostra só
-- as 40 primeiras linhas.
RESET ROLE;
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
