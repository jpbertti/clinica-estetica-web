-- ============================================================================
-- Testes: pagamento online do pacote e selo de pago que ninguém altera pelo
-- app (Etapa 6, item 3, PR A).
-- - A cliente contrata escolhendo pagar online, sem conseguir marcar pago.
-- - Só o servidor grava pago_online e valor_pago_online.
-- - Pacote e agendamento pagos online não são desmarcados nem mudam de valor,
--   forma ou data pela equipe; o sinal online deixa receber o resto na
--   clínica.
-- - Confirmar é idempotente; pacote cancelado não é marcado; estorno desfaz
--   o pago, lança a saída no caixa e solta as sessões.
-- - No máximo um Pix pendente por contrato.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/pagamento_online_pacote.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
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
-- Transação do Asaas (como o process-payment grava), já com o id no _ctx.
CREATE FUNCTION pg_temp.tx(p_nome TEXT, p_ag UUID, p_pacote UUID, p_tipo TEXT, p_valor NUMERIC,
                           p_metodo TEXT DEFAULT 'pix') RETURNS VOID LANGUAGE sql AS $$
    WITH t AS (
        INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, pacote_contratado_id, cliente_id,
                                                  gateway_payment_id, metodo, tipo, valor, status)
        VALUES (pg_temp.id('c1'), p_ag, p_pacote, pg_temp.id('cli'), 'pay_' || p_nome, p_metodo, p_tipo, p_valor, 'pendente')
        RETURNING id)
    INSERT INTO _ctx SELECT p_nome, id FROM t;
$$;

DO $$
DECLARE
    c1 UUID; adm1 UUID; prof UUID; s1 UUID; tpl UUID;
    cli UUID := '00000000-0000-4000-a000-0000000007a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, prof);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.online@pacote.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Online"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Online', 'cliente.online@pacote.test', '11955550071', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote online', 600, 3, true) RETURNING id INTO tpl;

    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('prof', prof), ('s1', s1), ('cli', cli), ('tpl', tpl);
END $$;

-- ── Contratar ──────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli'));
WITH k AS (
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais,
                                            pago, pago_online, forma_pagamento, pagamento_escolha)
    VALUES (pg_temp.id('c1'), pg_temp.id('tpl'), pg_temp.id('cli'), 1, 99, true, true, 'pix', 'online')
    RETURNING id)
INSERT INTO _ctx SELECT 'k1', id FROM k;
WITH k AS (
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, pagamento_escolha)
    VALUES (pg_temp.id('c1'), pg_temp.id('tpl'), pg_temp.id('cli'), 600, 3, 'online')
    RETURNING id)
INSERT INTO _ctx SELECT 'k2', id FROM k;
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('P1 cliente contrata escolhendo online, sem pago, sem pago_online e com o valor do modelo',
    (SELECT NOT pago AND NOT pago_online AND valor_pago = 600 AND sessoes_totais = 3
            AND pagamento_escolha = 'online' AND forma_pagamento IS NULL
       FROM public.pacotes_contratados WHERE id = pg_temp.id('k1')));
SELECT pg_temp.ok('P2 a escolha só aceita online ou na clínica',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET pagamento_escolha = 'boleto' WHERE id = %L$q$,
                        pg_temp.id('k1'))) IS NOT NULL);

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('P3 admin não marca pago_online',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET pago_online = true WHERE id = %L$q$,
                        pg_temp.id('k1'))) LIKE 'O pagamento online só é registrado pelo servidor%');
SELECT pg_temp.ok('P4 admin não troca a escolha feita na contratação',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET pagamento_escolha = 'clinica' WHERE id = %L$q$,
                        pg_temp.id('k1'))) LIKE 'A forma de pagamento escolhida%');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Pix pendente e confirmação ─────────────────────────────────────────────
SELECT pg_temp.tx('t1', NULL, pg_temp.id('k1'), 'total', 600);
SELECT pg_temp.ok('P5 só um Pix pendente por contrato',
    pg_temp.erro(format($q$INSERT INTO public.pagamentos_transacoes (clinica_id, pacote_contratado_id, metodo, valor, status)
                           VALUES (%L, %L, 'pix', 600, 'pendente')$q$, pg_temp.id('c1'), pg_temp.id('k1'))) LIKE '%uq_pgtx_pacote_um_pix_pendente%');
SELECT pg_temp.ok('P7 confirmar o Pix marca o pacote pago online',
    public.fn_pagamento_confirmar(pg_temp.id('t1')));
SELECT pg_temp.ok('P8 pacote pago, pago online, por Pix, com uma entrada no caixa',
    (SELECT pc.pago AND pc.pago_online AND pc.forma_pagamento = 'pix' AND pc.pago_em IS NOT NULL
            AND (SELECT count(*) FROM public.contas c
                  WHERE c.categoria = 'pacote' AND c.metadata ->> 'pacote_contratado_id' = pc.id::text) = 1
       FROM public.pacotes_contratados pc WHERE pc.id = pg_temp.id('k1')));
SELECT pg_temp.ok('P9 confirmar de novo devolve true', public.fn_pagamento_confirmar(pg_temp.id('t1')));
SELECT pg_temp.ok('P9b e não lança outra entrada no caixa',
    (SELECT count(*) FROM public.contas c
          WHERE c.categoria = 'pacote' AND c.metadata ->> 'pacote_contratado_id' = pg_temp.id('k1')::text) = 1);
SELECT pg_temp.ok('P10 a trava fica desligada depois da confirmação',
    NOT public.fn_pagamento_pelo_gateway());

-- Sessão do pacote marcada depois do pagamento herda o pago.
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total,
                                 status, pacote_contratado_id, sessao_numero)
VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('s1'), '2033-04-05 10:00:00-03', 0,
        'confirmado', pg_temp.id('k1'), 1);
INSERT INTO _ctx SELECT 'ses1', id FROM public.agendamentos WHERE pacote_contratado_id = pg_temp.id('k1');

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('P11 admin não desmarca o pago do pacote pago online',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET pago = false WHERE id = %L$q$,
                        pg_temp.id('k1'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('P12 admin não muda valor nem forma do pacote pago online',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET valor_pago = 10 WHERE id = %L$q$, pg_temp.id('k1'))) LIKE 'Este pagamento foi feito online%'
    AND pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET forma_pagamento = 'dinheiro' WHERE id = %L$q$, pg_temp.id('k1'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('P13 admin não desmarca o pago da sessão de pacote pago online',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET pago = false WHERE id = %L$q$,
                        pg_temp.id('ses1'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('P14 admin ainda mexe no resto do pacote pago online',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET sessoes_realizadas = 1 WHERE id = %L$q$,
                        pg_temp.id('k1'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('P15 a sessão continua paga',
    (SELECT pago FROM public.agendamentos WHERE id = pg_temp.id('ses1')));

-- ── Estorno do pacote ──────────────────────────────────────────────────────
SELECT pg_temp.ok('P16 estorno desfaz o pacote', public.fn_pagamento_estornar(pg_temp.id('t1')));
SELECT pg_temp.ok('P17 pacote sem pago e sem pago_online; sessão solta; saída no caixa do valor',
    (SELECT NOT pc.pago AND NOT pc.pago_online AND pc.forma_pagamento IS NULL
            AND NOT (SELECT pago FROM public.agendamentos WHERE id = pg_temp.id('ses1'))
            AND (SELECT sum(valor) FROM public.contas c
                  WHERE c.categoria = 'estorno' AND c.metadata ->> 'pacote_contratado_id' = pc.id::text) = 600
       FROM public.pacotes_contratados pc WHERE pc.id = pg_temp.id('k1')));

-- Pacote cancelado antes de o Pix ser pago: não marca, fica para devolver.
UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = pg_temp.id('k2');
SELECT pg_temp.tx('t2', NULL, pg_temp.id('k2'), 'total', 600);
SELECT pg_temp.ok('P18 confirmar o Pix de pacote cancelado devolve false',
    NOT public.fn_pagamento_confirmar(pg_temp.id('t2')));
SELECT pg_temp.ok('P19 pacote cancelado não fica pago e a transação fica para devolver',
    (SELECT NOT pago AND NOT pago_online FROM public.pacotes_contratados WHERE id = pg_temp.id('k2'))
    AND (SELECT mensagem LIKE '%Valor a devolver%' FROM public.pagamentos_transacoes WHERE id = pg_temp.id('t2')));

-- ── Agendamento ────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('cli'));
-- A reserva pode ser recusada por outra regra (horário); o que importa é que
-- nada entra com valor pago online.
SELECT pg_temp.erro(format($q$INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_pago_online)
                           VALUES (%L, %L, %L, %L, '2033-04-06 10:00:00-03', 999)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('s1')));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('A1 cliente não cria agendamento com valor pago online',
    NOT EXISTS (SELECT 1 FROM public.agendamentos
                 WHERE cliente_id = pg_temp.id('cli') AND valor_pago_online > 0));

INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('s1'), '2033-04-07 10:00:00-03', 200, 'confirmado'),
       (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('prof'), pg_temp.id('s1'), '2033-04-08 10:00:00-03', 200, 'confirmado');
INSERT INTO _ctx SELECT 'ag2', id FROM public.agendamentos
 WHERE cliente_id = pg_temp.id('cli') AND data_hora = '2033-04-07 10:00:00-03';
INSERT INTO _ctx SELECT 'ag3', id FROM public.agendamentos
 WHERE cliente_id = pg_temp.id('cli') AND data_hora = '2033-04-08 10:00:00-03';

CREATE TEMP TABLE _erro (k TEXT PRIMARY KEY, e TEXT);
INSERT INTO _erro SELECT 'p6', pg_temp.erro(format(
    $q$INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, pacote_contratado_id, metodo, valor)
       VALUES (%L, %L, %L, 'cartao_credito', 600)$q$,
    pg_temp.id('c1'), pg_temp.id('ag2'), pg_temp.id('k2')));
SELECT pg_temp.ok('P6 transação não aponta para agendamento e pacote ao mesmo tempo',
    (SELECT e LIKE '%chk_pgtx_um_alvo%' FROM _erro WHERE k = 'p6'), (SELECT e FROM _erro WHERE k = 'p6'));

-- Todo pago online.
SELECT pg_temp.tx('t3', pg_temp.id('ag2'), NULL, 'total', 200, 'cartao_credito');
SELECT pg_temp.ok('A2 confirmar o cartão do agendamento', public.fn_pagamento_confirmar(pg_temp.id('t3')));
SELECT pg_temp.ok('A2b agendamento pago, com o valor pago online',
    (SELECT pago AND valor_pago_online = 200 FROM public.agendamentos WHERE id = pg_temp.id('ag2')));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('A3 admin não marca "não pago" no agendamento pago online',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET pago = false, caixa_id = NULL, forma_pagamento = NULL WHERE id = %L$q$,
                        pg_temp.id('ag2'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('A4 admin não muda o valor pago online direto',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET valor_pago_online = 0 WHERE id = %L$q$,
                        pg_temp.id('ag2'))) LIKE 'O pagamento online só é registrado pelo servidor%');
SELECT pg_temp.ok('A5 admin não dá desconto depois de pago online',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET valor_total = 150, desconto_valor = 50 WHERE id = %L$q$,
                        pg_temp.id('ag2'))) LIKE 'Este pagamento foi feito online%');
RESET ROLE;
-- O dia do atendimento chegou (T-27: antes dele não dá para concluir).
SET LOCAL session_replication_role = replica;
UPDATE public.agendamentos SET data_hora = now() WHERE id = pg_temp.id('ag2');
SET LOCAL session_replication_role = origin;
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('A6 admin ainda conclui o atendimento pago online',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'concluido' WHERE id = %L$q$,
                        pg_temp.id('ag2'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();

-- Sinal online de 30%.
SELECT pg_temp.tx('t4', pg_temp.id('ag3'), NULL, 'sinal', 60);
SELECT pg_temp.ok('A7 confirmar o sinal', public.fn_pagamento_confirmar(pg_temp.id('t4')));
SELECT pg_temp.ok('A7b sinal confirmado: 60 pago online, ainda não pago',
    (SELECT NOT pago AND valor_pago_online = 60 AND valor_pago = 60 FROM public.agendamentos WHERE id = pg_temp.id('ag3')));
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('A8 admin não baixa o valor pago abaixo do sinal online',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET valor_pago = 0 WHERE id = %L$q$,
                        pg_temp.id('ag3'))) LIKE 'Este pagamento foi feito online%');
SELECT pg_temp.ok('A9 admin recebe o resto na clínica',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET pago = true, valor_pago = 200, forma_pagamento = 'dinheiro' WHERE id = %L$q$,
                        pg_temp.id('ag3'))) IS NULL);
SELECT pg_temp.ok('A9b pago, e o valor online continua 60',
    (SELECT pago AND valor_pago_online = 60 FROM public.agendamentos WHERE id = pg_temp.id('ag3')));
RESET ROLE;
SELECT pg_temp.dono();

-- Estorno do agendamento todo pago online.
SELECT pg_temp.ok('A10 estornar o cartão', public.fn_pagamento_estornar(pg_temp.id('t3')));
SELECT pg_temp.ok('A10b estorno zera o valor pago online e o pago',
    (SELECT NOT pago AND valor_pago_online = 0 FROM public.agendamentos WHERE id = pg_temp.id('ag2')));
SELECT pg_temp.ok('A11 depois do estorno, a trava continua desligada', NOT public.fn_pagamento_pelo_gateway());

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
