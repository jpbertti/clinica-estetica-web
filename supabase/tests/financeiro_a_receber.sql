-- ============================================================================
-- Testes: a receber do financeiro (item 11.1, PR B1). Lista o que clientes
-- devem: atendimento concluído sem pagamento, resto depois do sinal e pacote
-- em aberto. Só com a permissão 'financeiro' na clínica.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/financeiro_a_receber.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;
CREATE TEMP TABLE _lista (origem TEXT, id UUID, cliente_id UUID, cliente_nome TEXT, descricao TEXT,
                          data TIMESTAMPTZ, valor_total NUMERIC, valor_pago NUMERIC, saldo NUMERIC, situacao TEXT);
GRANT ALL ON _lista TO authenticated;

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

DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; s1 UUID; tpl UUID; cli UUID := '00000000-0000-4000-a000-0000000006a1';
    ag UUID; k UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO tpl FROM public.pacotes_templates WHERE clinica_id = c1 AND ativo ORDER BY valor_total LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR adm2 IS NULL OR s1 IS NULL OR tpl IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE profissional_id = prof AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.receber@financeiro.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Receber"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Receber', 'cliente.receber@financeiro.test', '11955550061', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = 'Cliente Receber';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof), ('cli', cli);

    -- R1: concluído em 01/12 sem pagamento (150).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
    VALUES (c1, cli, prof, s1, '2026-12-01 07:10:00-03', '2026-11-30 07:00:00-03', 150, 'concluido') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('concluido', ag);
    -- R2: futuro, sinal de 60 pago de 200 (falta 140).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status,
                                     pagamento_tipo, valor_pago)
    VALUES (c1, cli, prof, s1, '2032-04-06 10:00:00-03', 200, 'confirmado', 'sinal', 60) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('sinal', ag);
    -- Fora: futuro sem nada pago (é previsto, não a receber).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, prof, s1, '2032-04-07 10:00:00-03', 180, 'confirmado') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('futuro', ag);
    -- Fora: concluído e pago.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status,
                                     pago, valor_pago)
    VALUES (c1, cli, prof, s1, '2026-12-02 07:10:00-03', '2026-11-30 07:00:00-03', 120, 'concluido', true, 120) RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('pago', ag);
    -- Fora: cancelado.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
    VALUES (c1, cli, prof, s1, '2026-12-03 07:10:00-03', '2026-11-30 07:00:00-03', 90, 'cancelado') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('cancelado', ag);

    -- R3: pacote em aberto (650 do modelo); fora: pacote pago e pacote cancelado.
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, tpl, cli, 650, 5, 'ativo', false) RETURNING id INTO k;
    INSERT INTO _ctx VALUES ('pacote', k);
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, tpl, cli, 650, 5, 'ativo', true) RETURNING id INTO k;
    INSERT INTO _ctx VALUES ('pacote_pago', k);
    INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, tpl, cli, 650, 5, 'cancelado', false) RETURNING id INTO k;
    INSERT INTO _ctx VALUES ('pacote_cancelado', k);
    -- Fora: sessão do pacote em aberto (o valor está no pacote).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status,
                                     pacote_contratado_id, sessao_numero)
    VALUES (c1, cli, prof, s1, '2026-12-04 07:10:00-03', '2026-11-30 07:00:00-03', 0, 'concluido', pg_temp.id('pacote'), 1)
    RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('sessao', ag);
END $$;

-- Admin lê a lista
SELECT pg_temp.como(pg_temp.id('adm1'));
INSERT INTO _lista SELECT * FROM public.financeiro_a_receber(pg_temp.id('c1'));
RESET ROLE;
SELECT pg_temp.dono();
DELETE FROM _lista WHERE cliente_id IS DISTINCT FROM pg_temp.id('cli');

SELECT pg_temp.ok('R1 atendimento concluído sem pagamento entra com o valor todo',
    (SELECT saldo = 150 AND origem = 'agendamento' AND situacao = 'atendido_sem_pagamento' AND cliente_nome = 'Cliente Receber'
       FROM _lista WHERE id = pg_temp.id('concluido')));
SELECT pg_temp.ok('R2 com sinal pago entra o que falta',
    (SELECT saldo = 140 AND valor_pago = 60 AND situacao = 'sinal_pago' FROM _lista WHERE id = pg_temp.id('sinal')));
SELECT pg_temp.ok('R3 pacote em aberto entra com o valor do contrato',
    (SELECT saldo = 650 AND origem = 'pacote' AND situacao = 'pacote_em_aberto' FROM _lista WHERE id = pg_temp.id('pacote')));
SELECT pg_temp.ok('R4 ficam de fora: futuro sem sinal, pago, cancelado, sessão de pacote, pacote pago e cancelado',
    NOT EXISTS (SELECT 1 FROM _lista WHERE id IN (pg_temp.id('futuro'), pg_temp.id('pago'), pg_temp.id('cancelado'),
                                                   pg_temp.id('sessao'), pg_temp.id('pacote_pago'), pg_temp.id('pacote_cancelado'))));
SELECT pg_temp.ok('R5 só os três da cliente de teste',
    (SELECT count(*) = 3 FROM _lista));

-- Permissões
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P1 profissional sem financeiro não lê',
    pg_temp.erro(format('SELECT * FROM public.financeiro_a_receber(%L)', pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.profissional_clinicas SET permissoes = '{"financeiro": true}'::jsonb
 WHERE profissional_id = pg_temp.id('prof') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P2 profissional com financeiro lê',
    pg_temp.erro(format('SELECT * FROM public.financeiro_a_receber(%L)', pg_temp.id('c1'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('P3 admin de outra clínica não lê',
    pg_temp.erro(format('SELECT * FROM public.financeiro_a_receber(%L)', pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('P4 visitante não chama a função',
    NOT has_function_privilege('anon', 'public.financeiro_a_receber(uuid)', 'EXECUTE'));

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
