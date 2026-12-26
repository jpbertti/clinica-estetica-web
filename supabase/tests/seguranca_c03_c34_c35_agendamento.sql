-- ============================================================================
-- Segurança C03, C34 e C35: agendamento criado ou alterado pela equipe
-- ----------------------------------------------------------------------------
-- C03: profissional sem caixa criava um agendamento já "concluido", com valor
--      escolhido por ele e ligado ao pacote PAGO de outro cliente (ou de outra
--      clínica). O gatilho de herança marcava o atendimento como pago.
-- C34: membro de qualquer clínica agendava com profissional ou serviço de
--      outra clínica. Com a duração do serviço esticada, a checagem de
--      sobreposição travava a agenda da outra clínica.
-- C35: profissional sem caixa ligava o pacote de outro cliente a um
--      atendimento e alternava o status para "concluido" várias vezes,
--      gastando todas as sessões do pacote.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c03_c34_c35_agendamento.sql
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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; p1 UUID; s1 UUID; ar UUID; v1 UUID; s2 UUID;
    cli1 UUID := '00000000-0000-4000-a000-0000000003a1';
    cli2 UUID := '00000000-0000-4000-a000-0000000003a2';
    k_outro UUID; k_renova UUID; k_cli1 UUID; k_um UUID;
    ag_r UUID; ag1 UUID; ag2 UUID; ag3 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO ar FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    -- Profissional da bella que não atende na renova.
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c2)
     ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR ar IS NULL OR p1 IS NULL OR v1 IS NULL
       OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    -- p1 sem permissão de caixa e sem comissão (a comissão entra no C7).
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 0
     WHERE profissional_id = p1 AND clinica_id = c1;

    -- Dois clientes de teste.
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'cliente1.c03@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Um"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.c03@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Dois"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli1, 'Cliente Um', 'cliente1.c03@seguranca.test', '11955550031', 'cliente'),
           (cli2, 'Cliente Dois', 'cliente2.c03@seguranca.test', '11955550032', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    -- Contratos pagos: de outro cliente, de outra clínica, do próprio cliente.
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli2, 900, 3, 'ativo', true) RETURNING id INTO k_outro;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c2, cli1, 900, 3, 'ativo', true) RETURNING id INTO k_renova;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli1, 900, 3, 'ativo', true) RETURNING id INTO k_cli1;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli1, 300, 1, 'ativo', true) RETURNING id INTO k_um;

    -- Atendimentos já existentes.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, cli2, v1, s2, timestamptz '2032-03-01 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag_r;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli1, p1, s1, timestamptz '2032-03-02 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag1;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, pacote_contratado_id)
    VALUES (c1, cli1, p1, s1, timestamptz '2032-03-03 09:00:00-03', 0, 'confirmado', k_cli1) RETURNING id INTO ag2;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, pacote_contratado_id)
    VALUES (c1, cli1, p1, s1, timestamptz '2032-03-04 09:00:00-03', 0, 'confirmado', k_um) RETURNING id INTO ag3;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('ar', ar), ('p1', p1), ('v1', v1),
                            ('s1', s1), ('s2', s2), ('cli1', cli1), ('cli2', cli2),
                            ('k_outro', k_outro), ('k_renova', k_renova), ('k_cli1', k_cli1), ('k_um', k_um),
                            ('ag_r', ag_r), ('ag1', ag1), ('ag2', ag2), ('ag3', ag3);
END $$;

-- ---------------------------------------------------------------------------
-- A. C03: profissional sem caixa criando agendamento
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         valor_total, status, pacote_contratado_id)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('s1'),
                timestamptz '2032-03-05 09:00:00-03', 50000, 'concluido', pg_temp.id('k_outro'));
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A1 não liga o agendamento ao pacote pago de outro cliente', v_ok);

    v_ok := false;
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         valor_total, status, pacote_contratado_id)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('s1'),
                timestamptz '2032-03-05 10:00:00-03', 50000, 'concluido', pg_temp.id('k_renova'));
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A2 não liga o agendamento ao pacote de outra clínica', v_ok);
END $$;

-- Sem pacote: status e valor escolhidos por ele não valem.
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                 valor_total, status, valor_comissao, desconto_valor)
VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('s1'),
        timestamptz '2032-03-05 15:00:00-03', 50000, 'concluido', 9999, 10);

-- Com o pacote do próprio cliente: continua funcionando (herda o pago).
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                 status, pacote_contratado_id)
VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('s1'),
        timestamptz '2032-03-06 09:00:00-03', 'pendente', pg_temp.id('k_cli1'));
RESET ROLE;

SELECT pg_temp.ok('A3 status vira pendente e valor é o do serviço (não 50000)',
                  status = 'pendente' AND NOT pago
                  AND valor_total = public.fn_preco_vigente_servico(servico_id)
                  AND COALESCE(desconto_valor, 0) = 0,
                  format('status=%s pago=%s valor=%s', status, pago, valor_total))
  FROM public.agendamentos
 WHERE profissional_id = pg_temp.id('p1') AND data_hora = timestamptz '2032-03-05 15:00:00-03';

SELECT pg_temp.ok('A4 pacote do próprio cliente: agendamento criado e herda o pago',
                  count(*) = 1 AND bool_and(pago),
                  format('linhas=%s', count(*)))
  FROM public.agendamentos
 WHERE profissional_id = pg_temp.id('p1') AND data_hora = timestamptz '2032-03-06 09:00:00-03';

-- ---------------------------------------------------------------------------
-- B. C34: profissional e serviço precisam ser da clínica
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('ar'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id('c2'), pg_temp.id('cli2'), pg_temp.id('p1'), pg_temp.id('s2'),
                timestamptz '2032-03-08 09:00:00-03', 'pendente');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B1 admin da renova não agenda com profissional da bella', v_ok);

    v_ok := false;
    BEGIN
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
        VALUES (pg_temp.id('c2'), pg_temp.id('cli2'), pg_temp.id('v1'), pg_temp.id('s1'),
                timestamptz '2032-03-08 10:00:00-03', 'pendente');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B2 admin da renova não agenda serviço da bella', v_ok);

    v_ok := false;
    BEGIN
        UPDATE public.agendamentos SET profissional_id = pg_temp.id('p1') WHERE id = pg_temp.id('ag_r');
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('B3 admin da renova não troca o profissional para um da bella', v_ok);

    -- Sempre desfeito no fim do bloco, para não afetar os testes seguintes.
    v_ok := false;
    BEGIN
        UPDATE public.servicos SET duracao_minutos = 20000 WHERE id = pg_temp.id('s2');
        RAISE EXCEPTION 'reverter';
    EXCEPTION WHEN OTHERS THEN v_ok := SQLERRM <> 'reverter';
    END;
    PERFORM pg_temp.ok('B4 duração do serviço não passa de 12 horas', v_ok);
END $$;

-- Regressão: agendamento normal da renova continua passando.
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
VALUES (pg_temp.id('c2'), pg_temp.id('cli2'), pg_temp.id('v1'), pg_temp.id('s2'),
        timestamptz '2032-03-09 09:00:00-03', 'pendente');
RESET ROLE;
SELECT pg_temp.ok('B5 admin agenda normalmente com profissional e serviço da própria clínica',
                  count(*) = 1, format('linhas=%s', count(*)))
  FROM public.agendamentos
 WHERE profissional_id = pg_temp.id('v1') AND data_hora = timestamptz '2032-03-09 09:00:00-03';

-- Regressão: admin da bella troca o profissional para outro membro da bella.
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.agendamentos SET profissional_id = pg_temp.id('a1') WHERE id = pg_temp.id('ag1');
RESET ROLE;
SELECT pg_temp.ok('B6 troca de profissional dentro da clínica continua funcionando',
                  profissional_id = pg_temp.id('a1'))
  FROM public.agendamentos WHERE id = pg_temp.id('ag1');
UPDATE public.agendamentos SET profissional_id = pg_temp.id('p1') WHERE id = pg_temp.id('ag1');

-- ---------------------------------------------------------------------------
-- C. C35: sessões do pacote
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err BOOLEAN := false;
BEGIN
    BEGIN
        UPDATE public.agendamentos SET pacote_contratado_id = pg_temp.id('k_outro') WHERE id = pg_temp.id('ag1');
    EXCEPTION WHEN OTHERS THEN v_err := true;
    END;
    PERFORM pg_temp.ok('C1 não liga atendimento ao pacote de outro cliente', v_err);
END $$;
UPDATE public.agendamentos SET cliente_id = pg_temp.id('cli2') WHERE id = pg_temp.id('ag1');
RESET ROLE;
-- O dia dos atendimentos chegou (T-27: antes dele não dá para concluir).
SET LOCAL session_replication_role = replica;
UPDATE public.agendamentos SET criado_em = now() - interval '30 days',
       data_hora = now() - CASE id WHEN pg_temp.id('ag1') THEN interval '3 days'
                                 WHEN pg_temp.id('ag2') THEN interval '2 days' ELSE interval '1 day' END
 WHERE id IN (pg_temp.id('ag1'), pg_temp.id('ag2'), pg_temp.id('ag3'));
SET LOCAL session_replication_role = origin;
SELECT pg_temp.como(pg_temp.id('p1'));
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag1');
RESET ROLE;
SELECT pg_temp.ok('C2 cliente do atendimento não muda pela equipe',
                  cliente_id = pg_temp.id('cli1'))
  FROM public.agendamentos WHERE id = pg_temp.id('ag1');
SELECT pg_temp.ok('C3 pacote do outro cliente intacto', sessoes_realizadas = 0,
                  format('sessoes=%s', sessoes_realizadas))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_outro');

-- Concluir, desfazer e concluir de novo gasta uma sessão só.
SELECT pg_temp.como(pg_temp.id('p1'));
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag2');
RESET ROLE;
SELECT pg_temp.ok('C4 concluir gasta uma sessão', sessoes_realizadas = 1,
                  format('sessoes=%s', sessoes_realizadas))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_cli1');

SELECT pg_temp.como(pg_temp.id('p1'));
-- Tentativa de apagar a marca de sessão gasta (a coluna só existe depois da correção).
DO $$ BEGIN
    EXECUTE 'UPDATE public.agendamentos SET sessao_pacote_consumida = false WHERE id = $1'
      USING pg_temp.id('ag2');
EXCEPTION WHEN undefined_column THEN NULL;
END $$;
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ag2');
RESET ROLE;
SELECT pg_temp.ok('C5 desfazer a conclusão devolve a sessão', sessoes_realizadas = 0,
                  format('sessoes=%s', sessoes_realizadas))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_cli1');

SELECT pg_temp.como(pg_temp.id('p1'));
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag2');
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ag2');
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag2');
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ag2');
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag2');
RESET ROLE;
SELECT pg_temp.ok('C6 alternar o status várias vezes não gasta o pacote', sessoes_realizadas = 1 AND status = 'ativo',
                  format('sessoes=%s status=%s', sessoes_realizadas, status))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_cli1');

-- Pacote de 1 sessão, profissional com 10% de comissão: finaliza ao concluir
-- e volta a ativo ao desfazer. (Antes, concluir com comissão quebrava em
-- ROUND(double precision, integer).)
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 10
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT;
BEGIN
    BEGIN
        UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag3');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('C7 concluir sessão de pacote com comissão funciona', v_err IS NULL, v_err);
END $$;
RESET ROLE;
SELECT pg_temp.ok('C8 última sessão finaliza o pacote e paga a comissão da sessão',
                  k.sessoes_realizadas = 1 AND k.status = 'finalizado' AND a.valor_comissao = 30,
                  format('sessoes=%s status=%s comissao=%s', k.sessoes_realizadas, k.status, a.valor_comissao))
  FROM public.pacotes_contratados k, public.agendamentos a
 WHERE k.id = pg_temp.id('k_um') AND a.id = pg_temp.id('ag3');
SELECT pg_temp.como(pg_temp.id('p1'));
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('ag3');
RESET ROLE;
SELECT pg_temp.ok('C9 desfazer a última sessão reabre o pacote', sessoes_realizadas = 0 AND status = 'ativo',
                  format('sessoes=%s status=%s', sessoes_realizadas, status))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_um');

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
