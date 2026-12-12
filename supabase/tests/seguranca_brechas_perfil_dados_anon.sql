-- ============================================================================
-- Segurança: brechas que a auditoria deixou para depois
-- ----------------------------------------------------------------------------
-- G: quem tem tipo global 'admin' (por exemplo, ex-admin rebaixado a
--    profissional) editava a si mesmo: mudava a própria comissão, as
--    observações internas e se reativava.
-- A: visitante sem login (e cliente de outra clínica) lia clinicas.cpf_cnpj
--    e o custo e a comissão dos produtos.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_brechas_perfil_dados_anon.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.como_anon() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Número de linhas que a consulta devolve (-1 se der erro).
CREATE FUNCTION pg_temp.linhas(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v INT;
BEGIN
    EXECUTE 'SELECT count(*) FROM (' || p_sql || ') q' INTO v;
    RETURN v;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END;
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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; caixa UUID; prod UUID;
    exadm UUID := '00000000-0000-4000-a000-0000000006a1';  -- tipo global admin, hoje profissional
    cli   UUID := '00000000-0000-4000-a000-0000000006a2';  -- cliente que comprou
    fora  UUID := '00000000-0000-4000-a000-0000000006a3';  -- cliente sem vínculo
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated',
           x.email, '', now(), now(), now(), '{}', '{}'
      FROM (VALUES (exadm, 'ex.admin.brecha@seguranca.test'), (cli, 'cliente.brecha@seguranca.test'),
                   (fora, 'fora.brecha@seguranca.test')) AS x(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (exadm, 'Ex Admin Brecha', 'ex.admin.brecha@seguranca.test', 'admin'),
           (cli,   'Cliente Brecha', 'cliente.brecha@seguranca.test', 'cliente'),
           (fora,  'Fora Brecha', 'fora.brecha@seguranca.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo, nome_completo = EXCLUDED.nome_completo;
    UPDATE public.perfis
       SET ativo = false, comissao_agendamentos_percentual = 10, comissao_produtos_percentual = 5,
           observacoes_internas = 'nota da clínica'
     WHERE id = exadm;
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
    VALUES (exadm, c1, 'profissional', true);

    UPDATE public.clinicas SET cpf_cnpj = '11222333000181' WHERE id = c1;

    INSERT INTO public.produtos (clinica_id, nome, preco_venda, preco_custo, comissao_percentual, estoque_atual)
    VALUES (c1, 'Produto brecha', 100, 40, 15, 10) RETURNING id INTO prod;
    INSERT INTO public.caixas (clinica_id, usuario_id, status) VALUES (c1, a1, 'aberto') RETURNING id INTO caixa;
    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id,
                                        quantidade, valor_unitario, valor_total, forma_pagamento)
    VALUES (c1, prod, caixa, cli, p1, 1, 100, 100, 'pix');

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('exadm', exadm),
                            ('cli', cli), ('fora', fora), ('prod', prod);
END $$;

-- ===========================================================================
-- G: autoedição de quem tem tipo global admin
-- ===========================================================================
SELECT pg_temp.como(pg_temp.id('exadm'));
UPDATE public.perfis
   SET ativo = true, comissao_agendamentos_percentual = 90, comissao_produtos_percentual = 90,
       observacoes_internas = 'apagada', nome_completo = 'Ex Admin Editado'
 WHERE id = auth.uid();
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('G1 não se reativa sozinho',
    (SELECT NOT ativo FROM public.perfis WHERE id = pg_temp.id('exadm')));
SELECT pg_temp.ok('G2 não muda a própria comissão',
    (SELECT comissao_agendamentos_percentual = 10 AND comissao_produtos_percentual = 5
       FROM public.perfis WHERE id = pg_temp.id('exadm')));
SELECT pg_temp.ok('G3 não mexe nas observações internas',
    (SELECT observacoes_internas = 'nota da clínica' FROM public.perfis WHERE id = pg_temp.id('exadm')));
SELECT pg_temp.ok('G4 o nome continua editável',
    (SELECT nome_completo = 'Ex Admin Editado' FROM public.perfis WHERE id = pg_temp.id('exadm')));

-- O admin da clínica continua ajustando a comissão da equipe.
SELECT pg_temp.como(pg_temp.id('a1'));
-- Desde a auditoria de 12/12 (V1) a comissão é do vínculo com a clínica.
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 20
 WHERE profissional_id = pg_temp.id('exadm') AND clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('G5 o admin da clínica ainda ajusta a comissão da equipe',
    (SELECT comissao_agendamentos_percentual = 20 FROM public.profissional_clinicas
      WHERE profissional_id = pg_temp.id('exadm') AND clinica_id = pg_temp.id('c1')));

-- ===========================================================================
-- A: dados internos de clínica e produto
-- ===========================================================================
SELECT pg_temp.como_anon();
SELECT pg_temp.ok('A1 visitante não lê o CPF/CNPJ da clínica',
    pg_temp.linhas($q$SELECT cpf_cnpj FROM public.clinicas WHERE cpf_cnpj IS NOT NULL$q$) <= 0);
SELECT pg_temp.ok('A2 visitante ainda vê a vitrine da clínica',
    pg_temp.linhas($q$SELECT id, nome_comercial, slug, cidade, uf, logo_url FROM public.clinicas WHERE slug = 'bella-estetica'$q$) = 1);
SELECT pg_temp.ok('A3 visitante não lê custo nem comissão de produto',
    pg_temp.linhas($q$SELECT preco_custo, comissao_percentual FROM public.produtos$q$) <= 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('fora'));
SELECT pg_temp.ok('A4 cliente logado não lê o CPF/CNPJ da clínica',
    pg_temp.linhas($q$SELECT cpf_cnpj FROM public.clinicas WHERE cpf_cnpj IS NOT NULL$q$) <= 0);
SELECT pg_temp.ok('A5 cliente logado ainda vê a vitrine da clínica',
    pg_temp.linhas($q$SELECT id, nome_comercial, slug FROM public.clinicas WHERE slug = 'bella-estetica'$q$) = 1);
SELECT pg_temp.ok('A6 cliente de fora não lê os produtos da clínica',
    pg_temp.linhas($q$SELECT preco_custo FROM public.produtos WHERE clinica_id = (SELECT v FROM _ctx WHERE k = 'c1')$q$) <= 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('A7 cliente vê as próprias compras com o nome do produto',
    pg_temp.linhas($q$SELECT 1 FROM public.minhas_compras_produtos() WHERE produto_nome = 'Produto brecha'$q$) = 1,
    pg_temp.chamar($q$SELECT public.minhas_compras_produtos()$q$));
SELECT pg_temp.ok('A8 cliente não lê o custo do produto que comprou',
    pg_temp.linhas($q$SELECT preco_custo FROM public.produtos WHERE id = (SELECT v FROM _ctx WHERE k = 'prod')$q$) <= 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('A9 a lista de compras do cliente não traz comissão',
    EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'minhas_compras_produtos')
    AND NOT EXISTS (SELECT 1 FROM pg_proc p
                     WHERE p.proname = 'minhas_compras_produtos'
                       AND pg_get_function_result(p.oid) ILIKE '%comiss%'));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A10 a equipe continua vendo os produtos da clínica',
    pg_temp.linhas($q$SELECT preco_custo FROM public.produtos WHERE id = (SELECT v FROM _ctx WHERE k = 'prod')$q$) = 1);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- O upsert do app (INSERT ... ON CONFLICT ... RETURNING *) segue funcionando.
SELECT pg_temp.como(pg_temp.id('a1'));
CREATE TEMP TABLE _upsert AS
SELECT pg_temp.chamar(format($q$INSERT INTO public.produtos (id, clinica_id, nome, preco_venda, preco_custo, comissao_percentual)
                               VALUES (%L, %L, 'Produto brecha', 110, 45, 12)
                               ON CONFLICT (id) DO UPDATE SET preco_venda = EXCLUDED.preco_venda,
                                   preco_custo = EXCLUDED.preco_custo, comissao_percentual = EXCLUDED.comissao_percentual
                               RETURNING *$q$, pg_temp.id('prod'), pg_temp.id('c1'))) AS erro;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('A11 o admin edita o produto pelo upsert do app',
    (SELECT erro IS NULL FROM _upsert), (SELECT erro FROM _upsert));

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
