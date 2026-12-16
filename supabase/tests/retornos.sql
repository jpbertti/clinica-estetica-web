-- ============================================================================
-- Testes: retorno do procedimento (12.1) e clientes sumidas (12.2), PR A.
-- Situação de cada retorno, quem pode ver, o aviso automático (uma vez, só
-- dentro da janela, respeitando a configuração e quem parou de receber), a
-- lista de sumidas, o contato pela lista (sem repetir em 30 dias), dispensar e
-- o link de parar de receber.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/retornos.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO authenticated, anon;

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
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
-- 14h do dia de hoje + n (São Paulo).
CREATE FUNCTION pg_temp.dia(n INT) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE AS $$
    SELECT ((public.fn_hoje_sp() + n)::timestamp + time '14:00') AT TIME ZONE 'America/Sao_Paulo';
$$;
-- Situação do retorno de um atendimento.
CREATE FUNCTION pg_temp.sit(p_ag TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT situacao FROM public.fn_retornos(pg_temp.id('c1')) WHERE agendamento_id = pg_temp.id(p_ag);
$$;
CREATE FUNCTION pg_temp.avisos(p_ag TEXT) RETURNS BIGINT LANGUAGE sql AS $$
    SELECT count(*) FROM public.retornos_contatos WHERE agendamento_id = pg_temp.id(p_ag) AND canal = 'automatico';
$$;
CREATE FUNCTION pg_temp.emails(p_contato UUID) RETURNS BIGINT LANGUAGE sql AS $$
    SELECT count(*) FROM _chamadas
     WHERE funcao = 'send-email' AND corpo->>'tarefa' = 'retorno_cliente' AND corpo->>'contatoId' = p_contato::text;
$$;

-- Montagem. Gatilhos desligados só aqui.
ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
ALTER TABLE public.pacotes_contratados DISABLE TRIGGER USER;
ALTER TABLE public.clinica_clientes DISABLE TRIGGER USER;
DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; prof2 UUID; s1 UUID; s2 UUID; tpl UUID; pct UUID; ag UUID;
    nomes TEXT[] := ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    k TEXT; cli UUID; i INT := 0;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> prof ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR prof2 IS NULL OR adm2 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof, prof2);
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE clinica_id = c1 AND profissional_id = prof;
    UPDATE public.profissional_clinicas SET permissoes = '{"clientes": true}'::jsonb WHERE clinica_id = c1 AND profissional_id = prof2;
    UPDATE public.servicos SET retorno_dias = 30 WHERE id = s1;
    UPDATE public.servicos SET retorno_dias = NULL WHERE id = s2;
    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof), ('prof2', prof2), ('s1', s1), ('s2', s2);

    FOREACH k IN ARRAY nomes LOOP
        i := i + 1;
        cli := ('00000000-0000-4000-a000-0000000012' || lpad(i::text, 2, '0'))::uuid;
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                                email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
        VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
                'cliente.' || lower(k) || '@retornos.test', '', now(), now(), now(), '{}',
                json_build_object('full_name', 'Cliente ' || k || ' Retorno')::jsonb);
        INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
        VALUES (cli, 'Cliente ' || k || ' Retorno', 'cliente.' || lower(k) || '@retornos.test', '1195555' || lpad(i::text, 4, '0'), 'cliente')
        ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo, email = EXCLUDED.email;
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor')
        ON CONFLICT DO NOTHING;
        INSERT INTO _ctx VALUES ('cli' || k, cli);
    END LOOP;

    -- A: feito há 25 dias, vence em 5 (dentro do aviso de 7 dias).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliA'), prof, s1, pg_temp.dia(-25), pg_temp.dia(-26), 'concluido', 200, 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agA', ag);
    -- B: feito há 40 dias, venceu há 10 (atrasado; fora da janela do aviso automático).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliB'), prof, s1, pg_temp.dia(-40), pg_temp.dia(-41), 'concluido', 200, 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agB', ag);
    -- C: feito há 28 dias e já marcou o próximo.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliC'), prof, s1, pg_temp.dia(-28), pg_temp.dia(-29), 'concluido', 200, 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agC', ag);
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, valor_total)
    VALUES (c1, pg_temp.id('cliC'), prof, s1, pg_temp.dia(3), 'pendente', 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agC2', ag);
    -- D: voltou uma vez (o primeiro retorno virou "voltou"); o segundo vence em 3, mas ela não recebe avisos.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliD'), prof, s1, pg_temp.dia(-60), pg_temp.dia(-61), 'concluido', 200, 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agD1', ag);
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliD'), prof, s1, pg_temp.dia(-27), pg_temp.dia(-28), 'concluido', 200, 200) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agD2', ag);
    UPDATE public.clinica_clientes SET recebe_retorno = false WHERE clinica_id = c1 AND cliente_id = pg_temp.id('cliD');
    -- E: só serviço sem retorno, há 90 dias (sumida).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliE'), prof, s2, pg_temp.dia(-90), pg_temp.dia(-91), 'concluido', 150, 150) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agE', ag);
    -- F: sessão 1 de 2 de um pacote ativo: ainda não é retorno.
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes)
    VALUES (c1, 'Pacote retorno', 400, 2) RETURNING id INTO tpl;
    INSERT INTO public.pacote_servicos (pacote_id, servico_id, quantidade_sessoes) VALUES (tpl, s1, 2);
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, status)
    VALUES (c1, tpl, pg_temp.id('cliF'), 400, 2, 'ativo') RETURNING id INTO pct;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status,
                                     valor_total, pacote_contratado_id, sessao_numero)
    VALUES (c1, pg_temp.id('cliF'), prof, s1, pg_temp.dia(-25), pg_temp.dia(-26), 'concluido', 0, pct, 1) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agF', ag);
    -- G: sumida há 70 dias, dispensada pela clínica.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, status, valor_total, valor_pago)
    VALUES (c1, pg_temp.id('cliG'), prof, s2, pg_temp.dia(-70), pg_temp.dia(-71), 'concluido', 100, 100) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('agG', ag);
    INSERT INTO public.retornos_dispensados (tipo, agendamento_id, clinica_id, cliente_id)
    VALUES ('sumida', ag, c1, pg_temp.id('cliG'));
END $$;
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;
ALTER TABLE public.pacotes_contratados ENABLE TRIGGER USER;
ALTER TABLE public.clinica_clientes ENABLE TRIGGER USER;

-- ── Situação de cada retorno ────────────────────────────────────────────────
SELECT pg_temp.ok('R1 vence em 5 dias: vence_logo', pg_temp.sit('agA') = 'vence_logo', pg_temp.sit('agA'));
SELECT pg_temp.ok('R2 venceu há 10 dias: atrasado', pg_temp.sit('agB') = 'atrasado', pg_temp.sit('agB'));
SELECT pg_temp.ok('R3 já marcou o mesmo serviço: agendado', pg_temp.sit('agC') = 'agendado', pg_temp.sit('agC'));
SELECT pg_temp.ok('R4 teve outro atendimento do serviço depois: voltou', pg_temp.sit('agD1') = 'voltou', pg_temp.sit('agD1'));
SELECT pg_temp.ok('R5 serviço sem prazo e sessão de pacote em andamento: sem retorno',
    pg_temp.sit('agE') IS NULL AND pg_temp.sit('agF') IS NULL);
SELECT pg_temp.ok('R6 data do retorno = dia do atendimento + prazo',
    (SELECT data_retorno = public.fn_hoje_sp() + 5 AND retorno_dias = 30
       FROM public.fn_retornos(pg_temp.id('c1')) WHERE agendamento_id = pg_temp.id('agA')));

-- ── Quem vê a lista ─────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('L1 admin: o retorno do mês, com o dia do aviso (7 dias antes)',
    (SELECT situacao = 'vence_logo' AND aviso_em = data_retorno - 7 AND cliente_nome = 'Cliente A Retorno'
            AND cliente_tem_email AND recebe_retorno
       FROM public.listar_retornos(pg_temp.id('c1'), public.fn_hoje_sp() + 5)
      WHERE agendamento_id = pg_temp.id('agA')));
SELECT pg_temp.ok('L2 no mês atual, o atrasado aparece mesmo vencido antes',
    EXISTS (SELECT 1 FROM public.listar_retornos(pg_temp.id('c1'), public.fn_hoje_sp())
             WHERE agendamento_id = pg_temp.id('agB') AND situacao = 'atrasado'));
SELECT pg_temp.ok('L3 quem parou de receber aparece marcado',
    (SELECT NOT recebe_retorno FROM public.listar_retornos(pg_temp.id('c1'), public.fn_hoje_sp() + 3)
      WHERE agendamento_id = pg_temp.id('agD2')));
SELECT pg_temp.ok('L4 o direto nas tabelas não grava',
    pg_temp.erro(format($q$INSERT INTO public.retornos_contatos (clinica_id, cliente_id, tipo, agendamento_id, canal)
                          VALUES (%L, %L, 'retorno', %L, 'app')$q$,
                        pg_temp.id('c1'), pg_temp.id('cliA'), pg_temp.id('agA'))) LIKE 'permission denied%');
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('L5 profissional sem a permissão clientes não vê',
    pg_temp.erro(format('SELECT * FROM public.listar_retornos(%L, current_date)', pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
SELECT pg_temp.ok('L6 nem as sumidas',
    pg_temp.erro(format('SELECT * FROM public.listar_clientes_sumidas(%L, 60)', pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('prof2'));
SELECT pg_temp.ok('L7 profissional com a permissão clientes vê',
    EXISTS (SELECT 1 FROM public.listar_retornos(pg_temp.id('c1'), public.fn_hoje_sp())));
SELECT pg_temp.ok('L8 mas não muda o aviso da clínica',
    pg_temp.erro(format($q$INSERT INTO public.retornos_config (clinica_id, ativo) VALUES (%L, false)$q$, pg_temp.id('c1')))
    LIKE '%row-level security%');
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('L9 admin de outra clínica não vê',
    pg_temp.erro(format('SELECT * FROM public.listar_retornos(%L, current_date)', pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;

SELECT pg_temp.anonimo();
SELECT pg_temp.ok('L10 sem login não chama',
    pg_temp.erro(format('SELECT * FROM public.listar_retornos(%L, current_date)', pg_temp.id('c1'))) LIKE 'permission denied%');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Aviso automático ────────────────────────────────────────────────────────
SELECT public.fn_avisar_retornos();
SELECT pg_temp.ok('A1 avisa quem vence dentro da janela', pg_temp.avisos('agA') = 1);
SELECT pg_temp.ok('A2 não avisa atrasado há mais de 3 dias, quem já marcou nem quem parou de receber',
    pg_temp.avisos('agB') = 0 AND pg_temp.avisos('agC') = 0 AND pg_temp.avisos('agD2') = 0);
INSERT INTO _ctx SELECT 'avA', id FROM public.retornos_contatos WHERE agendamento_id = pg_temp.id('agA');
SELECT pg_temp.ok('A3 notificação no app com o texto da clínica preenchido e o link do serviço',
    (SELECT titulo = 'Hora do retorno' AND tipo = 'retorno' AND mensagem LIKE '%: oi, Cliente! Já está na hora do retorno de %'
            AND position('{{' IN mensagem) = 0
            AND metadata->>'link' = '/c/bella-estetica/servico-detalhes?id=' || pg_temp.id('s1')
       FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'retorno'));
SELECT pg_temp.ok('A3b o push abre o mesmo link (metadata.url)',
    (SELECT metadata->>'url' = metadata->>'link'
       FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'retorno'));
SELECT pg_temp.ok('A4 e o e-mail pedido à send-email',
    pg_temp.emails(pg_temp.id('avA')) = 1
    AND (SELECT email FROM public.retornos_contatos WHERE id = pg_temp.id('avA')));
SELECT public.fn_avisar_retornos();
SELECT pg_temp.ok('A5 rodar de novo não avisa outra vez',
    pg_temp.avisos('agA') = 1
    AND (SELECT count(*) FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'retorno') = 1);

DELETE FROM public.retornos_contatos WHERE agendamento_id = pg_temp.id('agA');
DELETE FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'retorno';
INSERT INTO public.retornos_config (clinica_id, ativo) VALUES (pg_temp.id('c1'), false);
SELECT public.fn_avisar_retornos();
SELECT pg_temp.ok('A6 aviso desligado na clínica: nada sai', pg_temp.avisos('agA') = 0);

UPDATE public.retornos_config SET ativo = true, canal_email = false WHERE clinica_id = pg_temp.id('c1');
SELECT public.fn_avisar_retornos();
INSERT INTO _ctx SELECT 'avA2', id FROM public.retornos_contatos WHERE agendamento_id = pg_temp.id('agA');
SELECT pg_temp.ok('A7 sem o canal de e-mail: só a notificação',
    pg_temp.avisos('agA') = 1 AND pg_temp.emails(pg_temp.id('avA2')) = 0
    AND EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'retorno'));
DELETE FROM public.retornos_config WHERE clinica_id = pg_temp.id('c1');

-- ── Clientes sumidas ────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('S1 há mais de 60 dias, com a última visita, o serviço, as visitas e o total',
    (SELECT ultimo_agendamento_id = pg_temp.id('agE') AND visitas = 1 AND total_gasto = 150
            AND ultimo_servico = (SELECT nome FROM public.servicos WHERE id = pg_temp.id('s2'))
       FROM public.listar_clientes_sumidas(pg_temp.id('c1'), 60) WHERE cliente_id = pg_temp.id('cliE')));
SELECT pg_temp.ok('S2 fora: visita recente, dispensada e quem já está nos retornos atrasados',
    NOT EXISTS (SELECT 1 FROM public.listar_clientes_sumidas(pg_temp.id('c1'), 30)
                 WHERE cliente_id IN (pg_temp.id('cliA'), pg_temp.id('cliG'), pg_temp.id('cliB'))));
SELECT pg_temp.ok('S3 corte fora de 30 a 730 dias é recusado',
    pg_temp.erro(format('SELECT * FROM public.listar_clientes_sumidas(%L, 10)', pg_temp.id('c1'))) LIKE 'Escolha entre 30 e 730%');

-- ── Contato pela lista ──────────────────────────────────────────────────────
INSERT INTO _ctx SELECT 'kW', public.contatar_cliente_retorno(pg_temp.id('c1'), 'sumida', pg_temp.id('agE'), 'whatsapp');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('K1 WhatsApp: só registra o contato, sem notificação',
    EXISTS (SELECT 1 FROM public.retornos_contatos WHERE id = pg_temp.id('kW') AND canal = 'whatsapp' AND criado_por = pg_temp.id('adm1'))
    AND NOT EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliE') AND tipo = 'retorno'));

SELECT pg_temp.como(pg_temp.id('adm1'));
INSERT INTO _ctx SELECT 'kA', public.contatar_cliente_retorno(pg_temp.id('c1'), 'sumida', pg_temp.id('agE'), 'app');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('K2 pelo app: notificação "Sentimos sua falta" e o e-mail',
    EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliE') AND tipo = 'retorno'
                                               AND titulo = 'Sentimos sua falta' AND metadata->>'link' = '/c/bella-estetica')
    AND pg_temp.emails(pg_temp.id('kA')) = 1);
SELECT pg_temp.ok('K2b texto padrão neutro: a clínica na frente, sem "na <clínica>"',
    (SELECT mensagem FROM public.notificacoes WHERE user_id = pg_temp.id('cliE') AND tipo = 'retorno'
      ORDER BY data_criacao DESC LIMIT 1) LIKE '%: oi, %! Sentimos sua falta. Que tal marcar um horário?%',
    (SELECT mensagem FROM public.notificacoes WHERE user_id = pg_temp.id('cliE') AND tipo = 'retorno'
      ORDER BY data_criacao DESC LIMIT 1));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('K3 pelo app de novo em menos de 30 dias: recusado',
    pg_temp.erro(format($q$SELECT public.contatar_cliente_retorno(%L, 'sumida', %L, 'app')$q$,
                        pg_temp.id('c1'), pg_temp.id('agE'))) LIKE 'Esta cliente já recebeu%');
SELECT pg_temp.ok('K4 quem parou de receber não recebe pelo app',
    pg_temp.erro(format($q$SELECT public.contatar_cliente_retorno(%L, 'retorno', %L, 'app')$q$,
                        pg_temp.id('c1'), pg_temp.id('agD2'))) LIKE 'Esta cliente pediu%');
SELECT pg_temp.ok('K5 atendimento que não foi concluído: recusado',
    pg_temp.erro(format($q$SELECT public.contatar_cliente_retorno(%L, 'retorno', %L, 'whatsapp')$q$,
                        pg_temp.id('c1'), pg_temp.id('agC2'))) LIKE 'Atendimento não encontrado%');
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('K6 outra clínica não contata',
    pg_temp.erro(format($q$SELECT public.contatar_cliente_retorno(%L, 'sumida', %L, 'whatsapp')$q$,
                        pg_temp.id('c1'), pg_temp.id('agE'))) LIKE 'Você não tem permissão%');
RESET ROLE;

-- ── Dispensar ───────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.dispensar_retorno(pg_temp.id('c1'), 'retorno', pg_temp.id('agB'));
RESET ROLE;
SELECT pg_temp.ok('D1 dispensado sai como dispensado', pg_temp.sit('agB') = 'dispensado');
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.dispensar_retorno(pg_temp.id('c1'), 'retorno', pg_temp.id('agB'), true);
RESET ROLE;
SELECT pg_temp.ok('D2 desfazer volta a atrasado', pg_temp.sit('agB') = 'atrasado');

-- ── Retornos de uma cliente (ficha) ─────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('F1 a ficha mostra só o retorno em aberto, um por serviço',
    (SELECT count(*) = 1 AND bool_and(agendamento_id = pg_temp.id('agD2'))
       FROM public.retornos_da_cliente(pg_temp.id('c1'), pg_temp.id('cliD'))));
SELECT pg_temp.ok('F2 já marcado aparece como agendado',
    (SELECT situacao = 'agendado' AND agendado_em IS NOT NULL
       FROM public.retornos_da_cliente(pg_temp.id('c1'), pg_temp.id('cliC'))));
SELECT pg_temp.ok('F3 serviço sem prazo: nada',
    NOT EXISTS (SELECT 1 FROM public.retornos_da_cliente(pg_temp.id('c1'), pg_temp.id('cliE'))));
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('F4 profissional sem a permissão clientes não vê',
    pg_temp.erro(format('SELECT * FROM public.retornos_da_cliente(%L, %L)', pg_temp.id('c1'), pg_temp.id('cliD')))
    LIKE 'Você não tem permissão%');
RESET ROLE;

-- ── Parar de receber ────────────────────────────────────────────────────────
INSERT INTO _ctx SELECT 'tokA', retorno_token FROM public.clinica_clientes
 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cliA');
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('T1 o link mostra a clínica sem mudar nada',
    (SELECT clinica IS NOT NULL AND recebe FROM public.retorno_info_token(pg_temp.id('tokA'))));
SELECT public.retorno_definir_por_token(pg_temp.id('tokA'), false);
SELECT pg_temp.ok('T2 link desconhecido é recusado',
    pg_temp.erro('SELECT public.retorno_definir_por_token(gen_random_uuid(), false)') LIKE 'Este link não é mais válido%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('T3 o botão para os avisos daquela clínica',
    NOT (SELECT recebe_retorno FROM public.clinica_clientes
          WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cliA')));
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.definir_recebe_retorno(pg_temp.id('c1'), pg_temp.id('cliA'), true);
RESET ROLE;
SELECT pg_temp.ok('T4 a clínica marca de volta',
    (SELECT recebe_retorno FROM public.clinica_clientes
      WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cliA')));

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
