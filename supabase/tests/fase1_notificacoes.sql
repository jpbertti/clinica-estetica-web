-- ============================================================================
-- Testes da Fase 1 — notificações e feed de atividades
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/fase1_notificacoes.sql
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
    c1 UUID; c2 UUID; s1 UUID; p1 UUID; a1 UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000000b1';
    u3 UUID := '00000000-0000-4000-a000-0000000000b3';
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days');
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR s1 IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'teste.notif1@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Notif Cliente"}'),
           ('00000000-0000-0000-0000-000000000000', u3, 'authenticated', 'authenticated',
            'teste.notif3@fase1.test', '', now(), now(), now(), '{}', '{"full_name":"Notif Estranho"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Notif Cliente', 'teste.notif1@fase1.test', 'cliente'),
           (u3, 'Notif Estranho', 'teste.notif3@fase1.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('s1', s1), ('p1', p1), ('a1', a1), ('u1', u1), ('u3', u3);

    -- u1 já é cliente da clínica (agendamento antigo)
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '11 days 10 hours', 200, 'confirmado');
END $$;

-- N1: sem login não cria notificação
SELECT set_config('role', 'anon', true);
DO $$ BEGIN
    INSERT INTO public.notificacoes (user_id, titulo, mensagem) VALUES (pg_temp.id('a1'), 'x', 'x');
    PERFORM pg_temp.ok('N1 anon não cria notificação', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N1 anon não cria notificação', true);
END $$;
RESET ROLE;

-- N2: cliente não manda notificação direto para o admin
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem)
    VALUES (pg_temp.id('a1'), pg_temp.id('c1'), 'Falso', 'Clique aqui');
    PERFORM pg_temp.ok('N2 cliente não notifica o admin', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N2 cliente não notifica o admin', true);
END $$;

-- N3: cliente notifica a si mesmo; remetente e "lida" vêm do servidor
INSERT INTO public.notificacoes (user_id, titulo, mensagem, tipo, is_lida, remetente_id)
VALUES (pg_temp.id('u1'), 'Auto', 'Auto', 'teste_auto', true, pg_temp.id('a1'));
RESET ROLE;
SELECT pg_temp.ok('N3 auto-notificação com remetente real',
    remetente_id = pg_temp.id('u1') AND is_lida = false)
  FROM public.notificacoes WHERE user_id = pg_temp.id('u1') AND tipo = 'teste_auto';

-- N4: admin notifica cliente da clínica (sem informar clinica_id)
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    INSERT INTO public.notificacoes (user_id, titulo, mensagem, tipo) VALUES (pg_temp.id('u1'), 'Oi', 'Oi', 'teste_admin');
    PERFORM pg_temp.ok('N4 admin notifica cliente da clínica', true);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N4 admin notifica cliente da clínica', false, SQLERRM);
END $$;

-- N5: admin não notifica quem não tem vínculo com a clínica
DO $$ BEGIN
    INSERT INTO public.notificacoes (user_id, titulo, mensagem) VALUES (pg_temp.id('u3'), 'Promo', 'Promo');
    PERFORM pg_temp.ok('N5 admin não notifica estranho', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N5 admin não notifica estranho', true);
END $$;
RESET ROLE;

-- N6: cliente agenda → banco avisa admins e profissional
SELECT pg_temp.como(pg_temp.id('u1'));
CREATE TEMP TABLE _novo (id UUID);
GRANT ALL ON _novo TO authenticated;
WITH x AS (
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('u1'), pg_temp.id('p1'), pg_temp.id('s1'),
            ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '60 days')) + interval '12 days 15 hours',
            'pendente')
    RETURNING id)
INSERT INTO _novo SELECT id FROM x;
RESET ROLE;
SELECT pg_temp.ok('N6 novo agendamento avisa admin e profissional',
    EXISTS (SELECT 1 FROM public.notificacoes n, _novo WHERE n.user_id = pg_temp.id('a1')
             AND n.titulo = 'Novo Agendamento' AND n.metadata->>'agendamentoId' = _novo.id::text)
    AND EXISTS (SELECT 1 FROM public.notificacoes n, _novo WHERE n.user_id = pg_temp.id('p1')
             AND n.titulo = 'Novo Agendamento' AND n.metadata->>'agendamentoId' = _novo.id::text));

-- N7: cliente cancela pela RPC → banco avisa admins
SELECT pg_temp.como(pg_temp.id('u1'));
SELECT public.cliente_cancelar_agendamento((SELECT id FROM _novo));
RESET ROLE;
SELECT pg_temp.ok('N7 cancelamento avisa admin',
    EXISTS (SELECT 1 FROM public.notificacoes n, _novo WHERE n.user_id = pg_temp.id('a1')
             AND n.titulo = 'Agendamento Cancelado' AND n.metadata->>'agendamentoId' = _novo.id::text));

-- N8: funções internas fechadas para o app
SELECT pg_temp.como(pg_temp.id('u1'));
DO $$ BEGIN
    PERFORM public.notificar_admins(pg_temp.id('c1'), 'x', 'x');
    PERFORM pg_temp.ok('N8 notificar_admins fechada', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N8 notificar_admins fechada', true);
END $$;
DO $$ BEGIN
    PERFORM public.registrar_atividade_dashboard(pg_temp.id('c1'), 'x', 'x', 'x', NULL, pg_temp.id('a1'));
    PERFORM pg_temp.ok('N9 registrar_atividade_dashboard fechada', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('N9 registrar_atividade_dashboard fechada', true);
END $$;

-- N10: registrar_atividade grava em nome de quem chamou, só em clínica com vínculo
SELECT public.registrar_atividade(pg_temp.id('c1'), 'avaliacao', 'teste_feed', 'desc', NULL);
DO $$ BEGIN
    PERFORM public.registrar_atividade(pg_temp.id('c2'), 'avaliacao', 'teste_feed_outra', 'desc', NULL);
    PERFORM pg_temp.ok('N11 feed de clínica sem vínculo recusado', false);
EXCEPTION WHEN raise_exception THEN
    PERFORM pg_temp.ok('N11 feed de clínica sem vínculo recusado', SQLERRM = 'sem_permissao', SQLERRM);
END $$;
RESET ROLE;
SELECT pg_temp.ok('N10 feed em nome de quem chamou',
    EXISTS (SELECT 1 FROM public.dashboard_atividades WHERE titulo = 'teste_feed' AND user_id = pg_temp.id('u1')));

-- N12: destinatário marca como lida, mas não muda o texto
SELECT pg_temp.como(pg_temp.id('u1'));
UPDATE public.notificacoes SET is_lida = true, titulo = 'Alterado' WHERE user_id = auth.uid() AND tipo = 'teste_admin';
RESET ROLE;
SELECT pg_temp.ok('N12 marcar lida sem alterar texto', is_lida AND titulo = 'Oi', titulo)
  FROM public.notificacoes WHERE user_id = pg_temp.id('u1') AND tipo = 'teste_admin';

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
