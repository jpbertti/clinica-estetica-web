-- ============================================================================
-- Etapa 6, item 11.3, PR D: mapa de aplicação na evolução
-- ----------------------------------------------------------------------------
-- O mapa é gravado pela salvar_evolucao: pontos normalizados, só nos desenhos
-- conhecidos, com um produto da própria evolução; a trava de 24 h vale para ele;
-- a cliente não recebe o mapa.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/evolucao_mapa.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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
-- Salva a evolução do atendimento 'ag' com um produto (Toxina 100U) e o mapa dado.
CREATE FUNCTION pg_temp.salvar(p_mapa TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format(
        $q$SELECT public.salvar_evolucao(%L, 'Toxina.', ARRAY['Testa'], '[]'::jsonb, NULL, NULL,
             '[{"produto": "Toxina 100U", "lote": "C3456A", "validade": null, "quantidade": 24, "unidade": "U"}]'::jsonb,
             %L::jsonb)$q$,
        (SELECT v FROM _ctx WHERE k = 'ag'), p_mapa));
$$;
GRANT EXECUTE ON FUNCTION pg_temp.salvar(TEXT) TO authenticated;
CREATE FUNCTION pg_temp.mapa() RETURNS JSONB LANGUAGE sql AS $$
    SELECT mapa FROM public.evolucoes WHERE agendamento_id = (SELECT v FROM _ctx WHERE k = 'ag');
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; ag UUID;
    cli UUID := '00000000-0000-4000-a000-0000000113d1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id = p1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.mapa@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cliente Mapa"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Mapa', 'cliente.mapa@exemplo.com', '11955551131', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, criado_em)
    VALUES (c1, cli, p1, s1, timestamptz '2020-03-02 09:00:00-03', 100, 'concluido', timestamptz '2020-03-01 09:00:00-03')
    RETURNING id INTO ag;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('cli', cli), ('ag', ag);
END $$;

-- ---------------------------------------------------------------------------
-- M. Mapa de aplicação
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M1 a profissional grava a evolução com o mapa',
    pg_temp.salvar('[{"vista": "rosto", "x": 50.04, "y": 22.96, "produto": " Toxina 100U ", "quantidade": 4, "unidade": "U"},
                     {"vista": "rosto", "x": 40, "y": 25, "produto": "Toxina 100U", "quantidade": null, "unidade": ""},
                     {"vista": "corpo_costas", "x": 0, "y": 100, "produto": "Toxina 100U", "quantidade": 2.555, "unidade": "U"}]') IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('M2 pontos normalizados: x e y com uma casa, produto sem espaço, quantidade com duas casas, unidade vazia vira nula',
    pg_temp.mapa() = '[{"vista": "rosto", "x": 50.0, "y": 23.0, "produto": "Toxina 100U", "quantidade": 4, "unidade": "U"},
                       {"vista": "rosto", "x": 40, "y": 25, "produto": "Toxina 100U", "quantidade": null, "unidade": null},
                       {"vista": "corpo_costas", "x": 0, "y": 100, "produto": "Toxina 100U", "quantidade": 2.56, "unidade": "U"}]'::jsonb,
    pg_temp.mapa()::text);

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M3 desenho que não existe é recusado',
    pg_temp.salvar('[{"vista": "mao", "x": 10, "y": 10, "produto": "Toxina 100U"}]') LIKE 'Confira o mapa%');
SELECT pg_temp.ok('M4 ponto fora do desenho (x ou y fora de 0 a 100) é recusado',
    pg_temp.salvar('[{"vista": "rosto", "x": 100.1, "y": 10, "produto": "Toxina 100U"}]') LIKE 'Confira o mapa%'
    AND pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": -1, "produto": "Toxina 100U"}]') LIKE 'Confira o mapa%');
SELECT pg_temp.ok('M5 produto que não está na evolução é recusado',
    pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": 10, "produto": "Ácido hialurônico"}]') LIKE 'Confira o mapa%');
SELECT pg_temp.ok('M6 coordenada em texto, quantidade negativa e unidade estranha são recusadas',
    pg_temp.salvar('[{"vista": "rosto", "x": "10", "y": 10, "produto": "Toxina 100U"}]') LIKE 'Confira o mapa%'
    AND pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": 10, "produto": "Toxina 100U", "quantidade": -2}]') LIKE 'Confira o mapa%'
    AND pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": 10, "produto": "Toxina 100U", "unidade": "litro"}]') LIKE 'Confira o mapa%');
SELECT pg_temp.ok('M7 mais de 200 pontos é recusado',
    pg_temp.salvar((SELECT jsonb_agg(jsonb_build_object('vista', 'rosto', 'x', 10, 'y', 10, 'produto', 'Toxina 100U'))
                      FROM generate_series(1, 201))::text) LIKE 'Confira o mapa%');
SELECT pg_temp.ok('M8 mapa que não é lista é recusado',
    pg_temp.salvar('{"vista": "rosto"}') LIKE 'Confira o mapa%');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('M9 o mapa recusado não muda o que estava gravado',
    jsonb_array_length(pg_temp.mapa()) = 3);

-- A chamada antiga (7 parâmetros) continua funcionando e grava o mapa vazio.
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M10 a chamada sem o mapa (7 parâmetros) não fica ambígua',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'Toxina.', ARRAY['Testa'], '[]'::jsonb, NULL, NULL, '[]'::jsonb)$q$,
                        pg_temp.id('ag'))) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('M11 sem o mapa, a evolução fica com a lista vazia',
    pg_temp.mapa() = '[]'::jsonb);

-- Trava de 24 h: depois de fechada, o mapa não muda.
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.salvar('[{"vista": "rosto", "x": 50, "y": 20, "produto": "Toxina 100U", "quantidade": 4, "unidade": "U"}]');
RESET ROLE;
SELECT pg_temp.dono();
ALTER TABLE public.evolucoes DISABLE TRIGGER trg_evolucoes_trava;
UPDATE public.evolucoes SET fecha_em = now() - interval '1 second' WHERE agendamento_id = pg_temp.id('ag');
ALTER TABLE public.evolucoes ENABLE TRIGGER trg_evolucoes_trava;
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M12 evolução fechada: salvar outro mapa é recusado',
    pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": 10, "produto": "Toxina 100U"}]') LIKE 'Esta evolução já fechou%',
    pg_temp.salvar('[{"vista": "rosto", "x": 10, "y": 10, "produto": "Toxina 100U"}]'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('M13 evolução fechada: nem o dono do banco troca o mapa direto na tabela',
    pg_temp.erro(format($q$UPDATE public.evolucoes SET mapa = '[]'::jsonb WHERE agendamento_id = %L$q$, pg_temp.id('ag'))) IS NOT NULL
    AND jsonb_array_length(pg_temp.mapa()) = 1);

-- ---------------------------------------------------------------------------
-- P. Permissões e o que a cliente recebe
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('P1 a assinatura antiga saiu e a nova não é executável por anon',
    to_regprocedure('public.salvar_evolucao(uuid, text, text[], jsonb, text, text, jsonb)') IS NULL
    AND NOT has_function_privilege('anon', 'public.salvar_evolucao(uuid, text, text[], jsonb, text, text, jsonb, jsonb)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.salvar_evolucao(uuid, text, text[], jsonb, text, text, jsonb, jsonb)', 'EXECUTE'));
SELECT pg_temp.ok('P2 a cliente não recebe o mapa (minhas_evolucoes sem a coluna)',
    pg_get_function_result('public.minhas_evolucoes(uuid)'::regprocedure) NOT LIKE '%mapa%',
    pg_get_function_result('public.minhas_evolucoes(uuid)'::regprocedure));
SELECT pg_temp.ok('P3 ninguém grava a coluna direto pela API',
    NOT has_column_privilege('authenticated', 'public.evolucoes', 'mapa', 'UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.evolucoes', 'mapa', 'INSERT'));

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
