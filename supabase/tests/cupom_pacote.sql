-- ============================================================================
-- Cupom da clínica no pacote e na confirmação (complemento do item 12.8)
-- ----------------------------------------------------------------------------
-- Onde o cupom vale (avulso, pacote, quais pacotes), a prévia sem agendamento
-- (pelo serviço ou pelo pacote), aplicar no contrato (quem pode, contrato
-- pago, com sessão feita, com cobrança pendente, com outro cupom), os limites
-- divididos entre avulso e pacote, a trava do valor do contrato, a devolução
-- quando o pacote é cancelado e o resumo.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/cupom_pacote.sql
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

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, b BOOLEAN, t TEXT, j JSONB);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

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
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'cupom.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
-- Criar cupom (como o usuário atual), dizendo onde vale.
CREATE FUNCTION pg_temp.criar(p_codigo TEXT, p_valor NUMERIC, p_avulso BOOLEAN, p_pacote BOOLEAN,
                              p_pacotes UUID[] DEFAULT NULL, p_max_usos INT DEFAULT NULL,
                              p_por_cliente INT DEFAULT 1)
RETURNS UUID LANGUAGE sql AS $$
    SELECT public.salvar_cupom_clinica(
        p_clinica => pg_temp.id('c1'), p_codigo => p_codigo, p_tipo => 'percentual', p_valor => p_valor,
        p_max_usos => p_max_usos, p_max_por_cliente => p_por_cliente,
        p_vale_avulso => p_avulso, p_vale_pacote => p_pacote, p_pacotes => p_pacotes);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.criar(TEXT, NUMERIC, BOOLEAN, BOOLEAN, UUID[], INT, INT) TO authenticated, anon;
-- Motivo da prévia pelo pacote ou pelo serviço (ou 'ok').
CREATE FUNCTION pg_temp.prev_pac(p_tpl TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT COALESCE(r ->> 'motivo', 'ok')
      FROM public.previa_cupom_clinica(pg_temp.id('c1'), p_codigo, NULL, pg_temp.id(p_tpl)) r;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.prev_pac(TEXT, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.prev_serv(p_serv TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT COALESCE(r ->> 'motivo', 'ok')
      FROM public.previa_cupom_clinica(pg_temp.id('c1'), p_codigo, pg_temp.id(p_serv), NULL) r;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.prev_serv(TEXT, TEXT) TO authenticated, anon;
-- Erro de aplicar (NULL quando aplicou).
CREATE FUNCTION pg_temp.apl_pac(p_k TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format('SELECT public.aplicar_cupom_pacote(%L, %L)', pg_temp.id(p_k), p_codigo));
$$;
GRANT EXECUTE ON FUNCTION pg_temp.apl_pac(TEXT, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.apl_ag(p_ag TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format('SELECT public.aplicar_cupom_clinica(%L, %L)', pg_temp.id(p_ag), p_codigo));
$$;
GRANT EXECUTE ON FUNCTION pg_temp.apl_ag(TEXT, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.pc(p_id UUID) RETURNS public.pacotes_contratados LANGUAGE sql STABLE AS $$
    SELECT * FROM public.pacotes_contratados WHERE id = p_id;
$$;
CREATE FUNCTION pg_temp.uso_pac(p_id UUID) RETURNS public.cupons_clinica_usos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.cupons_clinica_usos WHERE pacote_contratado_id = p_id ORDER BY criado_em DESC, id LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; outra UUID; p1 UUID; a1 UUID; sA UUID;
    tpl UUID; tpl2 UUID; tplOutra UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000128d1';
    cli2 UUID := '00000000-0000-4000-a000-0000000128d2';
    rotulo TEXT; cliente UUID; modelo UUID; valor NUMERIC; pc UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO outra FROM public.clinicas WHERE slug = 'renova';
    SELECT pc2.profissional_id INTO p1 FROM public.profissional_clinicas pc2
     WHERE pc2.clinica_id = c1 AND pc2.papel = 'profissional' AND pc2.ativo ORDER BY 1 LIMIT 1;
    SELECT pc2.profissional_id INTO a1 FROM public.profissional_clinicas pc2
     WHERE pc2.clinica_id = c1 AND pc2.papel = 'admin' AND pc2.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR outra IS NULL OR p1 IS NULL OR a1 IS NULL OR sA IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);
    -- Preço do serviço fixo, sem promoção, para a conta da prévia.
    UPDATE public.servicos SET preco = 200, preco_promocional = NULL WHERE id = sA;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.cupompac@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Elisa Pacote Teste"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.cupompac@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Flora Pacote Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Elisa Pacote Teste', 'cliente.cupompac@exemplo.com', '11955551291', 'cliente'),
           (cli2, 'Flora Pacote Teste', 'cliente2.cupompac@exemplo.com', '11955551292', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, cli2, 'proprio') ON CONFLICT DO NOTHING;

    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p1;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote cupom A', 600, 3, true) RETURNING id INTO tpl;
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote cupom B', 400, 2, true) RETURNING id INTO tpl2;
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (outra, 'Pacote de outra', 300, 2, true) RETURNING id INTO tplOutra;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('sA', sA), ('tpl', tpl), ('tpl2', tpl2),
                            ('tplOutra', tplOutra), ('cli', cli), ('cli2', cli2);

    -- Contratos: k1 (cli, A), k2 (cli, B), k3 (cli, B), kc2 (cli2, A), kpago,
    -- ksessao (uma sessão feita), ktx (cobrança online pendente).
    FOREACH rotulo IN ARRAY ARRAY['k1', 'k2', 'k3', 'kc2', 'kpago', 'ksessao', 'ktx'] LOOP
        cliente := CASE WHEN rotulo = 'kc2' THEN cli2 ELSE cli END;
        modelo  := CASE WHEN rotulo IN ('k2', 'k3') THEN tpl2 ELSE tpl END;
        valor   := CASE WHEN modelo = tpl2 THEN 400 ELSE 600 END;
        INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, profissional_id, valor_pago,
                                                sessoes_totais, sessoes_realizadas, status, pago)
        VALUES (c1, modelo, cliente, p1, valor, 3, CASE WHEN rotulo = 'ksessao' THEN 1 ELSE 0 END, 'ativo', rotulo = 'kpago')
        RETURNING id INTO pc;
        INSERT INTO _ctx VALUES (rotulo, pc);
    END LOOP;
    INSERT INTO public.pagamentos_transacoes (clinica_id, pacote_contratado_id, cliente_id, gateway_payment_id,
                                              metodo, tipo, valor, status)
    VALUES (c1, (SELECT c.v FROM _ctx c WHERE c.k = 'ktx'), cli, 'pay_cupom_pac', 'pix', 'total', 600, 'pendente');

    -- Agendamento avulso da cli2, R$ 150.
    WITH a AS (
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         status, valor_total)
        VALUES (c1, cli2, p1, sA, date_trunc('day', now()) + interval '45 days 14 hours', 'pendente', 150)
        RETURNING id)
    INSERT INTO _ctx SELECT 'ag', a.id FROM a;
END $$;

-- ---------------------------------------------------------------------------
-- A. Onde o cupom vale
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A1 sem avulso nem pacote não vale',
    pg_temp.erro($q$SELECT pg_temp.criar('NENHUM', 10, false, false)$q$) = pg_temp.texto('cupom.onde_invalido'));
SELECT pg_temp.ok('A2 pacote de outra clínica não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar('OUTROPAC', 10, false, true, ARRAY[%L]::uuid[])$q$, pg_temp.id('tplOutra')))
      = pg_temp.texto('cupom.pacote_lista_invalida'));

INSERT INTO _ctx SELECT 'pac20', pg_temp.criar('PACOTE20', 20, false, true);
INSERT INTO _ctx SELECT 'ambos', pg_temp.criar('AMBOS10', 10, true, true, NULL, NULL, NULL);
INSERT INTO _ctx SELECT 'sotpl2', pg_temp.criar('SOTPLB', 50, false, true, ARRAY[pg_temp.id('tpl2')]);
INSERT INTO _ctx SELECT 'umuso', pg_temp.criar('UMUSO', 10, true, true, NULL, 1, NULL);
INSERT INTO _ctx SELECT 'semlista', pg_temp.criar('SEMLISTA', 10, true, false, ARRAY[pg_temp.id('tpl')]);
-- Chamada antiga (14 parâmetros): continua só no avulso.
INSERT INTO _ctx SELECT 'antigo', public.salvar_cupom_clinica(pg_temp.id('c1'), NULL, 'ANTIGO', 'percentual', 10,
                                                              NULL, NULL, NULL, 1, false, NULL, NULL, NULL, true);

SELECT pg_temp.ok('A3 a chamada antiga cria cupom só para o avulso',
    (SELECT vale_avulso AND NOT vale_pacote AND pacotes_ids IS NULL
       FROM public.cupons_clinica WHERE id = pg_temp.id('antigo')));
SELECT pg_temp.ok('A4 lista de pacotes sem valer em pacote fica nula',
    (SELECT pacotes_ids IS NULL FROM public.cupons_clinica WHERE id = pg_temp.id('semlista')));
SELECT pg_temp.ok('A5 só pacote e lista de pacotes gravados',
    (SELECT NOT vale_avulso AND vale_pacote FROM public.cupons_clinica WHERE id = pg_temp.id('pac20'))
    AND (SELECT pacotes_ids = ARRAY[pg_temp.id('tpl2')] FROM public.cupons_clinica WHERE id = pg_temp.id('sotpl2')));
SELECT pg_temp.ok('A6 editar sem os parâmetros novos volta ao avulso só',
    pg_temp.erro(format($q$SELECT public.salvar_cupom_clinica(%L, %L, 'SEMLISTA', 'percentual', 10)$q$,
                        pg_temp.id('c1'), pg_temp.id('semlista'))) IS NULL
    AND (SELECT vale_avulso AND NOT vale_pacote FROM public.cupons_clinica WHERE id = pg_temp.id('semlista')));

-- ---------------------------------------------------------------------------
-- B. Prévia antes de agendar ou contratar (a cliente)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret (k, j) SELECT 'pp', public.previa_cupom_clinica(pg_temp.id('c1'), ' pacote20 ', NULL, pg_temp.id('tpl'));
SELECT pg_temp.ok('B1 prévia do pacote: 20% de R$ 600 dá R$ 120 e total R$ 480',
    (SELECT (j ->> 'ok')::boolean AND (j ->> 'valor_original')::numeric = 600 AND (j ->> 'desconto')::numeric = 120
            AND (j ->> 'total')::numeric = 480 AND j ->> 'codigo' = 'PACOTE20' AND NOT j ? 'cupom_id'
       FROM _ret WHERE k = 'pp'),
    (SELECT j::text FROM _ret WHERE k = 'pp'));
INSERT INTO _ret (k, j) SELECT 'ps', public.previa_cupom_clinica(pg_temp.id('c1'), 'AMBOS10', pg_temp.id('sA'), NULL);
SELECT pg_temp.ok('B2 prévia do serviço usa o preço do servidor (R$ 200)',
    (SELECT (j ->> 'ok')::boolean AND (j ->> 'valor_original')::numeric = 200 AND (j ->> 'total')::numeric = 180
       FROM _ret WHERE k = 'ps'),
    (SELECT j::text FROM _ret WHERE k = 'ps'));
SELECT pg_temp.ok('B3 cupom só de pacote no serviço avulso', pg_temp.prev_serv('sA', 'PACOTE20') = 'so_pacote');
SELECT pg_temp.ok('B4 cupom antigo (só avulso) no pacote', pg_temp.prev_pac('tpl', 'ANTIGO') = 'so_avulso');
SELECT pg_temp.ok('B5 cupom de outro pacote',
    pg_temp.prev_pac('tpl', 'SOTPLB') = 'outro_pacote' AND pg_temp.prev_pac('tpl2', 'SOTPLB') = 'ok');
SELECT pg_temp.ok('B6 sem alvo ou com os dois',
    (SELECT r ->> 'motivo' FROM public.previa_cupom_clinica(pg_temp.id('c1'), 'AMBOS10') r) = 'alvo_invalido'
    AND (SELECT r ->> 'motivo' FROM public.previa_cupom_clinica(pg_temp.id('c1'), 'AMBOS10', pg_temp.id('sA'),
                                                                 pg_temp.id('tpl')) r) = 'alvo_invalido');
SELECT pg_temp.ok('B7 pacote de outra clínica', pg_temp.prev_pac('tplOutra', 'AMBOS10') = 'pacote_invalido');
SELECT pg_temp.ok('B8 código que não existe', pg_temp.prev_pac('tpl', 'NADA') = 'nao_encontrado');
SELECT pg_temp.ok('B9 a prévia não grava uso', (SELECT count(*) FROM public.cupons_clinica_usos) = 0);
RESET ROLE;
SELECT pg_temp.dono();
SELECT set_config('role', 'anon', true);
SELECT pg_temp.ok('B10 sem login não usa a prévia',
    pg_temp.erro(format($q$SELECT public.previa_cupom_clinica(%L, 'AMBOS10', %L)$q$,
                        pg_temp.id('c1'), pg_temp.id('sA'))) IS NOT NULL);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- C. Aplicar no pacote
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C1 outra cliente não aplica no contrato da cli',
    pg_temp.apl_pac('k1', 'PACOTE20') = pg_temp.texto('cupom.pacote_invalido'));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('C2 profissional sem caixa não aplica',
    pg_temp.apl_pac('k1', 'PACOTE20') = pg_temp.texto('cupom.pacote_invalido'));

SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret (k, j) SELECT 'a1', public.aplicar_cupom_pacote(pg_temp.id('k1'), 'pacote20');
SELECT pg_temp.ok('C3 a cliente aplica no próprio contrato',
    (SELECT (j ->> 'ok')::boolean AND (j ->> 'total')::numeric = 480 FROM _ret WHERE k = 'a1'),
    (SELECT j::text FROM _ret WHERE k = 'a1'));
SELECT pg_temp.ok('C4 o contrato já tem cupom: outro não entra',
    pg_temp.apl_pac('k1', 'AMBOS10') = pg_temp.texto('cupom.pacote_com_cupom'));
SELECT pg_temp.ok('C5 só 1 uso por cliente vale entre pacotes',
    pg_temp.apl_pac('k2', 'PACOTE20') = pg_temp.texto('cupom.ja_usado'));
SELECT pg_temp.ok('C6 contrato pago, com sessão feita e com cobrança pendente',
    pg_temp.apl_pac('kpago', 'AMBOS10') = pg_temp.texto('cupom.pacote_invalido')
    AND pg_temp.apl_pac('ksessao', 'AMBOS10') = pg_temp.texto('cupom.pacote_invalido')
    AND pg_temp.apl_pac('ktx', 'AMBOS10') = pg_temp.texto('cupom.cobranca_pendente'));
SELECT pg_temp.ok('C7 cupom só do avulso no pacote', pg_temp.apl_pac('k2', 'ANTIGO') = pg_temp.texto('cupom.so_avulso'));
SELECT pg_temp.ok('C8 cupom de outro pacote', pg_temp.apl_pac('k1', 'SOTPLB') IS NOT NULL
    AND pg_temp.apl_pac('k3', 'SOTPLB') IS NULL);

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C9 cupom só de pacote no agendamento avulso',
    pg_temp.apl_ag('ag', 'PACOTE20') = pg_temp.texto('cupom.so_pacote'));
SELECT pg_temp.ok('C10 o limite total vale entre avulso e pacote: avulso usa',
    pg_temp.apl_ag('ag', 'UMUSO') IS NULL);
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('C11 o limite total vale entre avulso e pacote: o pacote fica esgotado',
    pg_temp.apl_pac('k2', 'UMUSO') = pg_temp.texto('cupom.esgotado'));

RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C12 o contrato ficou com o valor com desconto e o uso guarda o de antes',
    (pg_temp.pc(pg_temp.id('k1'))).valor_pago = 480
    AND (pg_temp.uso_pac(pg_temp.id('k1'))).valor_original = 600
    AND (pg_temp.uso_pac(pg_temp.id('k1'))).desconto = 120
    AND (pg_temp.uso_pac(pg_temp.id('k1'))).agendamento_id IS NULL
    AND (pg_temp.uso_pac(pg_temp.id('k1'))).aplicado_por = pg_temp.id('cli'));
SELECT pg_temp.ok('C13 contrato de R$ 400 com 50% fica R$ 200', (pg_temp.pc(pg_temp.id('k3'))).valor_pago = 200);

-- ---------------------------------------------------------------------------
-- D. Trava, devolução e resumo
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D1 com o cupom, o admin não muda o valor do contrato',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET valor_pago = 600 WHERE id = %L$q$,
                        pg_temp.id('k1'))) = pg_temp.texto('cupom.pacote_travado'));
SELECT pg_temp.ok('D2 sem cupom, o valor muda como antes',
    pg_temp.erro(format($q$UPDATE public.pacotes_contratados SET valor_pago = 390 WHERE id = %L$q$,
                        pg_temp.id('k2'))) IS NULL);
UPDATE public.pacotes_contratados SET valor_pago = 400 WHERE id = pg_temp.id('k2');

RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = pg_temp.id('k1');
SELECT pg_temp.ok('D3 pacote cancelado sem pagamento devolve o uso',
    (pg_temp.uso_pac(pg_temp.id('k1'))).devolvido_motivo = 'cancelado'
    AND (pg_temp.uso_pac(pg_temp.id('k1'))).devolvido_em IS NOT NULL);

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('D4 com o uso devolvido, a cli usa o cupom de novo', pg_temp.apl_pac('k2', 'PACOTE20') IS NULL);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D5 resumo: PACOTE20 com 1 uso, R$ 80 de desconto e R$ 320 de pacote',
    (SELECT usos = 1 AND desconto = 80 AND faturado = 320
       FROM public.cupons_clinica_resumo(pg_temp.id('c1')) WHERE cupom_id = pg_temp.id('pac20')),
    (SELECT format('%s / %s / %s', usos, desconto, faturado)
       FROM public.cupons_clinica_resumo(pg_temp.id('c1')) WHERE cupom_id = pg_temp.id('pac20')));
SELECT pg_temp.ok('D6 resumo soma avulso: UMUSO com R$ 135 de atendimento',
    (SELECT usos = 1 AND faturado = 135
       FROM public.cupons_clinica_resumo(pg_temp.id('c1')) WHERE cupom_id = pg_temp.id('umuso')));
SELECT pg_temp.ok('D7 o admin lê os usos do pacote',
    (SELECT count(*) FROM public.cupons_clinica_usos WHERE pacote_contratado_id IS NOT NULL) = 3);

-- Resultado (o erro desfaz tudo). As falhas vêm primeiro: o CI mostra só
-- as 40 primeiras linhas.
RESET ROLE;
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY ok, n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
