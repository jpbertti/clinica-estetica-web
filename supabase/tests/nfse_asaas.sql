-- ============================================================================
-- Fase 5, item 5.2: NFS-e emitida pelo Asaas
-- ----------------------------------------------------------------------------
-- A nota que o app cria nasce pendente, só depois do pagamento, com o valor
-- pago e o cliente do próprio atendimento (não os enviados pela tela). Cada
-- atendimento tem no máximo uma nota viva; a que deu erro ou foi cancelada
-- libera outra. O número do Asaas (externo_id) é único e só a Edge Function
-- grava (o app não).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/nfse_asaas.sql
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
GRANT SELECT, INSERT ON _ctx TO authenticated;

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
-- Roda o SQL e devolve a mensagem do erro (NULL quando deu certo).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.nova_nota(p_ag UUID, p_clinica UUID DEFAULT NULL) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.chamar(format(
        'INSERT INTO public.nfse_notas (clinica_id, agendamento_id, cliente_id, descricao, valor, externo_id, url_xml)
         VALUES (%L, %L, %L, %L, 1, %L, %L)',
        COALESCE(p_clinica, pg_temp.id('c1')), p_ag, pg_temp.id('outro'), 'Limpeza de pele',
        'inv_falso', 'https://example.invalid/nota.xml'));
$$;
CREATE FUNCTION pg_temp.ativas(p_ag UUID) RETURNS INT LANGUAGE sql AS $$
    SELECT count(*)::int FROM public.nfse_notas
     WHERE agendamento_id = p_ag AND status NOT IN ('erro', 'cancelada');
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; s1 UUID; p2 UUID; s2 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000052a1';
    outro UUID := '00000000-0000-4000-a000-0000000052a2';
    ag_pago UUID; ag_aberto UUID; ag_r UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.nfse@nfse.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente NFSe"}'),
           ('00000000-0000-0000-0000-000000000000', outro, 'authenticated', 'authenticated',
            'outro.nfse@nfse.test', '', now(), now(), now(), '{}', '{"full_name":"Outro NFSe"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, cpf)
    VALUES (cli,   'Cliente NFSe', 'cliente.nfse@nfse.test', '11955555201', 'cliente', '52998224725'),
           (outro, 'Outro NFSe',   'outro.nfse@nfse.test',   '11955555202', 'cliente', NULL)
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', cpf = EXCLUDED.cpf;

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pago, valor_pago, data_pagamento)
    VALUES (c1, cli, p1, s1, timestamptz '2032-07-05 09:00:00-03', 150, 'confirmado', true, 150, now())
    RETURNING id INTO ag_pago;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2032-07-05 11:00:00-03', 150, 'confirmado')
    RETURNING id INTO ag_aberto;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, pago, valor_pago, data_pagamento)
    VALUES (c2, cli, p2, s2, timestamptz '2032-07-06 09:00:00-03', 90, 'confirmado', true, 90, now())
    RETURNING id INTO ag_r;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('cli', cli), ('outro', outro),
                            ('ag_pago', ag_pago), ('ag_aberto', ag_aberto), ('ag_r', ag_r);
END $$;

-- ---------------------------------------------------------------------------
-- C. Configuração pronta para o Asaas
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('C1 provedor padrão é o Asaas',
    (SELECT column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'nfse_config' AND column_name = 'provedor') LIKE '%asaas%');
SELECT pg_temp.ok('C2 config guarda retenção de ISS e o serviço municipal',
    (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'nfse_config'
        AND column_name IN ('reter_iss', 'servico_municipal_id', 'servico_municipal_nome')) = 3);

-- ---------------------------------------------------------------------------
-- E. O que o app pode criar
-- ---------------------------------------------------------------------------
-- Emitir nota pede a permissão financeiro (P-30 da auditoria de dezembro).
UPDATE public.profissional_clinicas SET permissoes = COALESCE(permissoes, '{}') || '{"financeiro": true}'
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E1 atendimento ainda não pago: nota recusada com aviso',
    COALESCE(pg_temp.nova_nota(pg_temp.id('ag_aberto')), '') LIKE '%depois do pagamento%');
SELECT pg_temp.ok('E2 atendimento pago: nota entra',
    pg_temp.nova_nota(pg_temp.id('ag_pago')) IS NULL);
SELECT pg_temp.ok('E3 segunda nota viva do mesmo atendimento é recusada',
    pg_temp.nova_nota(pg_temp.id('ag_pago')) IS NOT NULL);
SELECT pg_temp.ok('E4 atendimento de outra clínica: recusado',
    pg_temp.nova_nota(pg_temp.id('ag_r')) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('E5 nota nasce pendente, com o valor pago e o cliente do atendimento',
    EXISTS (SELECT 1 FROM public.nfse_notas
             WHERE agendamento_id = pg_temp.id('ag_pago') AND status = 'pendente'
               AND valor = 150 AND cliente_id = pg_temp.id('cli')
               AND criado_por = pg_temp.id('p1')));
SELECT pg_temp.ok('E6 o app não grava o id nem o XML do Asaas',
    EXISTS (SELECT 1 FROM public.nfse_notas
             WHERE agendamento_id = pg_temp.id('ag_pago')
               AND externo_id IS NULL AND url_xml IS NULL));
SELECT pg_temp.ok('E7 só uma nota viva no atendimento', pg_temp.ativas(pg_temp.id('ag_pago')) = 1);
SELECT pg_temp.ok('E8 nada foi gravado para o atendimento sem pagamento nem o da outra clínica',
    NOT EXISTS (SELECT 1 FROM public.nfse_notas
                 WHERE agendamento_id IN (pg_temp.id('ag_aberto'), pg_temp.id('ag_r'))));

-- Nota que deu erro libera outra.
UPDATE public.nfse_notas SET status = 'erro' WHERE agendamento_id = pg_temp.id('ag_pago');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E9 depois de um erro, a clínica pode emitir de novo',
    pg_temp.nova_nota(pg_temp.id('ag_pago')) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- X. Número do Asaas
-- ---------------------------------------------------------------------------
UPDATE public.nfse_notas SET externo_id = 'inv_000001'
 WHERE agendamento_id = pg_temp.id('ag_pago') AND status = 'erro';
SELECT pg_temp.ok('X1 o mesmo id do Asaas não fica em duas notas',
    pg_temp.chamar(format(
        'UPDATE public.nfse_notas SET externo_id = %L WHERE agendamento_id = %L AND status = %L',
        'inv_000001', pg_temp.id('ag_pago'), 'pendente')) IS NOT NULL);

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
