-- ============================================================================
-- Etapa 6, item 11.2, PR A: orçamento e plano de tratamento
-- ----------------------------------------------------------------------------
-- Quem monta e quem lê, o total calculado no banco, a trava depois do envio,
-- o link sem login (ler, aprovar, recusar), a conversão em plano de
-- tratamento (modelo oculto + contrato), o modelo fora do catálogo e
-- protegido, os vencidos, cancelar, duplicar, a trava do plano de assinatura
-- e a exclusão da conta.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/orcamentos.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.anonimo() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
-- Depois do RESET ROLE: limpa o JWT.
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated, anon;
-- Roda o SQL e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
-- Conta linhas de uma consulta (como o papel atual).
CREATE FUNCTION pg_temp.contar(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v INT;
BEGIN
    EXECUTE p_sql INTO v;
    RETURN v;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.contar(TEXT) TO authenticated, anon;
-- Os itens de sempre: 3 sessões do serviço A a R$ 100, o pacote (2 sessões
-- do serviço B) a R$ 450 e 2 produtos a R$ 50. Subtotal R$ 850.
CREATE FUNCTION pg_temp.itens() RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_array(
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 3, 'valor_unitario', 100),
        jsonb_build_object('tipo', 'pacote', 'id', pg_temp.id('tpl'), 'quantidade', 1, 'valor_unitario', 450),
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 2, 'valor_unitario', 50));
$$;
GRANT EXECUTE ON FUNCTION pg_temp.itens() TO authenticated, anon;
-- Novo orçamento como o usuário atual (itens de sempre, sem desconto nem sinal).
CREATE FUNCTION pg_temp.novo(p_sinal INT DEFAULT NULL) RETURNS UUID LANGUAGE sql AS $$
    SELECT public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL, pg_temp.itens(),
                                   NULL, 0, NULL, p_sinal, NULL, NULL);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.novo(INT) TO authenticated, anon;
CREATE FUNCTION pg_temp.token(p_orc UUID) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT token FROM public.orcamentos WHERE id = p_orc;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; a1 UUID; a2 UUID; sA UUID; sB UUID; sC2 UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000112a1';
    fora UUID := '00000000-0000-4000-a000-0000000112a2';
    tpl UUID; prod UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO sB FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> sA ORDER BY nome LIMIT 1;
    SELECT id INTO sC2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR a1 IS NULL OR a2 IS NULL
       OR sA IS NULL OR sB IS NULL OR sC2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, p2, a1, a2);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.orcamento@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Paula Orçamento Teste"}'),
           ('00000000-0000-0000-0000-000000000000', fora, 'authenticated', 'authenticated',
            'cliente.fora@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cliente De Fora"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Paula Orçamento Teste', 'cliente.orcamento@exemplo.com', '11955551120', 'cliente'),
           (fora, 'Cliente De Fora', 'cliente.fora@exemplo.com', '11955551121', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio') ON CONFLICT DO NOTHING;

    -- Pacote do catálogo (2 sessões do serviço B) e um produto. O recurso do
    -- plano de assinatura não é o que se testa aqui.
    ALTER TABLE public.pacotes_templates DISABLE TRIGGER trg_feature_pacotes;
    ALTER TABLE public.produtos DISABLE TRIGGER trg_feature_produtos;
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote Teste Orçamento', 500, 2, true) RETURNING id INTO tpl;
    INSERT INTO public.pacote_servicos (pacote_id, servico_id, quantidade_sessoes) VALUES (tpl, sB, 2);
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, ativo)
    VALUES (c1, 'Protetor Teste Orçamento', 80, true) RETURNING id INTO prod;
    ALTER TABLE public.pacotes_templates ENABLE TRIGGER trg_feature_pacotes;
    ALTER TABLE public.produtos ENABLE TRIGGER trg_feature_produtos;

    -- Pagar online só vale com o pagamento online da clínica ligado (PR C1).
    PERFORM public.pagamento_salvar_segredos(c1, 'sandbox', 'chave-asaas-teste', 'token-webhook-teste', 'wh_teste');
    UPDATE public.pagamentos_config SET ativo = true, aceita_pix = true, aceita_cartao = true WHERE clinica_id = c1;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('a1', a1), ('a2', a2),
                            ('sA', sA), ('sB', sB), ('sC2', sC2), ('cli', cli), ('fora', fora),
                            ('tpl', tpl), ('prod', prod);
END $$;

-- ---------------------------------------------------------------------------
-- S. Salvar: quem pode, o que fica gravado e as contas
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx
SELECT 'o1', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL, pg_temp.itens(),
                                     'percentual', 10, NULL, 30, ' Plano para manchas. ', 'Nota só da equipe');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('S1 a profissional cria o orçamento: rascunho, ela responsável e autora, validade de 15 dias',
    (SELECT status = 'rascunho' AND profissional_id = pg_temp.id('p1') AND criado_por = pg_temp.id('p1')
            AND validade = public.fn_hoje_sp() + 15 AND sinal_percentual = 30
            AND observacoes = 'Plano para manchas.'
       FROM public.orcamentos WHERE id = pg_temp.id('o1')));
SELECT pg_temp.ok('S2 subtotal 850, 10% de desconto, total 765',
    (SELECT subtotal = 850 AND desconto_tipo = 'percentual' AND desconto_valor = 10 AND total = 765
       FROM public.orcamentos WHERE id = pg_temp.id('o1')),
    (SELECT format('%s %s %s', subtotal, desconto_valor, total) FROM public.orcamentos WHERE id = pg_temp.id('o1')));
SELECT pg_temp.ok('S3 o desconto se reparte nos itens (270 + 405 + 90 = 765)',
    (SELECT array_agg(valor_final ORDER BY ordem) = ARRAY[270, 405, 90]::numeric[]
       FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1')),
    (SELECT string_agg(valor_final::text, ' ' ORDER BY ordem) FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1')));
SELECT pg_temp.ok('S4 nome do catálogo e serviços congelados (pacote aberto: 2 sessões do serviço B)',
    (SELECT nome = 'Pacote Teste Orçamento'
            AND servicos = jsonb_build_array(jsonb_build_object(
                    'servico_id', pg_temp.id('sB'), 'nome', (SELECT nome FROM public.servicos WHERE id = pg_temp.id('sB')),
                    'sessoes', 2))
       FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1') AND tipo = 'pacote')
    AND (SELECT (servicos -> 0 ->> 'sessoes')::int = 3
           FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1') AND tipo = 'servico'));

-- Sem valor, vale o preço do catálogo. Desconto em R$ com sobra de arredondamento.
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx
SELECT 'o_arred', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL,
    jsonb_build_array(
        jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 1),
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 1, 'valor_unitario', 80),
        jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sB'), 'quantidade', 1, 'valor_unitario', 80)),
    'valor', 10, NULL, NULL, NULL, NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S5 sem valor no item vale o preço do catálogo (R$ 80)',
    (SELECT valor_unitario = 80 FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o_arred') AND tipo = 'produto'));
SELECT pg_temp.ok('S6 desconto de R$ 10 em 240: a soma dos itens fecha no total (230) mesmo com arredondamento',
    (SELECT total = 230 FROM public.orcamentos WHERE id = pg_temp.id('o_arred'))
    AND (SELECT sum(valor_final) = 230 FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o_arred')));

-- Editar o rascunho troca os itens.
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('S7 editar o rascunho devolve o mesmo id e troca os itens',
    public.salvar_orcamento(pg_temp.id('o_arred'), pg_temp.id('c1'), pg_temp.id('cli'), NULL,
        jsonb_build_array(jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 2, 'valor_unitario', 60)),
        NULL, 0, NULL, NULL, NULL, NULL) = pg_temp.id('o_arred')
    AND pg_temp.contar(format('SELECT count(*) FROM public.orcamento_itens WHERE orcamento_id = %L', pg_temp.id('o_arred'))) = 1
    AND pg_temp.contar(format('SELECT total::int FROM public.orcamentos WHERE id = %L', pg_temp.id('o_arred'))) = 120);

SELECT pg_temp.ok('S8 a profissional não põe outra como responsável',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, %L, pg_temp.itens())$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p2'))) LIKE 'Escolha uma profissional%');
SELECT pg_temp.ok('S9 cliente que não é da clínica é recusada',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, pg_temp.itens())$q$,
                        pg_temp.id('c1'), pg_temp.id('fora'))) LIKE 'Escolha uma cliente desta clínica%');
SELECT pg_temp.ok('S10 serviço de outra clínica é recusado',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, %L::jsonb)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'),
                        jsonb_build_array(jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sC2'))))) LIKE 'Confira os itens%');
SELECT pg_temp.ok('S11 serviço com 21 sessões é recusado',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, %L::jsonb)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'),
                        jsonb_build_array(jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sA'), 'quantidade', 21))))
    LIKE 'Confira os itens%');
SELECT pg_temp.ok('S12 o mesmo serviço passando de 20 sessões somando avulso e pacote é recusado',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, %L::jsonb)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'),
                        jsonb_build_array(jsonb_build_object('tipo', 'servico', 'id', pg_temp.id('sB'), 'quantidade', 19),
                                          jsonb_build_object('tipo', 'pacote', 'id', pg_temp.id('tpl'), 'quantidade', 1))))
    LIKE '%passou de 20 sessões%');
SELECT pg_temp.ok('S13 desconto em R$ acima dos itens, validade de 181 dias e sinal de 0% são recusados',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, pg_temp.itens(), 'valor', 851)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'Confira o desconto%'
    AND pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, pg_temp.itens(), NULL, 0, %L)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'), public.fn_hoje_sp() + 181)) LIKE 'A validade%'
    AND pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, pg_temp.itens(), NULL, 0, NULL, 0)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'O sinal%');
SELECT pg_temp.ok('S14 orçamento sem itens é recusado',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, '[]'::jsonb)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'Adicione pelo menos um item%');
SELECT pg_temp.ok('S15 o app não grava direto nas tabelas',
    pg_temp.erro(format($q$INSERT INTO public.orcamentos (clinica_id, cliente_id, validade) VALUES (%L, %L, current_date)$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'permission denied%'
    AND pg_temp.erro(format($q$UPDATE public.orcamentos SET total = 1 WHERE id = %L$q$, pg_temp.id('o1'))) LIKE 'permission denied%');
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- L. Quem lê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('L1 outra profissional não vê nem mexe no orçamento da colega',
    pg_temp.contar(format('SELECT count(*) FROM public.orcamentos WHERE id = %L', pg_temp.id('o1'))) = 0
    AND pg_temp.contar(format('SELECT count(*) FROM public.orcamento_itens WHERE orcamento_id = %L', pg_temp.id('o1'))) = 0
    AND pg_temp.erro(format($q$SELECT public.enviar_orcamento(%L)$q$, pg_temp.id('o1'))) LIKE 'Orçamento não encontrado%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('L2 o admin vê todos os orçamentos da clínica',
    pg_temp.contar(format('SELECT count(*) FROM public.orcamentos WHERE id = %L', pg_temp.id('o1'))) = 1
    AND pg_temp.contar(format('SELECT count(*) FROM public.orcamento_itens WHERE orcamento_id = %L', pg_temp.id('o1'))) = 3);
INSERT INTO _ctx
SELECT 'o_p2', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p2'), pg_temp.itens());
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('L3 o admin põe outra profissional como responsável',
    (SELECT profissional_id = pg_temp.id('p2') AND criado_por = pg_temp.id('a1')
       FROM public.orcamentos WHERE id = pg_temp.id('o_p2')));
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('L4 a responsável vê o orçamento que o admin fez para ela',
    pg_temp.contar(format('SELECT count(*) FROM public.orcamentos WHERE id = %L', pg_temp.id('o_p2'))) = 1);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('L5 admin de outra clínica não cria nem vê',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(NULL, %L, %L, NULL, pg_temp.itens())$q$,
                        pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'Só a equipe da clínica%'
    AND pg_temp.contar(format('SELECT count(*) FROM public.orcamentos WHERE id = %L', pg_temp.id('o1'))) = 0);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('L6 a cliente não lê a tabela (nem a nota interna) e não vê o rascunho em meus_orcamentos',
    pg_temp.contar(format('SELECT count(*) FROM public.orcamentos WHERE id = %L', pg_temp.id('o1'))) = 0
    AND pg_temp.contar(format('SELECT count(*) FROM public.meus_orcamentos() WHERE id = %L', pg_temp.id('o1'))) = 0);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- E. Enviar e a trava
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E1 enviar devolve o token do link',
    public.enviar_orcamento(pg_temp.id('o1')) = (SELECT token FROM public.orcamentos WHERE id = pg_temp.id('o1')));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('E2 enviado: situação, datas e hash do conteúdo gravados',
    (SELECT status = 'enviado' AND enviado_em IS NOT NULL AND ultimo_envio_em IS NOT NULL
            AND conteudo_hash = public.fn_orcamento_hash(id)
       FROM public.orcamentos WHERE id = pg_temp.id('o1')));
SELECT pg_temp.ok('E3 a cliente recebe a notificação no app com o link',
    EXISTS (SELECT 1 FROM public.notificacoes
             WHERE user_id = pg_temp.id('cli') AND tipo = 'orcamento'
               AND metadata ->> 'link' = '/orcamento/' || pg_temp.token(pg_temp.id('o1'))));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E4 enviado não se edita mais',
    pg_temp.erro(format($q$SELECT public.salvar_orcamento(%L, %L, %L, NULL, pg_temp.itens())$q$,
                        pg_temp.id('o1'), pg_temp.id('c1'), pg_temp.id('cli'))) LIKE 'Este orçamento já foi enviado%');
SELECT pg_temp.ok('E5 mandar de novo logo em seguida é recusado',
    pg_temp.erro(format($q$SELECT public.enviar_orcamento(%L)$q$, pg_temp.id('o1'))) LIKE 'Este orçamento foi enviado há pouco%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('E6 a trava vale até para o banco: total, validade e itens não mudam depois do envio',
    pg_temp.erro(format($q$UPDATE public.orcamentos SET total = 1 WHERE id = %L$q$, pg_temp.id('o1'))) LIKE '%não pode ser alterado%'
    AND pg_temp.erro(format($q$UPDATE public.orcamentos SET validade = validade + 1 WHERE id = %L$q$, pg_temp.id('o1'))) LIKE '%não pode ser alterado%'
    AND pg_temp.erro(format($q$UPDATE public.orcamento_itens SET valor_final = 1 WHERE orcamento_id = %L$q$, pg_temp.id('o1'))) LIKE '%não pode ser alterado%'
    AND pg_temp.erro(format($q$DELETE FROM public.orcamento_itens WHERE orcamento_id = %L$q$, pg_temp.id('o1'))) LIKE '%não pode ser alterado%'
    AND pg_temp.erro(format($q$INSERT INTO public.orcamento_itens (orcamento_id, clinica_id, tipo, nome, quantidade, valor_unitario, valor_bruto, valor_final)
                               VALUES (%L, %L, 'servico', 'x', 1, 1, 1, 1)$q$, pg_temp.id('o1'), pg_temp.id('c1'))) LIKE '%não pode ser alterado%');

-- ---------------------------------------------------------------------------
-- T. Link sem login
-- ---------------------------------------------------------------------------
INSERT INTO _ctx VALUES ('tok1', pg_temp.token(pg_temp.id('o1')));
INSERT INTO _ctx VALUES ('tok_rascunho', pg_temp.token(pg_temp.id('o_arred')));

SELECT pg_temp.anonimo();
SELECT pg_temp.ok('T1 sem login, o link mostra o orçamento: só o primeiro nome, itens, total e sinal',
    (SELECT j ->> 'status' = 'enviado' AND j ->> 'cliente_primeiro_nome' = 'Paula'
            AND (j ->> 'total')::numeric = 765 AND (j ->> 'valor_sinal')::numeric = 229.50
            AND jsonb_array_length(j -> 'itens') = 3
            AND NOT (j ? 'nota_interna') AND NOT (j ? 'cliente_id') AND NOT (j::text LIKE '%exemplo.com%')
       FROM (SELECT public.orcamento_por_token(pg_temp.id('tok1')) AS j) x),
    (SELECT public.orcamento_por_token(pg_temp.id('tok1'))::text));
SELECT pg_temp.ok('T2 rascunho e token inventado não aparecem',
    public.orcamento_por_token(pg_temp.id('tok_rascunho')) IS NULL
    AND public.orcamento_por_token(gen_random_uuid()) IS NULL);
SELECT pg_temp.ok('T3 aprovar pede o nome completo e, com sinal, a forma de pagar',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Paula')$q$, pg_temp.id('tok1'))) LIKE 'Digite o seu nome completo%'
    AND pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Paula Teste')$q$, pg_temp.id('tok1'))) LIKE 'Escolha como vai pagar%');
SELECT pg_temp.ok('T4 aprovar pagando na clínica devolve "aprovado"',
    public.responder_orcamento(pg_temp.id('tok1'), true, '  Paula   Orçamento Teste ', 'clinica') = 'aprovado');
SELECT pg_temp.ok('T5 responder de novo é recusado',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, false)$q$, pg_temp.id('tok1'))) LIKE 'Este orçamento já foi respondido%');
SELECT pg_temp.ok('T6 o anônimo não lê a tabela',
    pg_temp.erro('SELECT count(*) FROM public.orcamentos') LIKE 'permission denied%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('T7 aceite gravado: nome arrumado, data, hash do que foi enviado e escolha na clínica',
    (SELECT status = 'aprovado' AND aceite_nome = 'Paula Orçamento Teste' AND respondido_em IS NOT NULL
            AND aceite_hash = conteudo_hash AND pagamento_escolha = 'clinica'
       FROM public.orcamentos WHERE id = pg_temp.id('o1')));
INSERT INTO _ctx SELECT 'contrato', pacote_contratado_id FROM public.orcamentos WHERE id = pg_temp.id('o1');
INSERT INTO _ctx SELECT 'oculto', template_id FROM public.pacotes_contratados WHERE id = pg_temp.id('contrato');
SELECT pg_temp.ok('T8 nasce o contrato: valor dos serviços e pacotes com desconto (675), 5 sessões, pagar na clínica',
    (SELECT cliente_id = pg_temp.id('cli') AND clinica_id = pg_temp.id('c1') AND profissional_id = pg_temp.id('p1')
            AND valor_pago = 675 AND sessoes_totais = 5 AND status = 'ativo' AND NOT pago
            AND pagamento_escolha = 'clinica'
       FROM public.pacotes_contratados WHERE id = pg_temp.id('contrato')),
    (SELECT format('%s %s %s', valor_pago, sessoes_totais, pagamento_escolha)
       FROM public.pacotes_contratados WHERE id = pg_temp.id('contrato')));
SELECT pg_temp.ok('T9 o modelo oculto: inativo, do orçamento, com os serviços A (3) e B (2) e a responsável ligada',
    (SELECT NOT ativo AND orcamento_id = pg_temp.id('o1') AND titulo = 'Plano de tratamento' AND quantidade_sessoes = 5
       FROM public.pacotes_templates WHERE id = pg_temp.id('oculto'))
    AND (SELECT count(*) = 2 AND bool_and((servico_id = pg_temp.id('sA') AND quantidade_sessoes = 3)
                                          OR (servico_id = pg_temp.id('sB') AND quantidade_sessoes = 2))
           FROM public.pacote_servicos WHERE pacote_id = pg_temp.id('oculto'))
    AND EXISTS (SELECT 1 FROM public.profissional_pacotes
                 WHERE pacote_id = pg_temp.id('oculto') AND profissional_id = pg_temp.id('p1')));
SELECT pg_temp.ok('T10 a responsável é avisada da aprovação',
    EXISTS (SELECT 1 FROM public.notificacoes
             WHERE user_id = pg_temp.id('p1') AND tipo = 'orcamento' AND titulo = 'Orçamento aprovado'
               AND metadata ->> 'orcamentoId' = pg_temp.id('o1')::text));
SELECT pg_temp.ok('T11 converter de novo não cria outro contrato',
    public.fn_orcamento_converter(pg_temp.id('o1'), 'clinica') = pg_temp.id('contrato')
    AND (SELECT count(*) = 1 FROM public.pacotes_templates WHERE orcamento_id = pg_temp.id('o1')));

-- ---------------------------------------------------------------------------
-- P. O modelo oculto fora do catálogo e protegido
-- ---------------------------------------------------------------------------
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('P1 sem login: o catálogo aparece, o modelo oculto não',
    pg_temp.contar(format('SELECT count(*) FROM public.pacotes_templates WHERE id = %L', pg_temp.id('tpl'))) = 1
    AND pg_temp.contar(format('SELECT count(*) FROM public.pacotes_templates WHERE id = %L', pg_temp.id('oculto'))) = 0
    AND pg_temp.contar(format('SELECT count(*) FROM public.pacote_servicos WHERE pacote_id = %L', pg_temp.id('oculto'))) = 0);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('fora'));
SELECT pg_temp.ok('P2 outra cliente não vê o modelo oculto',
    pg_temp.contar(format('SELECT count(*) FROM public.pacotes_templates WHERE id = %L', pg_temp.id('oculto'))) = 0);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('P3 a dona do contrato vê o modelo e os serviços dele (tela do pacote)',
    pg_temp.contar(format('SELECT count(*) FROM public.pacotes_templates WHERE id = %L', pg_temp.id('oculto'))) = 1
    AND pg_temp.contar(format('SELECT count(*) FROM public.pacote_servicos WHERE pacote_id = %L', pg_temp.id('oculto'))) = 2);
SELECT pg_temp.ok('P4 a cliente vê o orçamento aprovado em meus_orcamentos',
    pg_temp.contar(format($q$SELECT count(*) FROM public.meus_orcamentos() WHERE id = %L AND status = 'aprovado'$q$,
                          pg_temp.id('o1'))) = 1);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P5 o admin não muda, não apaga nem mexe nos serviços do modelo oculto',
    pg_temp.erro(format($q$UPDATE public.pacotes_templates SET valor_total = 1 WHERE id = %L$q$, pg_temp.id('oculto'))) LIKE '%não pode ser alterado aqui%'
    AND pg_temp.erro(format($q$DELETE FROM public.pacotes_templates WHERE id = %L$q$, pg_temp.id('oculto'))) LIKE '%não pode ser alterado aqui%'
    AND pg_temp.erro(format($q$DELETE FROM public.pacote_servicos WHERE pacote_id = %L$q$, pg_temp.id('oculto'))) LIKE '%não pode ser alterado aqui%'
    AND pg_temp.erro(format($q$INSERT INTO public.pacote_servicos (pacote_id, servico_id) VALUES (%L, %L)$q$,
                            pg_temp.id('oculto'), pg_temp.id('sA'))) LIKE '%não pode ser alterado aqui%');
SELECT pg_temp.ok('P6 o admin não cria um modelo "oculto" pelo app',
    pg_temp.erro(format($q$INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, orcamento_id)
                           VALUES (%L, 'x', 1, 1, %L)$q$, pg_temp.id('c1'), pg_temp.id('o_p2'))) LIKE '%não pode ser alterado aqui%');
SELECT pg_temp.ok('P7 o admin continua mudando o pacote normal do catálogo',
    pg_temp.erro(format($q$UPDATE public.pacotes_templates SET descricao = 'ok' WHERE id = %L$q$, pg_temp.id('tpl'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- R. Outras respostas: sinal online, recusa, só produtos, vencido, cancelado
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'o_online', pg_temp.novo(50);
INSERT INTO _ctx SELECT 'o_recusa', pg_temp.novo();
INSERT INTO _ctx SELECT 'o_venc', pg_temp.novo();
INSERT INTO _ctx SELECT 'o_canc', pg_temp.novo();
INSERT INTO _ctx SELECT 'o_integral', pg_temp.novo();
INSERT INTO _ctx
SELECT 'o_prod', public.salvar_orcamento(NULL, pg_temp.id('c1'), pg_temp.id('cli'), NULL,
    jsonb_build_array(jsonb_build_object('tipo', 'produto', 'id', pg_temp.id('prod'), 'quantidade', 1)));
SELECT public.enviar_orcamento(pg_temp.id(k)) FROM unnest(ARRAY['o_online', 'o_recusa', 'o_venc', 'o_canc', 'o_prod', 'o_integral']) k;
RESET ROLE;
SELECT pg_temp.dono();

INSERT INTO _ctx SELECT 'tok_' || substr(k, 3), pg_temp.token(pg_temp.id(k))
  FROM unnest(ARRAY['o_online', 'o_recusa', 'o_venc', 'o_canc', 'o_prod', 'o_integral']) k;

-- Vencido: a validade passou (o teste mexe sem a trava).
ALTER TABLE public.orcamentos DISABLE TRIGGER trg_orcamentos_trava;
UPDATE public.orcamentos SET validade = public.fn_hoje_sp() - 1 WHERE id = pg_temp.id('o_venc');
ALTER TABLE public.orcamentos ENABLE TRIGGER trg_orcamentos_trava;

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT public.cancelar_orcamento(pg_temp.id('o_canc'));
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.anonimo();
SELECT pg_temp.ok('R1 com sinal, escolher pagar online deixa aguardando o sinal',
    public.responder_orcamento(pg_temp.id('tok_online'), true, 'Paula Teste', 'online') = 'aguardando_pagamento');
SELECT pg_temp.ok('R1b sem sinal, a cliente também pode pagar tudo online',
    public.responder_orcamento(pg_temp.id('tok_integral'), true, 'Paula Teste', 'online') = 'aguardando_pagamento');
SELECT pg_temp.ok('R1c forma de pagar desconhecida é recusada',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Paula Teste', 'boleto')$q$, pg_temp.id('tok_prod')))
        LIKE 'Escolha como vai pagar%');
SELECT pg_temp.ok('R2 recusar com motivo',
    public.responder_orcamento(pg_temp.id('tok_recusa'), false, NULL, NULL, 'Achei caro.') = 'recusado');
SELECT pg_temp.ok('R3 vencido não aceita resposta e o link mostra "vencido"',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Paula Teste')$q$, pg_temp.id('tok_venc')))
        LIKE 'Este orçamento venceu%'
    AND public.orcamento_por_token(pg_temp.id('tok_venc')) ->> 'status' = 'vencido');
SELECT pg_temp.ok('R4 cancelado não aceita resposta',
    pg_temp.erro(format($q$SELECT public.responder_orcamento(%L, true, 'Paula Teste')$q$, pg_temp.id('tok_canc')))
        LIKE 'Este orçamento não está mais disponível%');
SELECT pg_temp.ok('R5 só produtos: aprova sem contrato',
    public.responder_orcamento(pg_temp.id('tok_prod'), true, 'Paula Teste') = 'aprovado');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('R6 aguardando o sinal: escolha online gravada e ainda sem contrato nem modelo',
    (SELECT status = 'aguardando_pagamento' AND pagamento_escolha = 'online' AND pacote_contratado_id IS NULL
       FROM public.orcamentos WHERE id = pg_temp.id('o_online'))
    AND NOT EXISTS (SELECT 1 FROM public.pacotes_templates WHERE orcamento_id = pg_temp.id('o_online')));
SELECT pg_temp.ok('R6b pagar tudo online: escolha online, sem sinal e sem contrato ainda',
    (SELECT status = 'aguardando_pagamento' AND pagamento_escolha = 'online' AND sinal_percentual IS NULL
            AND pacote_contratado_id IS NULL
       FROM public.orcamentos WHERE id = pg_temp.id('o_integral')));
SELECT pg_temp.ok('R7 recusado: motivo gravado, sem contrato, e a responsável avisada',
    (SELECT status = 'recusado' AND recusa_motivo = 'Achei caro.' AND pacote_contratado_id IS NULL
            AND aceite_nome IS NULL
       FROM public.orcamentos WHERE id = pg_temp.id('o_recusa'))
    AND EXISTS (SELECT 1 FROM public.notificacoes
                 WHERE user_id = pg_temp.id('p1') AND titulo = 'Orçamento recusado'
                   AND metadata ->> 'orcamentoId' = pg_temp.id('o_recusa')::text));
SELECT pg_temp.ok('R8 só produtos: aprovado sem contrato',
    (SELECT status = 'aprovado' AND pacote_contratado_id IS NULL FROM public.orcamentos WHERE id = pg_temp.id('o_prod')));
SELECT pg_temp.ok('R9 a resposta não muda depois (nem pelo banco)',
    pg_temp.erro(format($q$UPDATE public.orcamentos SET recusa_motivo = 'outro' WHERE id = %L$q$, pg_temp.id('o_recusa'))) LIKE '%não pode ser alterado%');

-- Em outra instrução: a mesma consulta não enxerga o que a função mudou.
CREATE TEMP TABLE _vencidos AS SELECT public.fn_vencer_orcamentos() AS n;
SELECT pg_temp.ok('R10 o cron marca os vencidos (enviado e aguardando sinal fora da validade)',
    (SELECT n >= 1 FROM _vencidos)
    AND (SELECT status = 'vencido' FROM public.orcamentos WHERE id = pg_temp.id('o_venc')));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('R11 orçamento aprovado, recusado ou vencido não se cancela',
    pg_temp.erro(format($q$SELECT public.cancelar_orcamento(%L)$q$, pg_temp.id('o1'))) LIKE 'Este orçamento já foi respondido%'
    AND pg_temp.erro(format($q$SELECT public.cancelar_orcamento(%L)$q$, pg_temp.id('o_recusa'))) LIKE 'Este orçamento já foi respondido%'
    AND pg_temp.erro(format($q$SELECT public.cancelar_orcamento(%L)$q$, pg_temp.id('o_venc'))) LIKE 'Este orçamento já foi respondido%');

-- ---------------------------------------------------------------------------
-- D. Duplicar
-- ---------------------------------------------------------------------------
INSERT INTO _ctx SELECT 'o_dup_origem', pg_temp.novo();
SELECT public.enviar_orcamento(pg_temp.id('o_dup_origem'));
INSERT INTO _ctx SELECT 'o_dup', public.duplicar_orcamento(pg_temp.id('o_dup_origem'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D1 duplicar um enviado cria um rascunho igual, com validade nova, e cancela o antigo',
    (SELECT status = 'rascunho' AND origem_id = pg_temp.id('o_dup_origem') AND total = 850
            AND validade = public.fn_hoje_sp() + 15 AND token <> pg_temp.token(pg_temp.id('o_dup_origem'))
            AND enviado_em IS NULL AND conteudo_hash IS NULL
       FROM public.orcamentos WHERE id = pg_temp.id('o_dup'))
    AND (SELECT count(*) = 3 FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o_dup'))
    AND (SELECT status = 'cancelado' FROM public.orcamentos WHERE id = pg_temp.id('o_dup_origem')));
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'o_dup2', public.duplicar_orcamento(pg_temp.id('o1'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D2 duplicar um aprovado não mexe nele',
    (SELECT status = 'aprovado' FROM public.orcamentos WHERE id = pg_temp.id('o1'))
    AND (SELECT status = 'rascunho' FROM public.orcamentos WHERE id = pg_temp.id('o_dup2')));
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('D3 outra profissional não duplica nem cancela o orçamento da colega',
    pg_temp.erro(format($q$SELECT public.duplicar_orcamento(%L)$q$, pg_temp.id('o1'))) LIKE 'Orçamento não encontrado%'
    AND pg_temp.erro(format($q$SELECT public.cancelar_orcamento(%L)$q$, pg_temp.id('o_dup'))) LIKE 'Orçamento não encontrado%');
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- G. Trava do plano de assinatura (recurso "pacotes_produtos")
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx SELECT 'o_plano', pg_temp.novo();
SELECT public.enviar_orcamento(pg_temp.id('o_plano'));
INSERT INTO _ctx SELECT 'o_plano_rasc', pg_temp.novo();
RESET ROLE;
SELECT pg_temp.dono();
INSERT INTO _ctx SELECT 'tok_plano', pg_temp.token(pg_temp.id('o_plano'));

-- O plano da clínica perde o recurso (só nesta transação).
CREATE TEMP TABLE _plano_antes AS
SELECT pa.id, pa.recursos_codigos FROM public.planos_assinatura pa
  JOIN public.assinaturas_clinicas ac ON ac.plano_id = pa.id
 WHERE ac.clinica_id = pg_temp.id('c1');
UPDATE public.planos_assinatura SET recursos_codigos = '{}' WHERE id IN (SELECT id FROM _plano_antes);

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('G1 sem o recurso no plano, não se monta, não se envia e não se duplica orçamento',
    pg_temp.erro('SELECT pg_temp.novo()') LIKE 'plan_feature_required:pacotes_produtos%'
    AND pg_temp.erro(format($q$SELECT public.enviar_orcamento(%L)$q$, pg_temp.id('o_plano_rasc'))) LIKE 'plan_feature_required:pacotes_produtos%'
    AND pg_temp.erro(format($q$SELECT public.duplicar_orcamento(%L)$q$, pg_temp.id('o_plano'))) LIKE 'plan_feature_required:pacotes_produtos%',
    pg_temp.erro('SELECT pg_temp.novo()'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('G2 o orçamento que já tinha sido enviado continua valendo: a cliente aprova',
    public.responder_orcamento(pg_temp.id('tok_plano'), true, 'Paula Teste', 'clinica') = 'aprovado');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G3 e o contrato do plano de tratamento nasce',
    (SELECT pacote_contratado_id IS NOT NULL FROM public.orcamentos WHERE id = pg_temp.id('o_plano')));
UPDATE public.planos_assinatura pa SET recursos_codigos = a.recursos_codigos FROM _plano_antes a WHERE pa.id = a.id;

-- ---------------------------------------------------------------------------
-- X. Exclusão da conta da cliente
-- ---------------------------------------------------------------------------
DELETE FROM auth.users WHERE id = pg_temp.id('cli');
DELETE FROM public.perfis WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X1 a exclusão da conta leva os orçamentos, os itens, o contrato e o modelo oculto',
    NOT EXISTS (SELECT 1 FROM public.orcamentos WHERE cliente_id = pg_temp.id('cli'))
    AND NOT EXISTS (SELECT 1 FROM public.orcamento_itens WHERE orcamento_id = pg_temp.id('o1'))
    AND NOT EXISTS (SELECT 1 FROM public.pacotes_contratados WHERE id = pg_temp.id('contrato'))
    AND NOT EXISTS (SELECT 1 FROM public.pacotes_templates WHERE id = pg_temp.id('oculto'))
    AND EXISTS (SELECT 1 FROM public.pacotes_templates WHERE id = pg_temp.id('tpl')));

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
    -- As falhas também vão na primeira linha: o log do CI só mostra ela.
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s) %\n%', v_total, v_falhas,
        COALESCE((SELECT string_agg(teste || COALESCE(' (' || detalhe || ')', ''), ' | ' ORDER BY n)
                    FROM _res WHERE NOT ok), ''), v_lista;
END $$;
