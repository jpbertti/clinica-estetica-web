-- ============================================================================
-- Etapa 6, item 11.2, PR C3: lembrete automático do orçamento perto de vencer
-- ----------------------------------------------------------------------------
-- O cron lembra a cliente dos orçamentos que vencem em até 2 dias (sem
-- resposta ou aguardando o pagamento online), uma vez só, sem pegar o que
-- acabou de ser enviado, respeitando a configuração da clínica; a cliente
-- com e-mail de importação recebe só a notificação. Quem lê e muda a
-- configuração.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/orcamento_lembrete.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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

-- Orçamento direto na tabela (como postgres): situação, vence em N dias,
-- enviado há H horas e respondido há R horas (NULL = sem resposta).
CREATE FUNCTION pg_temp.orc(p_nome TEXT, p_cliente UUID, p_status TEXT, p_dias INT,
                            p_envio_h INT, p_resp_h INT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    WITH o AS (
        INSERT INTO public.orcamentos (clinica_id, cliente_id, profissional_id, status, validade, subtotal, total,
                                       enviado_em, ultimo_envio_em, respondido_em)
        VALUES (pg_temp.id('c1'), p_cliente, pg_temp.id('p1'), p_status, public.fn_hoje_sp() + p_dias, 300, 300,
                now() - make_interval(hours => p_envio_h), now() - make_interval(hours => p_envio_h),
                CASE WHEN p_resp_h IS NULL THEN NULL ELSE now() - make_interval(hours => p_resp_h) END)
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM o;
$$;
CREATE FUNCTION pg_temp.lembrado(p_nome TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT lembrete_enviado_em IS NOT NULL FROM public.orcamentos WHERE id = pg_temp.id(p_nome);
$$;
CREATE FUNCTION pg_temp.emails(p_nome TEXT) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM _chamadas
     WHERE funcao = 'send-email' AND corpo ->> 'tarefa' = 'orcamento_vencendo'
       AND corpo ->> 'orcamentoId' = pg_temp.id(p_nome)::text;
$$;
CREATE FUNCTION pg_temp.avisos(p_nome TEXT) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM public.notificacoes
     WHERE tipo = 'orcamento' AND metadata ->> 'orcamentoId' = pg_temp.id(p_nome)::text;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000113d1';
    imp UUID := '00000000-0000-4000-a000-0000000113d2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.orcamento.lembrete@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Lia Lembrete Teste"}'),
           ('00000000-0000-0000-0000-000000000000', imp, 'authenticated', 'authenticated',
            'lembrete.teste@importado.invalid', '', now(), now(), now(), '{}', '{"full_name":"Ivo Importado Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Lia Lembrete Teste', 'cliente.orcamento.lembrete@exemplo.com', '11955551141', 'cliente'),
           (imp, 'Ivo Importado Teste', 'lembrete.teste@importado.invalid', '11955551142', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo, email = EXCLUDED.email;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, imp, 'proprio') ON CONFLICT DO NOTHING;

    DELETE FROM public.orcamentos_config WHERE clinica_id = c1;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('cli', cli), ('imp', imp);
END $$;

SELECT pg_temp.orc('em2',      pg_temp.id('cli'), 'enviado',              2, 120);
SELECT pg_temp.orc('hoje',     pg_temp.id('cli'), 'enviado',              0, 120);
SELECT pg_temp.orc('em3',      pg_temp.id('cli'), 'enviado',              3, 120);
SELECT pg_temp.orc('recente',  pg_temp.id('cli'), 'enviado',              2, 12);
SELECT pg_temp.orc('pagar',    pg_temp.id('cli'), 'aguardando_pagamento', 1, 200, 72);
SELECT pg_temp.orc('pagarRec', pg_temp.id('cli'), 'aguardando_pagamento', 1, 200, 10);
SELECT pg_temp.orc('aprovado', pg_temp.id('cli'), 'aprovado',             1, 200, 72);
SELECT pg_temp.orc('ontem',    pg_temp.id('cli'), 'enviado',             -1, 200);
SELECT pg_temp.orc('importado', pg_temp.id('imp'), 'enviado',             2, 120);

-- ---------------------------------------------------------------------------
-- L: quem é lembrado
-- ---------------------------------------------------------------------------
SELECT public.fn_lembrar_orcamentos();

SELECT pg_temp.ok('L1 vence em 2 dias: lembra no app e por e-mail',
    pg_temp.lembrado('em2') AND pg_temp.avisos('em2') = 1 AND pg_temp.emails('em2') = 1);
SELECT pg_temp.ok('L2 vence hoje: também lembra', pg_temp.lembrado('hoje') AND pg_temp.emails('hoje') = 1);
SELECT pg_temp.ok('L3 vence em 3 dias: ainda não', NOT pg_temp.lembrado('em3') AND pg_temp.avisos('em3') = 0);
SELECT pg_temp.ok('L4 enviado há menos de 36 horas: não lembra junto com o envio',
    NOT pg_temp.lembrado('recente') AND pg_temp.emails('recente') = 0);
SELECT pg_temp.ok('L5 aguardando o pagamento online: lembra de pagar',
    pg_temp.lembrado('pagar') AND pg_temp.emails('pagar') = 1
    AND (SELECT titulo FROM public.notificacoes
          WHERE tipo = 'orcamento' AND metadata ->> 'orcamentoId' = pg_temp.id('pagar')::text) = 'Falta o pagamento do orçamento');
SELECT pg_temp.ok('L6 aprovou há pouco para pagar online: espera', NOT pg_temp.lembrado('pagarRec'));
SELECT pg_temp.ok('L7 aprovado não é lembrado', NOT pg_temp.lembrado('aprovado') AND pg_temp.avisos('aprovado') = 0);
SELECT pg_temp.ok('L8 já passou da validade: não lembra', NOT pg_temp.lembrado('ontem'));
SELECT pg_temp.ok('L9 e-mail de importação: só a notificação',
    pg_temp.lembrado('importado') AND pg_temp.avisos('importado') = 1 AND pg_temp.emails('importado') = 0);
SELECT pg_temp.ok('L10 o link da notificação abre o orçamento pelo token',
    (SELECT metadata ->> 'link' FROM public.notificacoes
      WHERE tipo = 'orcamento' AND metadata ->> 'orcamentoId' = pg_temp.id('em2')::text)
    = '/orcamento/' || (SELECT token FROM public.orcamentos WHERE id = pg_temp.id('em2')));

SELECT public.fn_lembrar_orcamentos();
SELECT pg_temp.ok('L11 rodar de novo não repete',
    pg_temp.avisos('em2') = 1 AND pg_temp.emails('em2') = 1 AND pg_temp.emails('pagar') = 1);

-- ---------------------------------------------------------------------------
-- C: a clínica desliga e liga
-- ---------------------------------------------------------------------------
INSERT INTO public.orcamentos_config (clinica_id, lembrete_ativo) VALUES (pg_temp.id('c1'), false);
SELECT pg_temp.orc('desligado', pg_temp.id('cli'), 'enviado', 1, 120);
SELECT public.fn_lembrar_orcamentos();
SELECT pg_temp.ok('C1 lembrete desligado: não lembra', NOT pg_temp.lembrado('desligado') AND pg_temp.avisos('desligado') = 0);
UPDATE public.orcamentos_config SET lembrete_ativo = true WHERE clinica_id = pg_temp.id('c1');
SELECT public.fn_lembrar_orcamentos();
SELECT pg_temp.ok('C2 religado: lembra no dia seguinte do cron', pg_temp.lembrado('desligado'));

-- ---------------------------------------------------------------------------
-- R: quem lê e muda a configuração
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('R1 a profissional lê a configuração',
    (SELECT count(*) FROM public.orcamentos_config WHERE clinica_id = pg_temp.id('c1')) = 1);
UPDATE public.orcamentos_config SET lembrete_ativo = false WHERE clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('R2 a profissional não muda a configuração',
    (SELECT lembrete_ativo FROM public.orcamentos_config WHERE clinica_id = pg_temp.id('c1')));

SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.orcamentos_config SET lembrete_ativo = false WHERE clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('R3 o admin desliga',
    NOT (SELECT lembrete_ativo FROM public.orcamentos_config WHERE clinica_id = pg_temp.id('c1')));

DELETE FROM public.orcamentos_config WHERE clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('R4 a profissional não cria a configuração',
    pg_temp.erro(format('INSERT INTO public.orcamentos_config (clinica_id, lembrete_ativo) VALUES (%L, false)',
                        pg_temp.id('c1'))) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('R5 o admin cria a configuração',
    pg_temp.erro(format('INSERT INTO public.orcamentos_config (clinica_id, lembrete_ativo) VALUES (%L, false)',
                        pg_temp.id('c1'))) IS NULL);
SELECT pg_temp.ok('R6 o app não roda o lembrete',
    pg_temp.erro('SELECT public.fn_lembrar_orcamentos()') IS NOT NULL);
RESET ROLE;
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('R7 sem login não lê a configuração',
    pg_temp.erro('SELECT 1 FROM public.orcamentos_config') IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();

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
