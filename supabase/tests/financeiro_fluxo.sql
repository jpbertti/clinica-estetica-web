-- ============================================================================
-- Testes: fluxo de caixa do financeiro (item 11.1, PR B2). Por dia: o que
-- entrou e saiu (lançamentos pagos) e o que está previsto (atendimentos a
-- receber e despesas a vencer). Sangria não é saída. Só com 'financeiro'.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/financeiro_fluxo.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;
CREATE TEMP TABLE _f (dia DATE, entradas NUMERIC, saidas NUMERIC, entradas_previstas NUMERIC, saidas_previstas NUMERIC);
GRANT ALL ON _f TO authenticated;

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
CREATE FUNCTION pg_temp.dia(p DATE) RETURNS _f LANGUAGE sql STABLE AS $$
    SELECT * FROM _f WHERE dia = p;
$$;

-- Maio de 2032 (no futuro: o seed demo não tem nada lá, e o previsto vale).
DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; s1 UUID; cli UUID := '00000000-0000-4000-a000-0000000007f1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR adm2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.fluxo@financeiro.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Fluxo"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Fluxo', 'cliente.fluxo@financeiro.test', '11955550071', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE profissional_id = prof AND clinica_id = c1;
    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof);

    -- Realizado no dia 10: entrou 300 (procedimento) + 50 (produto); saiu 120 (despesa paga).
    -- Sangria de 200 no mesmo dia não é saída.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento)
    VALUES (c1, 'Atendimento', 300, 'receber', 'pago', 'procedimento', '2032-05-10', '2032-05-10 14:00:00-03'),
           (c1, 'Venda', 50, 'receber', 'pago', 'venda_produto', '2032-05-10', '2032-05-10 15:00:00-03'),
           (c1, 'Sangria: banco', 200, 'pagar', 'pago', 'sangria', '2032-05-10', '2032-05-10 18:00:00-03');
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, despesa)
    VALUES (c1, 'Luvas', 120, 'pagar', 'pago', 'insumos', '2032-05-10', '2032-05-10 11:00:00-03', true),
           -- Previsto: despesa a vencer no dia 20.
           (c1, 'Aluguel', 2500, 'pagar', 'pendente', 'aluguel', '2032-05-20', NULL, true),
           -- Pendente fora da janela: não entra.
           (c1, 'Internet', 100, 'pagar', 'pendente', 'outros', '2032-06-20', NULL, true);
    -- Lançamento a receber pendente (não pago): não é realizado.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento)
    VALUES (c1, 'Pendente', 999, 'receber', 'pendente', 'geral', '2032-05-10');

    -- Previsto: atendimento confirmado no dia 18 (200, sinal de 60 já pago → falta 140);
    -- cancelado no mesmo dia não entra.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status,
                                     pagamento_tipo, valor_pago)
    VALUES (c1, cli, prof, s1, '2032-05-18 07:10:00-03', 200, 'confirmado', 'sinal', 60);
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, prof, s1, '2032-05-18 08:20:00-03', 500, 'cancelado');
END $$;

SELECT pg_temp.como(pg_temp.id('adm1'));
INSERT INTO _f SELECT * FROM public.financeiro_fluxo(pg_temp.id('c1'), DATE '2032-05-01', DATE '2032-05-31');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('F1 um dia por linha, do começo ao fim do período', (SELECT count(*) = 31 FROM _f));
SELECT pg_temp.ok('F2 entrou no dia 10: procedimento e produto pagos',
    (SELECT entradas = 350 FROM pg_temp.dia('2032-05-10')), (SELECT entradas::text FROM pg_temp.dia('2032-05-10')));
SELECT pg_temp.ok('F3 saiu no dia 10: a despesa paga, sem a sangria',
    (SELECT saidas = 120 FROM pg_temp.dia('2032-05-10')), (SELECT saidas::text FROM pg_temp.dia('2032-05-10')));
SELECT pg_temp.ok('F4 previsto a entrar no dia 18: o que falta do atendimento confirmado',
    (SELECT entradas_previstas = 140 FROM pg_temp.dia('2032-05-18')), (SELECT entradas_previstas::text FROM pg_temp.dia('2032-05-18')));
SELECT pg_temp.ok('F5 previsto a sair no dia 20: a despesa a vencer',
    (SELECT saidas_previstas = 2500 FROM pg_temp.dia('2032-05-20')));
SELECT pg_temp.ok('F6 totais do mês: só o que é do período',
    (SELECT sum(entradas) = 350 AND sum(saidas) = 120 AND sum(entradas_previstas) = 140 AND sum(saidas_previstas) = 2500 FROM _f));

-- Permissões
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P1 profissional sem financeiro não lê',
    pg_temp.erro(format($q$SELECT * FROM public.financeiro_fluxo(%L, '2032-05-01', '2032-05-31')$q$, pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('P2 admin de outra clínica não lê',
    pg_temp.erro(format($q$SELECT * FROM public.financeiro_fluxo(%L, '2032-05-01', '2032-05-31')$q$, pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('P3 período invertido ou maior que 400 dias é recusado',
    pg_temp.erro(format($q$SELECT * FROM public.financeiro_fluxo(%L, '2032-05-31', '2032-05-01')$q$, pg_temp.id('c1'))) IS NOT NULL
    AND pg_temp.erro(format($q$SELECT * FROM public.financeiro_fluxo(%L, '2030-01-01', '2032-05-01')$q$, pg_temp.id('c1'))) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('P4 visitante não chama a função',
    NOT has_function_privilege('anon', 'public.financeiro_fluxo(uuid,date,date)', 'EXECUTE'));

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
