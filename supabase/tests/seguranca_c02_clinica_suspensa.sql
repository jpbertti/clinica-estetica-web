-- ============================================================================
-- Segurança C02 (parte 2): clínica suspensa
-- ----------------------------------------------------------------------------
-- Clínica suspensa (clinicas.ativo = false: teste grátis vencido, inadimplente
-- depois do prazo ou cancelada no fim do ciclo) seguia funcionando pela API:
-- a equipe cadastrava e alterava tudo e o cliente marcava horário.
--
-- Regra combinada: enquanto suspensa, todos consultam, mas ninguém cria nem
-- altera nada pelo app. Ficam liberados: cancelar (o cliente desmarca), a
-- exclusão de conta do cliente (LGPD), marcar notificação como lida, o
-- pagamento da assinatura (servidor), a rotina do banco e o super admin.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c02_clinica_suspensa.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, service_role, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, service_role, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, service_role, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
-- Como as Edge Functions (service role, sem usuário).
CREATE FUNCTION pg_temp.como_servico() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SELECT set_config('role', 'service_role', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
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
-- Bloqueado pela suspensão (e não por outro motivo).
CREATE FUNCTION pg_temp.barrado(p_erro TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
    SELECT p_erro ILIKE '%suspens%';
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID; prod UUID;
    ag_cli UUID; ag_lgpd UUID; ag_equipe UUID; noti UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000002b1';
    cli2 UUID := '00000000-0000-4000-a000-0000000002b2';
    sup  UUID := '00000000-0000-4000-a000-0000000002b3';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c02s@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C02S"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.c02s@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente2 C02S"}'),
           ('00000000-0000-0000-0000-000000000000', sup, 'authenticated', 'authenticated',
            'super.c02s@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Super C02S"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli,  'Cliente C02S',  'cliente.c02s@seguranca.test',  '11955550021', 'cliente'),
           (cli2, 'Cliente2 C02S', 'cliente2.c02s@seguranca.test', '11955550022', 'cliente'),
           (sup,  'Super C02S',    'super.c02s@seguranca.test',    '11955550023', 'super_admin')
    ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo;

    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, estoque_minimo)
    VALUES (c1, 'Produto C02S', 50, 5, 0) RETURNING id INTO prod;

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-06-01 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag_cli;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli2, p1, s1, timestamptz '2033-06-02 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag_lgpd;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2033-06-03 09:00:00-03', 200, 'pendente') RETURNING id INTO ag_equipe;

    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem)
    VALUES (a1, c1, 'Aviso C02S', 'Teste') RETURNING id INTO noti;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('s1', s1), ('cli', cli), ('cli2', cli2),
                            ('sup', sup), ('prod', prod), ('ag_cli', ag_cli), ('ag_lgpd', ag_lgpd),
                            ('ag_equipe', ag_equipe), ('noti', noti);
END $$;

-- ---------------------------------------------------------------------------
-- Clínica ativa: tudo normal
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A1 clínica ativa: admin cria categoria',
                  pg_temp.chamar(format('INSERT INTO public.categorias (clinica_id, nome) VALUES (%L, %L)',
                                        pg_temp.id('c1'), 'Cat C02S ativa')) IS NULL,
                  pg_temp.chamar('SELECT 1'));
RESET ROLE;

-- Suspende (como a rotina fn_processar_assinaturas_vencidas faria).
UPDATE public.clinicas SET ativo = false WHERE id = pg_temp.id('c1');

-- ---------------------------------------------------------------------------
-- Suspensa: equipe consulta, mas não cria nem altera
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('L1 admin ainda vê os agendamentos',
                  (SELECT count(*) FROM public.agendamentos WHERE clinica_id = pg_temp.id('c1')) > 0);
SELECT pg_temp.ok('L2 admin ainda vê a assinatura',
                  EXISTS (SELECT 1 FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('c1')));

DO $$
DECLARE e TEXT;
BEGIN
    e := pg_temp.chamar(format('INSERT INTO public.categorias (clinica_id, nome) VALUES (%L, %L)',
                               pg_temp.id('c1'), 'Cat C02S suspensa'));
    PERFORM pg_temp.ok('B1 admin não cria categoria', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('UPDATE public.servicos SET nome = nome || %L WHERE id = %L',
                               ' X', pg_temp.id('s1')));
    PERFORM pg_temp.ok('B2 admin não altera serviço', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('DELETE FROM public.produtos WHERE id = %L', pg_temp.id('prod')));
    PERFORM pg_temp.ok('B3 admin não exclui produto', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
                                VALUES (%L, %L, %L, %L, %L, 200, %L)',
                               pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
                               '2033-06-10 09:00:00-03', 'pendente'));
    PERFORM pg_temp.ok('B4 admin não agenda', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('SELECT public.update_clinic_address(%L, %L, %L, %L)',
                               pg_temp.id('c1'), 'Rua C02S, 1', 'São Paulo', 'SP'));
    PERFORM pg_temp.ok('B5 admin não altera o endereço da clínica (RPC)', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('UPDATE public.notificacoes SET is_lida = true WHERE id = %L', pg_temp.id('noti')));
    PERFORM pg_temp.ok('N1 admin marca notificação como lida', e IS NULL, e);
END $$;
RESET ROLE;

SELECT pg_temp.ok('B6 nada mudou na clínica suspensa',
                  NOT EXISTS (SELECT 1 FROM public.categorias WHERE nome = 'Cat C02S suspensa')
                  AND EXISTS (SELECT 1 FROM public.produtos WHERE id = pg_temp.id('prod'))
                  AND (SELECT endereco FROM public.clinicas WHERE id = pg_temp.id('c1')) IS DISTINCT FROM 'Rua C02S, 1');
SELECT pg_temp.ok('N2 notificação ficou lida',
                  (SELECT is_lida FROM public.notificacoes WHERE id = pg_temp.id('noti')));

SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE e TEXT;
BEGIN
    e := pg_temp.chamar(format('UPDATE public.agendamentos SET observacoes = %L WHERE id = %L',
                               'obs C02S', pg_temp.id('ag_equipe')));
    PERFORM pg_temp.ok('B7 profissional não altera agendamento', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('UPDATE public.agendamentos SET status = %L WHERE id = %L',
                               'cancelado', pg_temp.id('ag_equipe')));
    PERFORM pg_temp.ok('C1 profissional cancela agendamento', e IS NULL, e);
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Suspensa: cliente não marca nada novo, mas cancela e exclui a conta
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
DO $$
DECLARE e TEXT;
BEGIN
    e := pg_temp.chamar(format('INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
                                VALUES (%L, %L, %L, %L, %L, 200, %L)',
                               pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
                               '2033-06-11 09:00:00-03', 'pendente'));
    PERFORM pg_temp.ok('B8 cliente não marca horário', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('INSERT INTO public.lista_espera (clinica_id, cliente_id, servico_id) VALUES (%L, %L, %L)',
                               pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('s1')));
    PERFORM pg_temp.ok('B9 cliente não entra na lista de espera', pg_temp.barrado(e), e);

    e := pg_temp.chamar(format('SELECT public.cliente_cancelar_agendamento(%L)', pg_temp.id('ag_cli')));
    PERFORM pg_temp.ok('C2 cliente cancela o próprio horário', e IS NULL, e);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C3 cliente exclui a própria conta (LGPD)',
                  pg_temp.chamar('SELECT public.excluir_meus_dados()') IS NULL,
                  pg_temp.chamar('SELECT 1'));
RESET ROLE;

SELECT pg_temp.ok('C4 cancelamentos gravados',
                  (SELECT status FROM public.agendamentos WHERE id = pg_temp.id('ag_cli')) = 'cancelado'
                  AND (SELECT status FROM public.agendamentos WHERE id = pg_temp.id('ag_lgpd')) = 'cancelado'
                  AND (SELECT status FROM public.agendamentos WHERE id = pg_temp.id('ag_equipe')) = 'cancelado'
                  AND (SELECT observacoes FROM public.agendamentos WHERE id = pg_temp.id('ag_equipe')) IS DISTINCT FROM 'obs C02S');

-- ---------------------------------------------------------------------------
-- Suspensa: super admin e servidor seguem
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('sup'));
SELECT pg_temp.ok('S1 super admin cria categoria na clínica suspensa',
                  pg_temp.chamar(format('INSERT INTO public.categorias (clinica_id, nome) VALUES (%L, %L)',
                                        pg_temp.id('c1'), 'Cat C02S super')) IS NULL);
RESET ROLE;

-- O pagamento da assinatura (subscription-create) reativa pelo servidor.
SELECT pg_temp.como_servico();
SELECT pg_temp.ok('S2 servidor reativa a clínica depois do pagamento',
                  pg_temp.chamar(format('UPDATE public.clinicas SET ativo = true WHERE id = %L', pg_temp.id('c1'))) IS NULL);
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('S3 reativada: admin volta a cadastrar',
                  pg_temp.chamar(format('INSERT INTO public.categorias (clinica_id, nome) VALUES (%L, %L)',
                                        pg_temp.id('c1'), 'Cat C02S reativada')) IS NULL);
RESET ROLE;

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
