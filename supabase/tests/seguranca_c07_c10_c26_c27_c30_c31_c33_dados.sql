-- ============================================================================
-- Segurança C07, C10, C26, C27, C30, C31 e C33: regras do banco
-- ----------------------------------------------------------------------------
-- C07: fn_cliente_da_clinica respondia para qualquer clínica e cliente, então
--      a equipe da clínica A descobria se uma pessoa é cliente da clínica B.
-- C10: registrar_consentimento (anônimo) gravava aceite, inclusive com cara de
--      "exclusao_conta", no nome de qualquer e-mail cadastrado.
-- C26: qualquer membro criava, editava e apagava o feed de atividades
--      (auditoria) da clínica direto pela API.
-- C27: qualquer membro gravava uma NFS-e já "emitida", com número e PDF à
--      escolha.
-- C30: a busca exata por e-mail ou telefone devolvia o contato completo de
--      cliente de outra clínica (telefone de quem buscou por e-mail e vice-versa).
-- C31: a avaliação podia citar qualquer profissional e não exigia atendimento
--      concluído.
-- C33: o cliente marcava horário em dia bloqueado pela clínica ou no passado.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c07_c10_c26_c27_c30_c31_c33_dados.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, service_role, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, service_role, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, service_role, anon;
CREATE TEMP TABLE _txt (k TEXT PRIMARY KEY, v TEXT);
GRANT SELECT ON _txt TO authenticated, service_role, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.como_anon() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.txt(p TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT v FROM _txt WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda um comando e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
-- Linhas afetadas por um comando (-1 se deu erro).
CREATE FUNCTION pg_temp.linhas(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; a2 UUID; p1 UUID; p2 UUID; s1 UUID; s2 UUID;
    ag_conc UUID; ag_pend UUID; ag_r UUID; ativ UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000003c1';  -- cliente da bella
    clir UUID := '00000000-0000-4000-a000-0000000003c2';  -- cliente só da renova
    novo UUID := '00000000-0000-4000-a000-0000000003c3';  -- conta recém-criada
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR a2 IS NULL OR p1 IS NULL OR p2 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c3x@seguranca.test', '', now(), now() - interval '90 days', now(), '{}', '{}'),
           ('00000000-0000-0000-0000-000000000000', clir, 'authenticated', 'authenticated',
            'renova.c3x@seguranca.test', '', now(), now() - interval '90 days', now(), '{}', '{}'),
           ('00000000-0000-0000-0000-000000000000', novo, 'authenticated', 'authenticated',
            'novo.c3x@seguranca.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli,  'Cliente C3X', 'cliente.c3x@seguranca.test', '11955553001', 'cliente'),
           (clir, 'Renova C3X',  'renova.c3x@seguranca.test',  '11955553002', 'cliente'),
           (novo, 'Novo C3X',    'novo.c3x@seguranca.test',    '11955553003', 'cliente')
    ON CONFLICT (id) DO UPDATE SET nome_completo = EXCLUDED.nome_completo, tipo = EXCLUDED.tipo,
        email = EXCLUDED.email, telefone = EXCLUDED.telefone;

    -- Pago: a NFS-e só sai depois do pagamento (item 5.2).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status,
                                     pago, valor_pago, data_pagamento, criado_em)
    VALUES (c1, cli, p1, s1, timestamptz '2025-03-03 09:00:00-03', 100, 'concluido',
            true, 100, timestamptz '2025-03-03 10:00:00-03', timestamptz '2025-03-01 09:00:00-03')
    RETURNING id INTO ag_conc;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-08-01 09:00:00-03', 100, 'pendente') RETURNING id INTO ag_pend;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, clir, p2, s2, timestamptz '2033-08-02 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag_r;

    -- Dia todo bloqueado na agenda do profissional.
    INSERT INTO public.bloqueios_agenda (clinica_id, profissional_id, data, dia_todo, motivo)
    VALUES (c1, p1, date '2033-08-10', true, 'Bloqueio C33');

    -- Linha de auditoria "real" (como os triggers gravam).
    INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, user_id)
    VALUES (c1, 'edicao', 'Auditoria C26', 'registro real', a1) RETURNING id INTO ativ;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('a2', a2), ('p1', p1), ('p2', p2),
                            ('s1', s1), ('cli', cli), ('clir', clir), ('novo', novo),
                            ('ag_conc', ag_conc), ('ag_pend', ag_pend), ('ag_r', ag_r), ('ativ', ativ);
    -- No CI o seed acabou de rodar: a conta do admin precisa parecer antiga.
    UPDATE auth.users SET created_at = now() - interval '90 days' WHERE id = a1;
    -- E-mail do admin fica só aqui (não aparece no resultado).
    INSERT INTO _txt SELECT 'email_a1', email FROM public.perfis WHERE id = a1;
END $$;

-- ===========================================================================
-- C07: fn_cliente_da_clinica só para quem tem relação
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V1 equipe da bella não descobre que a pessoa é cliente da renova',
    public.fn_cliente_da_clinica(pg_temp.id('c2'), pg_temp.id('clir')) IS NOT TRUE);
SELECT pg_temp.ok('V2 equipe da bella vê o próprio cliente',
    public.fn_cliente_da_clinica(pg_temp.id('c1'), pg_temp.id('cli')) IS TRUE);
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('V3 equipe da renova vê o próprio cliente',
    public.fn_cliente_da_clinica(pg_temp.id('c2'), pg_temp.id('clir')) IS TRUE);
SELECT pg_temp.como(pg_temp.id('clir'));
SELECT pg_temp.ok('V4 cliente confere o próprio vínculo',
    public.fn_cliente_da_clinica(pg_temp.id('c2')) IS TRUE);
SELECT pg_temp.ok('V5 cliente não pergunta sobre outra pessoa',
    public.fn_cliente_da_clinica(pg_temp.id('c1'), pg_temp.id('cli')) IS NOT TRUE);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- ===========================================================================
-- C30: busca exata não entrega o outro contato
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B1 busca por e-mail acha cliente de outra clínica sem o telefone',
    r.id = pg_temp.id('clir') AND r.telefone IS NULL AND r.avatar_url IS NULL,
    format('achou=%s telefone_nulo=%s', r.id IS NOT NULL, r.telefone IS NULL))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), 'renova.c3x@seguranca.test')) r ON true;
SELECT pg_temp.ok('B2 busca por telefone acha cliente de outra clínica sem o e-mail',
    r.id = pg_temp.id('clir') AND r.email IS NULL,
    format('achou=%s email_nulo=%s', r.id IS NOT NULL, r.email IS NULL))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), '(11) 95555-3002')) r ON true;
SELECT pg_temp.ok('B3 cliente da própria clínica vem com e-mail e telefone',
    r.email IS NOT NULL AND r.telefone IS NOT NULL,
    format('achou=%s', r.id IS NOT NULL))
  FROM (SELECT NULL) x LEFT JOIN LATERAL (
        SELECT * FROM public.buscar_clientes(pg_temp.id('c1'), 'Cliente C3X')) r ON true;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- ===========================================================================
-- C10: aceite LGPD só da própria conta recém-criada
-- ===========================================================================
SELECT pg_temp.como_anon();
SELECT pg_temp.chamar(format(
    'SELECT public.registrar_consentimento(%L, %L, %L, %L, NULL)',
    pg_temp.txt('email_a1'), 'exclusao_conta', 'v1', 'forjado'));
SELECT pg_temp.chamar(format(
    'SELECT public.registrar_consentimento(%L, %L, %L, %L, NULL)',
    pg_temp.txt('email_a1'), 'privacidade_termos', '2026-06-04', 'cadastro_cliente'));
-- Auditoria 12/12 (V7): sem login, nem a conta recém-criada (oráculo de e-mail).
SELECT pg_temp.chamar(format(
    'SELECT public.registrar_consentimento(%L, %L, %L, %L, NULL)',
    'novo.c3x@seguranca.test', 'privacidade_termos', '2026-06-04', 'cadastro_cliente'));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('L0 anônimo não grava aceite nem da conta recém-criada',
    NOT EXISTS (SELECT 1 FROM public.consentimentos
                 WHERE user_id = pg_temp.id('novo') AND documento = 'privacidade_termos'));
-- O cadastro grava logado, logo depois de criar a conta.
SELECT pg_temp.como(pg_temp.id('novo'));
SELECT pg_temp.chamar(format(
    'SELECT public.registrar_consentimento(%L, %L, %L, %L, NULL)',
    'novo.c3x@seguranca.test', 'privacidade_termos', '2026-06-04', 'cadastro_cliente'));
SELECT pg_temp.chamar(format(
    'SELECT public.registrar_consentimento(%L, %L, %L, %L, NULL)',
    'novo.c3x@seguranca.test', 'privacidade_termos', '2026-06-04', 'cadastro_cliente'));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('L1 anônimo não grava "exclusao_conta" no nome de outra pessoa',
    NOT EXISTS (SELECT 1 FROM public.consentimentos
                 WHERE user_id = pg_temp.id('a1') AND documento = 'exclusao_conta' AND contexto = 'forjado'));
SELECT pg_temp.ok('L2 anônimo não grava aceite para conta antiga de outra pessoa',
    NOT EXISTS (SELECT 1 FROM public.consentimentos
                 WHERE user_id = pg_temp.id('a1') AND aceito_em >= now() AND documento = 'privacidade_termos'));
SELECT pg_temp.ok('L3 a conta logada registra o aceite do cadastro',
    EXISTS (SELECT 1 FROM public.consentimentos
             WHERE user_id = pg_temp.id('novo') AND documento = 'privacidade_termos'));
SELECT pg_temp.ok('L4 aceite repetido não duplica',
    (SELECT count(*) FROM public.consentimentos
      WHERE user_id = pg_temp.id('novo') AND documento = 'privacidade_termos') = 1,
    (SELECT count(*)::text FROM public.consentimentos
      WHERE user_id = pg_temp.id('novo') AND documento = 'privacidade_termos'));

-- ===========================================================================
-- C26: feed de atividades só para leitura (e marcar como lida)
-- ===========================================================================
-- Emitir nota pede a permissão financeiro (P-30 da auditoria de dezembro).
UPDATE public.profissional_clinicas SET permissoes = COALESCE(permissoes, '{}') || '{"financeiro": true}'
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('F1 profissional não cria atividade em nome do admin',
    pg_temp.chamar(format(
        'INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, user_id) VALUES (%L, %L, %L, %L, %L)',
        pg_temp.id('c1'), 'edicao', 'Forjado C26', 'admin removeu cliente', pg_temp.id('a1'))) IS NOT NULL);
SELECT pg_temp.ok('F2 profissional não apaga o feed',
    pg_temp.linhas(format('DELETE FROM public.dashboard_atividades WHERE clinica_id = %L', pg_temp.id('c1'))) <= 0);
SELECT pg_temp.ok('F3 profissional não reescreve uma atividade',
    pg_temp.linhas(format('UPDATE public.dashboard_atividades SET titulo = %L WHERE id = %L',
        'Reescrito C26', pg_temp.id('ativ'))) <= 0);
SELECT pg_temp.ok('F4 membro ainda marca a atividade como lida',
    pg_temp.linhas(format('UPDATE public.dashboard_atividades SET is_lida = true WHERE id = %L', pg_temp.id('ativ'))) = 1);
SELECT pg_temp.ok('F5 registrar_atividade (pelo servidor) segue funcionando',
    pg_temp.chamar(format('SELECT public.registrar_atividade(%L, %L, %L, %L)',
        pg_temp.id('c1'), 'teste', 'Atividade C26', 'ok')) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('F6 nem o admin apaga a auditoria',
    pg_temp.linhas(format('DELETE FROM public.dashboard_atividades WHERE id = %L', pg_temp.id('ativ'))) <= 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('F7 a linha de auditoria segue intacta',
    EXISTS (SELECT 1 FROM public.dashboard_atividades
             WHERE id = pg_temp.id('ativ') AND titulo = 'Auditoria C26' AND user_id = pg_temp.id('a1')));
SELECT pg_temp.ok('F8 a atividade registrada pelo servidor ficou em nome de quem chamou',
    EXISTS (SELECT 1 FROM public.dashboard_atividades
             WHERE titulo = 'Atividade C26' AND user_id = pg_temp.id('p1')));

-- ===========================================================================
-- C27: NFS-e nova sempre começa pendente
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.chamar(format(
    'INSERT INTO public.nfse_notas (clinica_id, agendamento_id, status, numero, url_pdf, valor, criado_por) VALUES (%L, %L, %L, %L, %L, 1, %L)',
    pg_temp.id('c1'), pg_temp.id('ag_conc'), 'emitida', '000123', 'https://example.invalid/nota.pdf', pg_temp.id('a1')));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('N1 profissional não grava NFS-e já emitida com número e PDF',
    NOT EXISTS (SELECT 1 FROM public.nfse_notas
                 WHERE agendamento_id = pg_temp.id('ag_conc')
                   AND (status = 'emitida' OR numero IS NOT NULL OR url_pdf IS NOT NULL)));
SELECT pg_temp.ok('N2 a nota fica pendente e em nome de quem criou',
    EXISTS (SELECT 1 FROM public.nfse_notas
             WHERE agendamento_id = pg_temp.id('ag_conc') AND status = 'pendente'
               AND criado_por = pg_temp.id('p1')));

-- ===========================================================================
-- C31: avaliação presa ao atendimento concluído
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.chamar(format(
    'INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota) VALUES (%L, %L, %L, %L, 1)',
    pg_temp.id('ag_conc'), pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p2')));
SELECT pg_temp.ok('A1 avaliação de atendimento não concluído é recusada',
    pg_temp.chamar(format(
        'INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota) VALUES (%L, %L, %L, %L, 5)',
        pg_temp.id('ag_pend'), pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'))) IS NOT NULL);
SELECT pg_temp.ok('A2 mudar a avaliação para outro profissional não pega',
    pg_temp.chamar(format('UPDATE public.avaliacoes SET profissional_id = %L WHERE agendamento_id = %L',
        pg_temp.id('p2'), pg_temp.id('ag_conc'))) IS NOT NULL
    OR NOT EXISTS (SELECT 1 FROM public.avaliacoes
                    WHERE agendamento_id = pg_temp.id('ag_conc') AND profissional_id = pg_temp.id('p2')));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('A3 a avaliação fica com o profissional que atendeu',
    EXISTS (SELECT 1 FROM public.avaliacoes
             WHERE agendamento_id = pg_temp.id('ag_conc') AND profissional_id = pg_temp.id('p1')),
    (SELECT CASE WHEN profissional_id = pg_temp.id('p2') THEN 'ficou com o da renova' ELSE 'outro' END
       FROM public.avaliacoes WHERE agendamento_id = pg_temp.id('ag_conc')));

-- ===========================================================================
-- C33: cliente não marca em dia bloqueado nem no passado
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('H1 cliente não marca em dia bloqueado',
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total) VALUES (%L, %L, %L, %L, %L, 100)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2033-08-10 10:00:00-03')) IS NOT NULL);
-- chk_data_hora_futura compara com criado_em, que o cliente pode mandar antigo.
SELECT pg_temp.ok('H2 cliente não marca no passado (nem mandando criado_em antigo)',
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, criado_em) VALUES (%L, %L, %L, %L, %L, 100, %L)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2024-01-10 10:00:00-03', '2024-01-01 10:00:00-03')) IS NOT NULL);
SELECT pg_temp.ok('H3 cliente marca normalmente em dia livre',
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total) VALUES (%L, %L, %L, %L, %L, 100)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2033-08-11 10:00:00-03')) IS NULL,
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total) VALUES (%L, %L, %L, %L, %L, 100)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2033-08-12 10:00:00-03')));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('H4 a equipe ainda encaixa atendimento em dia bloqueado',
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total) VALUES (%L, %L, %L, %L, %L, 100)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2033-08-10 15:00:00-03')) IS NULL,
    pg_temp.chamar(format(
        'INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total) VALUES (%L, %L, %L, %L, %L, 100)',
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'), '2033-08-10 17:00:00-03')));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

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
