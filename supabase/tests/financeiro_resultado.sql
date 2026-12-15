-- ============================================================================
-- Testes: resultado do mês do financeiro (item 11.1, PR B3). Pela data em que
-- o dinheiro entrou (regime de caixa, decisão de 15/12): receitas por origem,
-- estornos, custo dos produtos vendidos, comissões, despesas por categoria e
-- outras saídas do caixa, no mês e no anterior. Só com 'financeiro'.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/financeiro_resultado.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;
CREATE TEMP TABLE _r (chave TEXT, mes NUMERIC, anterior NUMERIC);
GRANT ALL ON _r TO authenticated;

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
CREATE FUNCTION pg_temp.v(p TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT mes FROM _r WHERE chave = p;
$$;
CREATE FUNCTION pg_temp.ant(p TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT anterior FROM _r WHERE chave = p;
$$;

-- Julho de 2032 (e junho, o anterior). O seed demo não tem nada lá.
-- Gatilhos desligados só na montagem: o teste é da conta do resultado.
ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
ALTER TABLE public.vendas_produtos DISABLE TRIGGER USER;
DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; s1 UUID; prod UUID; caixa UUID;
    cli UUID := '00000000-0000-4000-a000-0000000008b1';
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
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE profissional_id = prof AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.resultado@financeiro.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Resultado"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Resultado', 'cliente.resultado@financeiro.test', '11955550081', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.produtos (clinica_id, nome, preco_custo, preco_venda, estoque_atual)
    VALUES (c1, 'Sérum teste', 30, 80, 100) RETURNING id INTO prod;
    INSERT INTO public.caixas (clinica_id, usuario_id, aberto_em, fechado_em, status)
    VALUES (c1, adm1, '2032-07-10 08:00:00-03', '2032-07-10 19:00:00-03', 'fechado') RETURNING id INTO caixa;

    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof);

    -- Receitas pagas em julho (data do pagamento): serviços 500 (atendimento 400 + sinal 100),
    -- pacote 900, produtos 160, outras 50. Estorno 120. Junho: serviços 300.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento)
    VALUES (c1, 'Atendimento', 400, 'receber', 'pago', 'procedimento', '2032-07-10', '2032-07-10 14:00:00-03'),
           (c1, 'Sinal', 100, 'receber', 'pago', 'procedimento', '2032-07-11', '2032-07-11 09:00:00-03'),
           (c1, 'Pacote', 900, 'receber', 'pago', 'pacote', '2032-07-12', '2032-07-12 10:00:00-03'),
           (c1, 'Venda', 160, 'receber', 'pago', 'venda_produto', '2032-07-13', '2032-07-13 10:00:00-03'),
           (c1, 'Entrada avulsa', 50, 'receber', 'pago', 'geral', '2032-07-14', '2032-07-14 10:00:00-03'),
           (c1, 'Estorno', 120, 'pagar', 'pago', 'estorno', '2032-07-15', '2032-07-15 10:00:00-03'),
           (c1, 'Saída do caixa', 40, 'pagar', 'pago', 'geral', '2032-07-16', '2032-07-16 10:00:00-03'),
           (c1, 'Sangria', 500, 'pagar', 'pago', 'sangria', '2032-07-16', '2032-07-16 18:00:00-03'),
           (c1, 'Atendimento junho', 300, 'receber', 'pago', 'procedimento', '2032-06-20', '2032-06-20 10:00:00-03'),
           -- Pendente: não conta.
           (c1, 'A receber', 999, 'receber', 'pendente', 'procedimento', '2032-07-20', NULL);
    -- Despesas pagas em julho: aluguel 2500, insumos 300; pendente não conta.
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, data_vencimento, data_pagamento, despesa)
    VALUES (c1, 'Aluguel', 2500, 'pagar', 'pago', 'aluguel', '2032-07-05', '2032-07-05 10:00:00-03', true),
           (c1, 'Luvas', 300, 'pagar', 'pago', 'insumos', '2032-07-08', '2032-07-08 10:00:00-03', true),
           (c1, 'Marketing', 700, 'pagar', 'pendente', 'marketing', '2032-07-25', NULL, true);

    -- Comissões: atendimento pago em julho com 80 de comissão; o cancelado não conta.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total,
                                     status, pago, valor_pago, data_pagamento, valor_comissao)
    VALUES (c1, cli, prof, s1, '2032-07-10 13:00:00-03', '2032-07-01 10:00:00-03', 400, 'concluido', true, 400,
            '2032-07-10 14:00:00-03', 80),
           (c1, cli, prof, s1, '2032-07-11 13:00:00-03', '2032-07-01 10:00:00-03', 400, 'cancelado', true, 400,
            '2032-07-11 14:00:00-03', 80);
    -- Produtos vendidos em julho: 2 unidades (custo 30 cada = 60), comissão 16.
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, quantidade,
                                        valor_unitario, valor_total, valor_comissao_bruta, criado_em)
    VALUES (c1, prod, caixa, cli, prof, 2, 80, 160, 16, '2032-07-13 10:00:00-03');
END $$;
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;
ALTER TABLE public.vendas_produtos ENABLE TRIGGER USER;

SELECT pg_temp.como(pg_temp.id('adm1'));
INSERT INTO _r SELECT * FROM public.financeiro_resultado(pg_temp.id('c1'), DATE '2032-07-15');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('R1 receitas por origem, pela data do pagamento',
    pg_temp.v('receita_servicos') = 500 AND pg_temp.v('receita_pacotes') = 900
    AND pg_temp.v('receita_produtos') = 160 AND pg_temp.v('receita_outras') = 50,
    (SELECT string_agg(chave || '=' || mes, ', ') FROM _r));
SELECT pg_temp.ok('R2 estornos e outras saídas do caixa (sem a sangria)',
    pg_temp.v('estornos') = 120 AND pg_temp.v('saidas_caixa') = 40);
SELECT pg_temp.ok('R3 custo dos produtos vendidos: quantidade × preço de custo',
    pg_temp.v('custo_produtos') = 60);
SELECT pg_temp.ok('R4 comissões: atendimento pago e produto vendido, sem o cancelado',
    pg_temp.v('comissoes') = 96, pg_temp.v('comissoes')::text);
SELECT pg_temp.ok('R5 despesas pagas por categoria (a pendente não conta)',
    pg_temp.v('despesa_aluguel') = 2500 AND pg_temp.v('despesa_insumos') = 300
    AND COALESCE(pg_temp.v('despesa_marketing'), 0) = 0);
SELECT pg_temp.ok('R6 o mês anterior vem junto',
    pg_temp.ant('receita_servicos') = 300 AND pg_temp.ant('receita_pacotes') = 0);

-- Permissões
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P1 profissional sem financeiro não lê',
    pg_temp.erro(format($q$SELECT * FROM public.financeiro_resultado(%L, '2032-07-01')$q$, pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('P2 admin de outra clínica não lê',
    pg_temp.erro(format($q$SELECT * FROM public.financeiro_resultado(%L, '2032-07-01')$q$, pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('P3 visitante não chama a função',
    NOT has_function_privilege('anon', 'public.financeiro_resultado(uuid,date)', 'EXECUTE'));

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
