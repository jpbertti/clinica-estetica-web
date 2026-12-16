-- ============================================================================
-- Testes: fechamento de comissão (item 11.1, PR C). O que falta pagar, fechar
-- (itens presos, despesa 'comissao' paga), não fechar duas vezes, a despesa
-- não se mexe pela tela de despesas, o resultado não conta em dobro, a
-- profissional vê os próprios fechamentos e desfazer solta tudo.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/financeiro_fechamento_comissao.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;
-- current_date no dia de São Paulo, como as funções: depois das 21h o dia em UTC
-- já é amanhã e "hoje" vira data no futuro.
SET LOCAL timezone = 'America/Sao_Paulo';

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO authenticated, anon;
-- Despesas do resultado do mês atual antes e depois de fechar.
CREATE TEMP TABLE _desp (quando TEXT, total NUMERIC, chaves TEXT);
GRANT ALL ON _desp TO authenticated;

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
CREATE FUNCTION pg_temp.despesas(p_quando TEXT) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _desp
    SELECT p_quando, COALESCE(sum(mes), 0), string_agg(chave, ',')
      FROM public.financeiro_resultado(pg_temp.id('c1'), current_date)
     WHERE chave LIKE 'despesa_%' OR chave = 'saidas_caixa';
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
-- Quantos itens a pagar a profissional tem em agosto de 2032 (como o admin).
CREATE FUNCTION pg_temp.a_pagar() RETURNS BIGINT LANGUAGE sql AS $$
    SELECT count(*) FROM public.comissao_a_pagar(pg_temp.id('c1'), pg_temp.id('prof'), '2032-08-01', '2032-08-31');
$$;

-- Agosto de 2032. Gatilhos desligados só na montagem.
ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
ALTER TABLE public.vendas_produtos DISABLE TRIGGER USER;
DO $$
DECLARE
    c1 UUID; adm1 UUID; adm2 UUID; prof UUID; prof2 UUID; s1 UUID; prod UUID; caixa UUID;
    cli UUID := '00000000-0000-4000-a000-0000000009c1';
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
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR prof2 IS NULL OR adm2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof, prof2);
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE clinica_id = c1 AND profissional_id IN (prof, prof2);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.comissao@financeiro.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Comissão"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Comissão', 'cliente.comissao@financeiro.test', '11955550091', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.produtos (clinica_id, nome, preco_custo, preco_venda, estoque_atual)
    VALUES (c1, 'Sérum comissão', 30, 80, 100) RETURNING id INTO prod;
    INSERT INTO public.caixas (clinica_id, usuario_id, aberto_em, fechado_em, status)
    VALUES (c1, adm1, '2032-08-10 08:00:00-03', '2032-08-10 19:00:00-03', 'fechado') RETURNING id INTO caixa;
    INSERT INTO _ctx VALUES ('c1', c1), ('adm1', adm1), ('adm2', adm2), ('prof', prof), ('prof2', prof2);

    -- Entram: atendimento pago em agosto (comissão 80) e venda em agosto (comissão 16).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total,
                                     status, pago, valor_pago, data_pagamento, valor_comissao)
    VALUES (c1, cli, prof, s1, '2032-08-10 13:00:00-03', '2032-08-01 10:00:00-03', 400, 'concluido', true, 400,
            '2032-08-10 14:00:00-03', 80);
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, quantidade,
                                        valor_unitario, valor_total, valor_comissao_bruta, criado_em)
    VALUES (c1, prod, caixa, cli, prof, 2, 80, 160, 16, '2032-08-10 15:00:00-03');
    -- Ficam de fora: julho, cancelado, sem comissão e de outra profissional.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total,
                                     status, pago, valor_pago, data_pagamento, valor_comissao)
    VALUES (c1, cli, prof, s1, '2032-07-30 13:00:00-03', '2032-07-01 10:00:00-03', 400, 'concluido', true, 400, '2032-07-30 14:00:00-03', 80),
           (c1, cli, prof, s1, '2032-08-11 13:00:00-03', '2032-08-01 10:00:00-03', 400, 'cancelado', true, 400, '2032-08-11 14:00:00-03', 80),
           (c1, cli, prof, s1, '2032-08-12 13:00:00-03', '2032-08-01 10:00:00-03', 400, 'concluido', true, 400, '2032-08-12 14:00:00-03', 0),
           (c1, cli, prof2, s1, '2032-08-13 13:00:00-03', '2032-08-01 10:00:00-03', 400, 'concluido', true, 400, '2032-08-13 14:00:00-03', 80);
END $$;
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;
ALTER TABLE public.vendas_produtos ENABLE TRIGGER USER;

-- ── A pagar e fechar ────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('C1 a pagar: o atendimento pago e a venda do período, da profissional',
    (SELECT count(*) = 2 AND sum(comissao) = 96
       FROM public.comissao_a_pagar(pg_temp.id('c1'), pg_temp.id('prof'), '2032-08-01', '2032-08-31')));
SELECT pg_temp.ok('C2 data no futuro é recusada',
    pg_temp.erro(format($q$SELECT public.fechar_comissao(%L, %L, '2032-08-01', '2032-08-31', 'pix', current_date + 3)$q$,
                        pg_temp.id('c1'), pg_temp.id('prof'))) LIKE 'A data do pagamento%');
SELECT pg_temp.despesas('antes');
INSERT INTO _ctx SELECT 'fech', public.fechar_comissao(pg_temp.id('c1'), pg_temp.id('prof'), '2032-08-01', '2032-08-31',
                                                       'pix', current_date, 'Agosto');
SELECT pg_temp.ok('C3 depois de fechar, nada a pagar no período', pg_temp.a_pagar() = 0);
SELECT pg_temp.ok('C4 fechar de novo é recusado',
    pg_temp.erro(format($q$SELECT public.fechar_comissao(%L, %L, '2032-08-01', '2032-08-31', 'pix', current_date)$q$,
                        pg_temp.id('c1'), pg_temp.id('prof'))) LIKE 'Não há comissão a pagar%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('C5 fechamento com os totais e a despesa paga da comissão',
    (SELECT f.valor_total = 96 AND f.qtd_atendimentos = 1 AND f.qtd_produtos = 1 AND f.forma_pagamento = 'pix'
            AND c.despesa AND c.categoria = 'comissao' AND c.status_pagamento = 'pago' AND c.valor = 96
            AND c.profissional_id = pg_temp.id('prof')
       FROM public.comissoes_fechamentos f JOIN public.contas c ON c.id = f.conta_id
      WHERE f.id = pg_temp.id('fech')));
INSERT INTO _ctx SELECT 'conta', conta_id FROM public.comissoes_fechamentos WHERE id = pg_temp.id('fech');

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('C6 a despesa da comissão não se exclui pela tela de despesas',
    pg_temp.erro(format('SELECT public.excluir_despesa(%L)', pg_temp.id('conta'))) LIKE 'Esta despesa vem de um fechamento%');
SELECT pg_temp.ok('C7 nem se desfaz o pagamento por lá',
    pg_temp.erro(format('SELECT public.desfazer_pagamento_despesa(%L)', pg_temp.id('conta'))) LIKE 'Esta despesa vem de um fechamento%');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Quem vê ─────────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('V1 a profissional vê o próprio fechamento',
    EXISTS (SELECT 1 FROM public.comissoes_fechamentos WHERE id = pg_temp.id('fech')));
SELECT pg_temp.ok('V2 e os itens dele (recibo)',
    (SELECT count(*) = 2 FROM public.itens_fechamento_comissao(pg_temp.id('fech'))));
SELECT pg_temp.ok('V3 sem financeiro, não fecha',
    pg_temp.erro(format($q$SELECT public.fechar_comissao(%L, %L, '2032-07-01', '2032-07-31', 'pix', current_date)$q$,
                        pg_temp.id('c1'), pg_temp.id('prof'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('prof2'));
SELECT pg_temp.ok('V4 outra profissional não vê o fechamento nem os itens',
    NOT EXISTS (SELECT 1 FROM public.comissoes_fechamentos WHERE id = pg_temp.id('fech'))
    AND pg_temp.erro(format('SELECT * FROM public.itens_fechamento_comissao(%L)', pg_temp.id('fech'))) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('V5 admin de outra clínica não vê nem desfaz',
    NOT EXISTS (SELECT 1 FROM public.comissoes_fechamentos WHERE id = pg_temp.id('fech'))
    AND pg_temp.erro(format('SELECT public.desfazer_fechamento_comissao(%L)', pg_temp.id('fech'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('V6 ninguém grava a tabela direto',
    NOT has_table_privilege('authenticated', 'public.comissoes_fechamentos', 'INSERT')
    AND NOT has_function_privilege('anon', 'public.fechar_comissao(uuid,uuid,date,date,text,date,text)', 'EXECUTE'));

-- ── Resultado sem contar em dobro ───────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.despesas('depois');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('R1 a despesa da comissão (paga hoje) não muda as despesas do resultado',
    (SELECT a.total = d.total AND position('comissao' IN d.chaves) = 0
       FROM _desp a, _desp d WHERE a.quando = 'antes' AND d.quando = 'depois'),
    (SELECT string_agg(quando || '=' || total, ' ') FROM _desp));

-- ── Desfazer ────────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.desfazer_fechamento_comissao(pg_temp.id('fech'));
SELECT pg_temp.ok('D1 desfazer solta os itens', pg_temp.a_pagar() = 2);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D2 e apaga o fechamento e a despesa',
    NOT EXISTS (SELECT 1 FROM public.comissoes_fechamentos WHERE id = pg_temp.id('fech'))
    AND NOT EXISTS (SELECT 1 FROM public.contas WHERE id = pg_temp.id('conta')));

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
