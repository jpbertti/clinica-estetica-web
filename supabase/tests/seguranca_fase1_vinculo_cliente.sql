-- ============================================================================
-- Fase 1, item 1.1 (Banca 28/11, hacker 1): vínculo de cliente com a clínica
-- ----------------------------------------------------------------------------
-- A equipe de qualquer clínica agendava qualquer pessoa da plataforma. O
-- agendamento criava o "vínculo" e, a partir dele, a equipe lia o e-mail e o
-- telefone da vítima e mandava mensagens em nome da clínica.
--
-- Agora o vínculo fica em clinica_clientes e só nasce:
--   * quando a própria cliente agenda, compra pacote ou entra na lista de espera;
--   * quando a clínica cadastra a cliente (cadastrar_cliente_clinica);
--   * quando a cliente aceita o pedido da clínica (solicitar_vinculo_cliente +
--     responder_vinculo_clinica).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_fase1_vinculo_cliente.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT, UPDATE ON _ctx TO authenticated;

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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; ar UUID; p1 UUID; s1 UUID; s2 UUID; v1 UUID;
    vit  UUID := '00000000-0000-4000-a000-0000000011a1';  -- cliente só da renova
    cli1 UUID := '00000000-0000-4000-a000-0000000011a2';  -- cliente só da bella
    nova UUID := '00000000-0000-4000-a000-0000000011a3';  -- cliente sem clínica
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO ar FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR ar IS NULL OR p1 IS NULL OR v1 IS NULL
       OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', vit, 'authenticated', 'authenticated',
            'vitima.vinculo@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Vítima Vínculo"}'),
           ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'cli1.vinculo@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Bella"}'),
           ('00000000-0000-0000-0000-000000000000', nova, 'authenticated', 'authenticated',
            'nova.vinculo@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Nova"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (vit,  'Vítima Vínculo', 'vitima.vinculo@seguranca.test', '11955551101', 'cliente'),
           (cli1, 'Cliente Bella',  'cli1.vinculo@seguranca.test',   '11955551102', 'cliente'),
           (nova, 'Cliente Nova',   'nova.vinculo@seguranca.test',   '11955551103', 'cliente')
    ON CONFLICT (id) DO UPDATE SET nome_completo = EXCLUDED.nome_completo, email = EXCLUDED.email,
                                   telefone = EXCLUDED.telefone, tipo = 'cliente';

    -- A vítima é cliente da renova; cli1 é cliente da bella (dados do servidor).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, vit,  v1, s2, timestamptz '2032-04-01 09:00:00-03', 100, 'confirmado'),
           (c1, cli1, p1, s1, timestamptz '2032-04-01 10:00:00-03', 100, 'confirmado');

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('ar', ar), ('p1', p1), ('v1', v1),
                            ('s1', s1), ('s2', s2), ('vit', vit), ('cli1', cli1), ('nova', nova);
END $$;

-- ---------------------------------------------------------------------------
-- A. O ataque: admin da bella tenta se ligar à cliente da renova
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id('c1'), pg_temp.id('vit'), pg_temp.id('p1'), pg_temp.id('s1'),
                timestamptz '2032-04-02 09:00:00-03', 'pendente');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A1 equipe não agenda cliente sem vínculo com a clínica', v_ok);

    v_ok := false;
    BEGIN
        INSERT INTO public.lista_espera (clinica_id, cliente_id, servico_id)
        VALUES (pg_temp.id('c1'), pg_temp.id('vit'), pg_temp.id('s1'));
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A2 equipe não põe na lista de espera cliente sem vínculo', v_ok);

    v_ok := false;
    BEGIN
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais)
        VALUES (pg_temp.id('c1'), pg_temp.id('vit'), 100, 5);
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A3 equipe não vende pacote para cliente sem vínculo', v_ok);

    v_ok := false;
    BEGIN
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (pg_temp.id('c1'), pg_temp.id('vit'), 'cadastro_clinica');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A4 equipe não grava vínculo direto na tabela', v_ok);
END $$;

SELECT pg_temp.ok('A5 equipe não lê o perfil da cliente sem vínculo',
                  NOT EXISTS (SELECT 1 FROM public.perfis WHERE id = pg_temp.id('vit')));
SELECT pg_temp.ok('A6 fn_cliente_da_clinica diz que não é cliente',
                  NOT public.fn_cliente_da_clinica(pg_temp.id('c1'), pg_temp.id('vit')));
SELECT pg_temp.ok('A7 busca exata devolve a cliente como não vinculada e sem o outro contato',
                  b.vinculado = false AND b.telefone IS NULL AND b.avatar_url IS NULL,
                  format('vinculado=%s telefone=%s', b.vinculado, b.telefone))
  FROM public.buscar_clientes(pg_temp.id('c1'), 'vitima.vinculo@seguranca.test') b;
SELECT pg_temp.ok('A8 cliente da própria clínica aparece como vinculada',
                  b.vinculado AND b.telefone = '11955551102')
  FROM public.buscar_clientes(pg_temp.id('c1'), 'Cliente Bella') b;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- B. Pedido de vínculo: a clínica pede, a cliente aceita
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx VALUES ('conv1', public.solicitar_vinculo_cliente(pg_temp.id('c1'), pg_temp.id('vit')));
SELECT pg_temp.ok('B1 pedir de novo devolve o mesmo pedido pendente',
                  public.solicitar_vinculo_cliente(pg_temp.id('c1'), pg_temp.id('vit')) = pg_temp.id('conv1'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id('c1'), pg_temp.id('vit'), pg_temp.id('p1'), pg_temp.id('s1'),
                timestamptz '2032-04-02 10:00:00-03', 'pendente');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B2 com o pedido ainda pendente, a equipe não agenda', v_ok);

    v_ok := false;
    BEGIN
        PERFORM public.responder_vinculo_clinica(pg_temp.id('conv1'), true);
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B3 a equipe não aceita o pedido no lugar da cliente', v_ok);

    v_ok := false;
    BEGIN
        PERFORM public.solicitar_vinculo_cliente(pg_temp.id('c1'), pg_temp.id('v1'));
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B4 só se pede vínculo de quem é cliente', v_ok);

    v_ok := false;
    BEGIN
        PERFORM public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1'));
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B5 só a equipe da clínica pede vínculo em nome dela', v_ok);
END $$;
RESET ROLE;

SELECT pg_temp.ok('B6 a cliente recebe um aviso do pedido',
                  EXISTS (SELECT 1 FROM public.notificacoes
                           WHERE user_id = pg_temp.id('vit') AND clinica_id = pg_temp.id('c1')
                             AND tipo = 'vinculo_clinica'
                             AND metadata->>'convite_id' = pg_temp.id('conv1')::text));

-- Outra cliente não responde pela vítima.
SELECT pg_temp.como(pg_temp.id('cli1'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        PERFORM public.responder_vinculo_clinica(pg_temp.id('conv1'), true);
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B7 outra cliente não aceita o pedido da vítima', v_ok);
END $$;
RESET ROLE;

-- A vítima vê o pedido e aceita.
SELECT pg_temp.como(pg_temp.id('vit'));
SELECT pg_temp.ok('B8 a cliente vê o próprio pedido pendente, com o nome da clínica',
                  EXISTS (SELECT 1 FROM public.meus_pedidos_vinculo() p
                           WHERE p.id = pg_temp.id('conv1') AND p.clinica_nome IS NOT NULL));
SELECT public.responder_vinculo_clinica(pg_temp.id('conv1'), true);
RESET ROLE;

SELECT pg_temp.ok('B9 aceitar cria o vínculo com origem "convite"',
                  EXISTS (SELECT 1 FROM public.clinica_clientes
                           WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('vit')
                             AND origem = 'convite'));

SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
VALUES (pg_temp.id('c1'), pg_temp.id('vit'), pg_temp.id('p1'), pg_temp.id('s1'),
        timestamptz '2032-04-03 09:00:00-03', 'pendente');
SELECT pg_temp.ok('B10 depois do aceite a equipe agenda e lê o perfil',
                  EXISTS (SELECT 1 FROM public.perfis WHERE id = pg_temp.id('vit')));
RESET ROLE;

-- ---------------------------------------------------------------------------
-- C. Recusa
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('ar'));
INSERT INTO _ctx VALUES ('conv2', public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1')));
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT public.responder_vinculo_clinica(pg_temp.id('conv2'), false);
RESET ROLE;
SELECT pg_temp.ok('C1 recusar não cria vínculo',
                  NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                               WHERE clinica_id = pg_temp.id('c2') AND cliente_id = pg_temp.id('cli1')));
SELECT pg_temp.ok('C2 o pedido fica como recusado',
                  status = 'recusado', status)
  FROM public.clinica_cliente_pedidos WHERE id = pg_temp.id('conv2');
SELECT pg_temp.como(pg_temp.id('ar'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id('c2'), pg_temp.id('cli1'), pg_temp.id('v1'), pg_temp.id('s2'),
                timestamptz '2032-04-04 09:00:00-03', 'pendente');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('C3 depois da recusa a equipe continua sem agendar', v_ok);
END $$;
RESET ROLE;

-- Regra de 06/12/2026: a clínica pode pedir até 3 vezes. Depois da 3ª recusa
-- em 30 dias, só pede de novo quando a mais antiga delas fizer 30 dias.
SELECT pg_temp.como(pg_temp.id('ar'));
INSERT INTO _ctx VALUES ('conv3', public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1')));
RESET ROLE;
SELECT pg_temp.ok('C4 depois de 1 recusa a clínica pode pedir de novo', pg_temp.id('conv3') IS NOT NULL);
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT public.responder_vinculo_clinica(pg_temp.id('conv3'), false);
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('ar'));
INSERT INTO _ctx VALUES ('conv4', public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1')));
RESET ROLE;
SELECT pg_temp.ok('C5 depois de 2 recusas ainda pode pedir (3º pedido)', pg_temp.id('conv4') IS NOT NULL);
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT public.responder_vinculo_clinica(pg_temp.id('conv4'), false);
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('ar'));
DO $$
DECLARE v_msg TEXT;
BEGIN
    BEGIN
        PERFORM public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1'));
    EXCEPTION WHEN OTHERS THEN v_msg := SQLERRM;
    END;
    PERFORM pg_temp.ok('C6 depois de 3 recusas o 4º pedido é barrado, com a data de liberação',
                       v_msg LIKE '%3 pedidos%' AND v_msg ~ '[0-9]{2}/[0-9]{2}', v_msg);
END $$;
RESET ROLE;
-- A recusa mais antiga passa de 30 dias: libera de novo.
UPDATE public.clinica_cliente_pedidos SET respondido_em = now() - interval '31 days'
 WHERE id = pg_temp.id('conv2');
SELECT pg_temp.como(pg_temp.id('ar'));
DO $$
DECLARE v_ok BOOLEAN := true; v_msg TEXT;
BEGIN
    BEGIN
        PERFORM public.solicitar_vinculo_cliente(pg_temp.id('c2'), pg_temp.id('cli1'));
    EXCEPTION WHEN OTHERS THEN v_ok := false; v_msg := SQLERRM;
    END;
    PERFORM pg_temp.ok('C7 quando a recusa mais antiga faz 30 dias, pode pedir de novo', v_ok, v_msg);
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- D. Caminhos legítimos que continuam funcionando
-- ---------------------------------------------------------------------------
-- A cliente marca sozinha numa clínica nova: o vínculo nasce.
SELECT pg_temp.como(pg_temp.id('nova'));
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
VALUES (pg_temp.id('c1'), pg_temp.id('nova'), pg_temp.id('p1'), pg_temp.id('s1'),
        timestamptz '2032-04-05 09:00:00-03', 'pendente');
RESET ROLE;
SELECT pg_temp.ok('D1 a cliente que agenda sozinha fica vinculada (origem "proprio")',
                  EXISTS (SELECT 1 FROM public.clinica_clientes
                           WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('nova')
                             AND origem = 'proprio'));

-- A clínica cadastra uma cliente nova: o vínculo nasce.
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx VALUES ('cad', public.cadastrar_cliente_clinica(
    pg_temp.id('c1'), 'cadastrada.vinculo@seguranca.test', 'SenhaForte123', 'Cliente Cadastrada',
    '11955551104', NULL, NULL));
RESET ROLE;
SELECT pg_temp.ok('D2 cliente cadastrada pela clínica fica vinculada (origem "cadastro_clinica")',
                  EXISTS (SELECT 1 FROM public.clinica_clientes
                           WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cad')
                             AND origem = 'cadastro_clinica'));
SELECT pg_temp.ok('D3 cliente cadastrada nasce com tipo cliente',
                  tipo = 'cliente', tipo)
  FROM public.perfis WHERE id = pg_temp.id('cad');

-- Dados antigos: o cliente com agendamento anterior continua vinculado.
SELECT pg_temp.ok('D4 agendamento gravado pelo servidor mantém o vínculo',
                  EXISTS (SELECT 1 FROM public.clinica_clientes
                           WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli1')));

-- A lista de clientes da clínica inclui a cadastrada (ainda sem agendamento).
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D5 a lista de clientes inclui quem a clínica cadastrou e ainda não agendou',
                  EXISTS (SELECT 1 FROM public.listar_clientes_clinica(pg_temp.id('c1')) l
                           WHERE l.id = pg_temp.id('cad')));
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('ar'));
SELECT pg_temp.ok('D6 a lista de clientes não inclui cliente de outra clínica',
                  NOT EXISTS (SELECT 1 FROM public.listar_clientes_clinica(pg_temp.id('c2')) l
                               WHERE l.id IN (pg_temp.id('nova'), pg_temp.id('cad'))));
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
