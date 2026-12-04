-- ============================================================================
-- Fase 2, itens 2.12 e 2.13: validar_cupom com login e limite; avaliações
-- públicas com nome abreviado e no máximo 50 linhas.
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_cupom_avaliacoes.sql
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
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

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
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;
-- Motivo devolvido por validar_cupom ('ok' quando valeu).
CREATE FUNCTION pg_temp.cupom(p_codigo TEXT, p_plano TEXT DEFAULT NULL) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE j JSONB;
BEGIN
    j := public.validar_cupom(p_codigo, pg_temp.id(p_plano), NULL);
    RETURN CASE WHEN (j ->> 'ok')::boolean THEN 'ok' ELSE j ->> 'motivo' END;
END;
$$;

DO $$
DECLARE c1 UUID; a1 UUID; p1 UUID; s1 UUID; pb UUID; pp UUID; ag UUID;
    cli UUID := '00000000-0000-4000-a000-0000000213a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).';
    END IF;

    -- Uma avaliação de "Maria Teste Souza" (atendimento concluído; o check
    -- do agendamento exige data futura).
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'maria.avaliacao@fase2.test', '', now(), now(), now(), '{}', '{"full_name":"Maria Teste Souza"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Maria Teste Souza', 'maria.avaliacao@fase2.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = 'Maria Teste Souza';
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2036-03-02 10:00:00-03', 200, 'concluido') RETURNING id INTO ag;
    INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario)
    VALUES (ag, c1, cli, p1, 5, 'teste_2_13');

    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Cupom A', 100) RETURNING id INTO pb;
    INSERT INTO public.planos_assinatura (nome, preco_mensal) VALUES ('Teste Cupom B', 200) RETURNING id INTO pp;
    INSERT INTO public.cupons (codigo, tipo, valor, ativo) VALUES ('TST-VALE', 'percentual', 10, true);
    INSERT INTO public.cupons (codigo, tipo, valor, ativo) VALUES ('TST-INATIVO', 'percentual', 10, false);
    INSERT INTO public.cupons (codigo, tipo, valor, ativo, validade)
    VALUES ('TST-VENCIDO', 'percentual', 10, true, current_date - 1);
    INSERT INTO public.cupons (codigo, tipo, valor, ativo, planos_ids)
    VALUES ('TST-PLANO', 'percentual', 10, true, ARRAY[pb]);

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('pb', pb), ('pp', pp);
END $$;

-- ---------------------------------------------------------------------------
-- C. Cupom (2.12)
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('C1 anônimo não chama validar_cupom',
                  NOT has_function_privilege('anon', 'public.validar_cupom(text, uuid, text)', 'EXECUTE'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C2 código válido passa', pg_temp.cupom('tst-vale') = 'ok', pg_temp.cupom('tst-vale'));
SELECT pg_temp.ok('C3 código que não existe: resposta genérica', r = 'invalido', r)
  FROM (SELECT pg_temp.cupom('TST-NAO-EXISTE') AS r) x;
SELECT pg_temp.ok('C4 inativo: a mesma resposta', r = 'invalido', r)
  FROM (SELECT pg_temp.cupom('TST-INATIVO') AS r) x;
SELECT pg_temp.ok('C5 vencido: a mesma resposta', r = 'invalido', r)
  FROM (SELECT pg_temp.cupom('TST-VENCIDO') AS r) x;
SELECT pg_temp.ok('C6 código válido para outro plano diz o plano', r = 'plano', r)
  FROM (SELECT pg_temp.cupom('TST-PLANO', 'pp') AS r) x;
SELECT pg_temp.ok('C7 o app não lê as tentativas',
                  pg_temp.chamar('SELECT count(*) FROM public.cupom_tentativas') = '42501');
-- C2 a C6 fizeram 6 tentativas (C2 conta duas: o teste e o detalhe). Mais 4 chegam a 10.
SELECT pg_temp.cupom('TST-X1'), pg_temp.cupom('TST-X2'), pg_temp.cupom('TST-X3'), pg_temp.cupom('TST-X4');
SELECT pg_temp.ok('C8 a 11ª tentativa em 15 minutos é barrada', r = 'muitas_tentativas', r)
  FROM (SELECT pg_temp.cupom('TST-VALE') AS r) x;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- A. Avaliações públicas (2.13)
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('A1 nome abreviado',
                  public.fn_nome_abreviado('Maria Silva Souza') = 'Maria S.'
                  AND public.fn_nome_abreviado('  ana   beatriz ') = 'ana B.'
                  AND public.fn_nome_abreviado('Maria') = 'Maria'
                  AND public.fn_nome_abreviado('   ') IS NULL
                  AND public.fn_nome_abreviado(NULL) IS NULL);

SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('A2 a vitrine devolve no máximo 50 avaliações', count(*) <= 50, count(*)::text)
  FROM public.get_clinic_reviews(pg_temp.id('c1'), 1000);
SELECT pg_temp.ok('A3 a avaliação mostra "Maria S." (inicial do último sobrenome), não o nome completo',
                  count(*) = 1 AND bool_and(cliente_nome = 'Maria S.'),
                  string_agg(cliente_nome, ', '))
  FROM public.get_clinic_reviews(pg_temp.id('c1'), 50) WHERE comentario = 'teste_2_13';
SELECT pg_temp.ok('A4 nenhum nome completo de cliente na vitrine',
                  COALESCE(bool_and(cliente_nome IS NULL OR cliente_nome ~ '^\S+( \S\.)?$'), true),
                  string_agg(cliente_nome, ', '))
  FROM public.get_clinic_reviews(pg_temp.id('c1'), 50);
RESET ROLE;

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
