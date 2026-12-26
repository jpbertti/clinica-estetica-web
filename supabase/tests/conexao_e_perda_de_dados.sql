-- ============================================================================
-- Testes: T-22 (um agendamento de pé por sessão do pacote) e T-70 (aceite dos
-- termos gravado junto com a conta, sem login).
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/conexao_e_perda_de_dados.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda o SQL e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
-- Agenda uma sessão do contrato (como a equipe, direto na tabela).
CREATE FUNCTION pg_temp.sessao(p_servico TEXT, p_n INT, p_quando TEXT, p_pacote TEXT DEFAULT 'k') RETURNS TEXT
LANGUAGE sql AS $$
    SELECT pg_temp.erro(format(
        $q$INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                            valor_total, status, pacote_contratado_id, sessao_numero)
           VALUES (%L, %L, %L, %L, %L, 0, 'confirmado', %L, %s)$q$,
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id(p_servico),
        p_quando::timestamptz, pg_temp.id(p_pacote), p_n));
$$;

DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; s2 UUID; k UUID; k2 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000005e1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.sessoes@ordem.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Sessões"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Sessões', 'cliente.sessoes@ordem.test', '11955550051', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli, 900, 6, 'ativo', true) RETURNING id INTO k;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli, 300, 3, 'ativo', true) RETURNING id INTO k2;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('s1', s1), ('s2', s2), ('cli', cli), ('k', k), ('k2', k2);
END $$;

-- ---------- T-22 ----------
SELECT pg_temp.ok('S1 a sessão 1 é marcada', pg_temp.sessao('s1', 1, '2032-03-03 16:00:00-03') IS NULL);
INSERT INTO _ctx SELECT 'ses1', id FROM public.agendamentos
 WHERE pacote_contratado_id = pg_temp.id('k') AND sessao_numero = 1;
SELECT pg_temp.ok('S2 a mesma sessão em outro horário é recusada, com o dia na mensagem',
    pg_temp.sessao('s1', 1, '2032-03-05 10:00:00-03') LIKE 'A sessão 1 deste pacote já está marcada para 03/03/2032 às 16:00%',
    pg_temp.sessao('s1', 1, '2032-03-05 10:00:00-03'));
SELECT pg_temp.ok('S3 a mesma sessão de outro serviço do pacote é aceita',
    pg_temp.sessao('s2', 1, '2032-03-05 10:00:00-03') IS NULL);
SELECT pg_temp.ok('S4 a mesma sessão de outro pacote é aceita',
    pg_temp.sessao('s1', 1, '2032-03-05 14:00:00-03', 'k2') IS NULL);
SELECT pg_temp.ok('S5 remarcar a própria sessão é aceito',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET data_hora = '2032-03-04 09:00:00-03' WHERE id = %L$q$, pg_temp.id('ses1'))) IS NULL);
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('ses1');
SELECT pg_temp.ok('S6 cancelada, a sessão pode ser marcada de novo',
    pg_temp.sessao('s1', 1, '2032-03-08 10:00:00-03') IS NULL);
SELECT pg_temp.ok('S7 reativar a cancelada com a sessão já marcada é recusado',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'confirmado' WHERE id = %L$q$, pg_temp.id('ses1')))
        LIKE 'A sessão 1 deste pacote já está marcada%');
-- O que já estava em dobro antes da trava segue podendo mudar e ser cancelado.
ALTER TABLE public.agendamentos DISABLE TRIGGER trg_ac_sessao_pacote_unica;
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ses1');
ALTER TABLE public.agendamentos ENABLE TRIGGER trg_ac_sessao_pacote_unica;
SELECT pg_temp.ok('S8 dobro antigo ainda aceita mudar a observação e cancelar',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET observacoes = 'ok' WHERE id = %L$q$, pg_temp.id('ses1'))) IS NULL
    AND pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'cancelado' WHERE id = %L$q$, pg_temp.id('ses1'))) IS NULL);

-- ---------- T-70 ----------
CREATE FUNCTION pg_temp.conta(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
            p_email, '', now(), now(), '{}', p_meta);
$$;
SELECT pg_temp.conta('00000000-0000-4000-a000-0000000005f1', 'Aceite@t70.test',
                     '{"nome_completo":"Com Aceite","aceite_termos":"2026-12-05"}');
SELECT pg_temp.conta('00000000-0000-4000-a000-0000000005f2', 'sem@t70.test', '{"nome_completo":"Sem Aceite"}');
SELECT pg_temp.conta('00000000-0000-4000-a000-0000000005f3', 'torto@t70.test',
                     '{"nome_completo":"Aceite Torto","aceite_termos":"qualquer coisa"}');
SELECT pg_temp.ok('A1 o aceite nasce com a conta, antes de confirmar o e-mail',
    (SELECT count(*) = 1 AND bool_and(versao = '2026-12-05' AND documento = 'privacidade_termos'
                                      AND contexto = 'cadastro_cliente' AND email = 'aceite@t70.test')
       FROM public.consentimentos WHERE user_id = '00000000-0000-4000-a000-0000000005f1'));
SELECT pg_temp.ok('A2 sem aceite no cadastro (conta criada pela equipe), nada é gravado',
    NOT EXISTS (SELECT 1 FROM public.consentimentos WHERE user_id = '00000000-0000-4000-a000-0000000005f2'));
SELECT pg_temp.ok('A3 versão inválida não grava aceite, e a conta nasce',
    NOT EXISTS (SELECT 1 FROM public.consentimentos WHERE user_id = '00000000-0000-4000-a000-0000000005f3')
    AND EXISTS (SELECT 1 FROM public.perfis WHERE id = '00000000-0000-4000-a000-0000000005f3'));
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-0000000005f1","role":"authenticated"}', true);
SELECT public.registrar_consentimento('aceite@t70.test', 'privacidade_termos', '2026-12-05', 'cadastro_cliente', 'Navegador X');
SELECT pg_temp.ok('A4 com login, o app só completa o navegador, sem repetir o aceite',
    (SELECT count(*) = 1 AND bool_and(user_agent = 'Navegador X')
       FROM public.consentimentos WHERE user_id = '00000000-0000-4000-a000-0000000005f1'));
SELECT pg_temp.ok('A5 sem login a função continua fechada',
    NOT has_function_privilege('anon', 'public.registrar_consentimento(text, text, text, text, text)', 'EXECUTE'));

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
