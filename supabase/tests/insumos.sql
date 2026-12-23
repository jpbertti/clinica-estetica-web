-- ============================================================================
-- Item 11.4, PR A: estoque de insumos
-- ----------------------------------------------------------------------------
-- Cadastro (permissão 'estoque', nome repetido, unidade), entrada com lote e
-- validade (custo por unidade, falta coberta, conta a pagar), receita do
-- serviço, baixa na conclusão pelo lote que vence primeiro, ajuste pela
-- evolução (quantidade e lote), desfazer, falta de estoque, ajuste manual,
-- quem lê, alertas, Resultado do mês (sem contar a compra duas vezes) e
-- margem por procedimento.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/insumos.sql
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

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, t TEXT, n NUMERIC);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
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
CREATE FUNCTION pg_temp.contar(p_sql TEXT) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
    EXECUTE p_sql INTO n;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.contar(TEXT) TO authenticated, anon;
-- As mensagens esperadas, lidas pelo dono (o papel authenticated não lê a tabela).
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema
 WHERE codigo LIKE 'insumos.%' OR codigo LIKE 'financeiro.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
-- Leituras como dono (sem RLS).
CREATE FUNCTION pg_temp.saldo(p_lote TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT saldo FROM public.insumo_lotes WHERE id = pg_temp.id(p_lote);
$$;
CREATE FUNCTION pg_temp.sem_lote(p_insumo TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE((SELECT saldo FROM public.insumo_lotes WHERE insumo_id = pg_temp.id(p_insumo) AND sem_lote), 0);
$$;
CREATE FUNCTION pg_temp.custo(p_ag TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE((SELECT custo FROM public.insumo_consumos WHERE agendamento_id = pg_temp.id(p_ag)), 0);
$$;
CREATE FUNCTION pg_temp.movs(p_ag TEXT) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    SELECT count(*) FROM public.insumo_movimentos WHERE agendamento_id = pg_temp.id(p_ag);
$$;
CREATE FUNCTION pg_temp.status(p_ag TEXT, p_status TEXT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.agendamentos SET status = p_status WHERE id = pg_temp.id(p_ag);
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; sA UUID; outra UUID; sOutra UUID; insOutra UUID;
    cli UUID := '00000000-0000-4000-a000-0000000114c1';
    i INT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO outra FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO sOutra FROM public.servicos WHERE clinica_id = outra ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL OR sA IS NULL OR sOutra IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.insumo@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Iris Insumo Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Iris Insumo Teste', 'cliente.insumo@exemplo.com', '11955551141', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio') ON CONFLICT DO NOTHING;

    -- p1 começa sem nenhuma permissão.
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p1;

    -- Um insumo da outra clínica, gravado direto.
    INSERT INTO public.insumos (clinica_id, nome, unidade) VALUES (outra, 'Insumo da Renova', 'ml')
    RETURNING id INTO insOutra;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('sA', sA), ('sOutra', sOutra),
                            ('cli', cli), ('insOutra', insOutra);

    -- Atendimentos do serviço sA, da p1, confirmados, em dias passados
    -- diferentes (o criado_em vem antes, por causa do chk_data_hora_futura).
    FOR i IN 1..4 LOOP
        WITH a AS (
            INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                             status, valor_total, criado_em)
            VALUES (c1, cli, p1, sA,
                    date_trunc('day', now()) - make_interval(days => i) + interval '10 hours',
                    'confirmado', 900, now() - interval '30 days')
            RETURNING id)
        INSERT INTO _ctx SELECT (ARRAY['ag1', 'ag2', 'ag3', 'ag4'])[i], a.id FROM a;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- A. Cadastro do insumo
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A1 profissional sem a permissão Estoque não cadastra insumo',
    pg_temp.erro(format($q$SELECT public.salvar_insumo(%L, NULL, 'Toxina', 'U', 'frasco', 100, 50, true)$q$,
                        pg_temp.id('c1'))) = pg_temp.texto('insumos.sem_permissao'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A2 unidade fora da lista não vale',
    pg_temp.erro(format($q$SELECT public.salvar_insumo(%L, NULL, 'Toxina', 'litro', 'frasco', 100, 50, true)$q$,
                        pg_temp.id('c1'))) = pg_temp.texto('insumos.invalido'));
SELECT pg_temp.ok('A3 embalagem com conteúdo zero não vale',
    pg_temp.erro(format($q$SELECT public.salvar_insumo(%L, NULL, 'Toxina', 'U', 'frasco', 0, 50, true)$q$,
                        pg_temp.id('c1'))) = pg_temp.texto('insumos.invalido'));
INSERT INTO _ctx SELECT 'tox', public.salvar_insumo(pg_temp.id('c1'), NULL, ' Toxina ', 'U', 'frasco', 100, 50, true);
INSERT INTO _ctx SELECT 'luva', public.salvar_insumo(pg_temp.id('c1'), NULL, 'Luva', 'unidade', 'caixa', 100, 20, true);
INSERT INTO _ctx SELECT 'acido', public.salvar_insumo(pg_temp.id('c1'), NULL, 'Ácido', 'g', NULL, 1, 0, true);
SELECT pg_temp.ok('A4 o nome é guardado sem espaços nas pontas e a unidade g vale',
    (SELECT nome FROM public.insumos WHERE id = pg_temp.id('tox')) = 'Toxina'
    AND (SELECT unidade FROM public.insumos WHERE id = pg_temp.id('acido')) = 'g');
SELECT pg_temp.ok('A5 nome repetido, mesmo em minúsculas, não vale',
    pg_temp.erro(format($q$SELECT public.salvar_insumo(%L, NULL, 'toxina', 'U', NULL, 1, 0, true)$q$,
                        pg_temp.id('c1'))) = pg_temp.texto('insumos.nome_repetido'));

-- p1 ganha a permissão Estoque.
RESET ROLE;
UPDATE public.profissional_clinicas SET permissoes = '{"estoque": true}'::jsonb
 WHERE clinica_id = pg_temp.id('c1') AND profissional_id = pg_temp.id('p1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A6 com a permissão Estoque, a profissional edita o insumo',
    pg_temp.erro(format($q$SELECT public.salvar_insumo(%L, %L, 'Luva nitrílica', 'unidade', 'caixa', 100, 20, true)$q$,
                        pg_temp.id('c1'), pg_temp.id('luva'))) IS NULL);

-- ---------------------------------------------------------------------------
-- B. Entrada com lote e validade
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
-- AB: 2 frascos por R$ 2.400 (200 U a R$ 12), vence em 200 dias.
INSERT INTO _ctx SELECT 'AB', public.registrar_entrada_insumo(pg_temp.id('tox'), 2, 2400, 'AB123',
    public.fn_hoje_sp() + 200, 'Fornecedor Teste');
-- CD: 1 frasco por R$ 1.000 (100 U a R$ 10), vence em 20 dias (sai primeiro).
INSERT INTO _ctx SELECT 'CD', public.registrar_entrada_insumo(pg_temp.id('tox'), 1, 1000, 'CD456',
    public.fn_hoje_sp() + 20, NULL);
RESET ROLE;
SELECT pg_temp.ok('B1 a entrada vira lote: 2 frascos de 100 U = 200 U a R$ 12 por U',
    (SELECT saldo = 200 AND quantidade_inicial = 200 AND custo_unitario = 12 AND lote = 'AB123'
       FROM public.insumo_lotes WHERE id = pg_temp.id('AB')));
SELECT pg_temp.ok('B2 o custo da última entrada fica no insumo',
    (SELECT custo_ultimo FROM public.insumos WHERE id = pg_temp.id('tox')) = 10);
SELECT pg_temp.ok('B3 cada entrada fica no histórico',
    (SELECT count(*) FROM public.insumo_movimentos WHERE insumo_id = pg_temp.id('tox') AND tipo = 'entrada') = 2);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B4 validade no passado não vale',
    pg_temp.erro(format($q$SELECT public.registrar_entrada_insumo(%L, 1, 100, 'X', public.fn_hoje_sp() - 1, NULL)$q$,
                        pg_temp.id('tox'))) = pg_temp.texto('insumos.validade_passada'));
SELECT pg_temp.ok('B5 quantidade zero não vale',
    pg_temp.erro(format($q$SELECT public.registrar_entrada_insumo(%L, 0, 100, NULL, NULL, NULL)$q$,
                        pg_temp.id('tox'))) = pg_temp.texto('insumos.entrada_invalida'));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B6 lançar no financeiro exige a permissão Financeiro',
    pg_temp.erro(format($q$SELECT public.registrar_entrada_insumo(%L, 1, 50, NULL, NULL, NULL, true)$q$,
                        pg_temp.id('luva'))) = pg_temp.texto('financeiro.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'LV', public.registrar_entrada_insumo(pg_temp.id('luva'), 2, 80, NULL, NULL, 'Luvas SA', true,
                                                              public.fn_hoje_sp() + 10);
RESET ROLE;
SELECT pg_temp.ok('B7 com "lançar no financeiro" nasce a despesa Insumos pendente, ligada ao lote',
    (SELECT despesa AND categoria = 'insumos' AND valor = 80 AND status_pagamento = 'pendente'
            AND data_vencimento = public.fn_hoje_sp() + 10 AND fornecedor = 'Luvas SA'
       FROM public.contas WHERE insumo_lote_id = pg_temp.id('LV')));

-- ---------------------------------------------------------------------------
-- C. Receita do procedimento
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C1 quantidade zero na receita não vale',
    pg_temp.erro(format($q$SELECT public.salvar_receita_servico(%L, jsonb_build_array(jsonb_build_object('insumo_id', %L, 'quantidade', 0)))$q$,
                        pg_temp.id('sA'), pg_temp.id('tox'))) = pg_temp.texto('insumos.receita_invalida'));
SELECT pg_temp.ok('C2 insumo de outra clínica não entra na receita',
    pg_temp.erro(format($q$SELECT public.salvar_receita_servico(%L, jsonb_build_array(jsonb_build_object('insumo_id', %L, 'quantidade', 1)))$q$,
                        pg_temp.id('sA'), pg_temp.id('insOutra'))) = pg_temp.texto('insumos.receita_invalida'));
SELECT pg_temp.ok('C3 serviço de outra clínica não recebe receita',
    pg_temp.erro(format($q$SELECT public.salvar_receita_servico(%L, '[]'::jsonb)$q$,
                        pg_temp.id('sOutra'))) = pg_temp.texto('insumos.servico_invalido'));
SELECT public.salvar_receita_servico(pg_temp.id('sA'), jsonb_build_array(
    jsonb_build_object('insumo_id', pg_temp.id('tox'), 'quantidade', 50),
    jsonb_build_object('insumo_id', pg_temp.id('luva'), 'quantidade', 2)));
SELECT pg_temp.ok('C4 a receita do serviço fica com os dois insumos',
    (SELECT count(*) FROM public.servico_insumos WHERE servico_id = pg_temp.id('sA')) = 2);

-- ---------------------------------------------------------------------------
-- D. Baixa na conclusão
-- ---------------------------------------------------------------------------
RESET ROLE;
SELECT pg_temp.status('ag1', 'concluido');
SELECT pg_temp.ok('D1 concluir baixa a receita do lote que vence primeiro (CD: 100 → 50; AB intacto)',
    pg_temp.saldo('CD') = 50 AND pg_temp.saldo('AB') = 200,
    format('CD %s, AB %s', pg_temp.saldo('CD'), pg_temp.saldo('AB')));
SELECT pg_temp.ok('D2 as luvas também baixam (200 → 198)', pg_temp.saldo('LV') = 198);
SELECT pg_temp.ok('D3 custo do atendimento: 50 U × R$ 10 + 2 luvas × R$ 0,40 = R$ 500,80',
    pg_temp.custo('ag1') = 500.80, pg_temp.custo('ag1')::text);
INSERT INTO _ret SELECT 'movs_d', NULL, pg_temp.movs('ag1');
UPDATE public.agendamentos SET observacoes = 'mudou só a observação' WHERE id = pg_temp.id('ag1');
SELECT pg_temp.status('ag1', 'concluido');
SELECT pg_temp.ok('D4 salvar de novo sem mudar nada não baixa outra vez',
    pg_temp.movs('ag1') = (SELECT n FROM _ret WHERE k = 'movs_d') AND pg_temp.saldo('CD') = 50);

-- ---------------------------------------------------------------------------
-- E. Ajuste pela evolução
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E1 lote de outro insumo na evolução não vale',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        jsonb_build_array(jsonb_build_object('produto', 'Toxina', 'insumo_id', %L, 'lote_id', %L, 'quantidade', 60)))$q$,
        pg_temp.id('ag1'), pg_temp.id('tox'), pg_temp.id('LV'))) = pg_temp.texto('insumos.lote_invalido'));
SELECT pg_temp.ok('E2 insumo de outra clínica na evolução não vale',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        jsonb_build_array(jsonb_build_object('produto', 'X', 'insumo_id', %L, 'quantidade', 1)))$q$,
        pg_temp.id('ag1'), pg_temp.id('insOutra'))) = pg_temp.texto('insumos.nao_encontrado'));
-- A profissional anota 60 U do lote AB (a receita diz 50 U).
SELECT public.salvar_evolucao(pg_temp.id('ag1'), 'Aplicação', '{}', '[]', NULL, NULL,
    jsonb_build_array(jsonb_build_object('produto', 'Toxina', 'insumo_id', pg_temp.id('tox'),
                                         'lote_id', pg_temp.id('AB'), 'quantidade', 60, 'unidade', 'ml')));
RESET ROLE;
SELECT pg_temp.ok('E3 a evolução troca a baixa: CD volta a 100 e AB baixa 60 (200 → 140)',
    pg_temp.saldo('CD') = 100 AND pg_temp.saldo('AB') = 140,
    format('CD %s, AB %s', pg_temp.saldo('CD'), pg_temp.saldo('AB')));
SELECT pg_temp.ok('E4 a luva, que não está na evolução, fica com a baixa da receita', pg_temp.saldo('LV') = 198);
SELECT pg_temp.ok('E5 custo do atendimento: 60 U × R$ 12 + R$ 0,80 = R$ 720,80',
    pg_temp.custo('ag1') = 720.80, pg_temp.custo('ag1')::text);
SELECT pg_temp.ok('E6 o produto da evolução guarda o insumo, o número e a validade do lote e a unidade do insumo',
    (SELECT insumo_id = pg_temp.id('tox') AND lote_id = pg_temp.id('AB') AND lote = 'AB123'
            AND validade = public.fn_hoje_sp() + 200 AND unidade = 'U'
       FROM public.evolucao_produtos ep JOIN public.evolucoes e ON e.id = ep.evolucao_id
      WHERE e.agendamento_id = pg_temp.id('ag1')));
INSERT INTO _ret SELECT 'movs_e', NULL, pg_temp.movs('ag1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT public.salvar_evolucao(pg_temp.id('ag1'), 'Aplicação revisada', '{}', '[]', NULL, NULL,
    jsonb_build_array(jsonb_build_object('produto', 'Toxina', 'insumo_id', pg_temp.id('tox'),
                                         'lote_id', pg_temp.id('AB'), 'quantidade', 60)));
RESET ROLE;
SELECT pg_temp.ok('E7 salvar a evolução com os mesmos insumos não mexe no estoque',
    pg_temp.movs('ag1') = (SELECT n FROM _ret WHERE k = 'movs_e') AND pg_temp.saldo('AB') = 140);
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT public.salvar_evolucao(pg_temp.id('ag1'), 'Com produto fora do estoque', '{}', '[]', NULL, NULL,
    jsonb_build_array(jsonb_build_object('produto', 'Toxina', 'insumo_id', pg_temp.id('tox'),
                                         'lote_id', pg_temp.id('AB'), 'quantidade', 60),
                      jsonb_build_object('produto', 'Anestésico da casa', 'quantidade', 2, 'unidade', 'ml')));
RESET ROLE;
SELECT pg_temp.ok('E8 produto em texto livre continua aceito e não mexe no estoque',
    pg_temp.movs('ag1') = (SELECT n FROM _ret WHERE k = 'movs_e')
    AND (SELECT count(*) FROM public.evolucao_produtos ep JOIN public.evolucoes e ON e.id = ep.evolucao_id
          WHERE e.agendamento_id = pg_temp.id('ag1') AND ep.insumo_id IS NULL) = 1);

-- ---------------------------------------------------------------------------
-- F. Desfazer a conclusão
-- ---------------------------------------------------------------------------
SELECT pg_temp.status('ag1', 'confirmado');
SELECT pg_temp.ok('F1 atendimento que sai de concluído devolve tudo (AB 200, CD 100, luvas 200)',
    pg_temp.saldo('AB') = 200 AND pg_temp.saldo('CD') = 100 AND pg_temp.saldo('LV') = 200,
    format('AB %s, CD %s, LV %s', pg_temp.saldo('AB'), pg_temp.saldo('CD'), pg_temp.saldo('LV')));
SELECT pg_temp.ok('F2 o custo do atendimento volta a zero', pg_temp.custo('ag1') = 0);
SELECT pg_temp.status('ag1', 'concluido');
SELECT pg_temp.ok('F3 concluir de novo usa a evolução (60 U do AB)',
    pg_temp.saldo('AB') = 140 AND pg_temp.saldo('CD') = 100 AND pg_temp.custo('ag1') = 720.80);

-- ---------------------------------------------------------------------------
-- G. Falta de estoque não impede concluir
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT public.salvar_receita_servico(pg_temp.id('sA'), jsonb_build_array(
    jsonb_build_object('insumo_id', pg_temp.id('tox'), 'quantidade', 300)));
RESET ROLE;
SELECT pg_temp.ok('G1 concluir com estoque curto não dá erro',
    pg_temp.erro($q$SELECT pg_temp.status('ag2', 'concluido')$q$) IS NULL);
SELECT pg_temp.ok('G2 sai tudo do CD (100) e do AB (140), e faltam 60 U no "sem lote"',
    pg_temp.saldo('CD') = 0 AND pg_temp.saldo('AB') = 0 AND pg_temp.sem_lote('tox') = -60,
    format('CD %s, AB %s, sem lote %s', pg_temp.saldo('CD'), pg_temp.saldo('AB'), pg_temp.sem_lote('tox')));
SELECT pg_temp.ok('G3 custo: 100 × 10 + 140 × 12 + 60 × 10 (último custo) = R$ 3.280',
    pg_temp.custo('ag2') = 3280, pg_temp.custo('ag2')::text);
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'EF', public.registrar_entrada_insumo(pg_temp.id('tox'), 1, 1100, 'EF789',
    public.fn_hoje_sp() + 100, NULL);
RESET ROLE;
SELECT pg_temp.ok('G4 a entrada seguinte cobre a falta: EF fica com 40 e o "sem lote" volta a 0',
    pg_temp.saldo('EF') = 40 AND pg_temp.sem_lote('tox') = 0,
    format('EF %s, sem lote %s', pg_temp.saldo('EF'), pg_temp.sem_lote('tox')));
SELECT pg_temp.ok('G5 cobrir a falta não muda o custo do atendimento', pg_temp.custo('ag2') = 3280);
-- O EF passa a vencido (direto, como dono) e a receita fica em 10 U.
UPDATE public.insumo_lotes SET validade = public.fn_hoje_sp() - 1 WHERE id = pg_temp.id('EF');
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT public.salvar_receita_servico(pg_temp.id('sA'), jsonb_build_array(
    jsonb_build_object('insumo_id', pg_temp.id('tox'), 'quantidade', 10)));
RESET ROLE;
SELECT pg_temp.status('ag3', 'concluido');
SELECT pg_temp.ok('G6 lote vencido não sai na baixa automática (EF fica com 40; faltam 10 U)',
    pg_temp.saldo('EF') = 40 AND pg_temp.sem_lote('tox') = -10,
    format('EF %s, sem lote %s', pg_temp.saldo('EF'), pg_temp.sem_lote('tox')));
SELECT pg_temp.ok('G7 a falta sai pelo último custo (10 U × R$ 11 = R$ 110)',
    pg_temp.custo('ag3') = 110, pg_temp.custo('ag3')::text);
UPDATE public.insumo_lotes SET validade = public.fn_hoje_sp() + 100 WHERE id = pg_temp.id('EF');

-- ---------------------------------------------------------------------------
-- H. Ajuste manual
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('H1 ajuste que deixaria o lote negativo não vale',
    pg_temp.erro(format($q$SELECT public.ajustar_estoque_insumo(%L, -41, 'perda', NULL)$q$, pg_temp.id('EF')))
      = pg_temp.texto('insumos.saldo_insuficiente'));
SELECT pg_temp.ok('H2 ajuste sem motivo da lista não vale',
    pg_temp.erro(format($q$SELECT public.ajustar_estoque_insumo(%L, -1, 'sumiu', NULL)$q$, pg_temp.id('EF')))
      = pg_temp.texto('insumos.ajuste_invalido'));
SELECT public.ajustar_estoque_insumo(pg_temp.id('EF'), -5, 'perda', 'Frasco quebrou');
RESET ROLE;
SELECT pg_temp.ok('H3 a perda baixa o lote (40 → 35) e fica no histórico com o custo do lote',
    pg_temp.saldo('EF') = 35
    AND EXISTS (SELECT 1 FROM public.insumo_movimentos WHERE lote_id = pg_temp.id('EF') AND tipo = 'ajuste'
                   AND quantidade = -5 AND motivo = 'perda' AND custo_unitario = 11));

-- ---------------------------------------------------------------------------
-- I. Quem lê e quem escreve
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('I1 a cliente não lê insumos, lotes nem receitas',
    pg_temp.contar('SELECT count(*) FROM public.insumos') = 0
    AND pg_temp.contar('SELECT count(*) FROM public.insumo_lotes') = 0
    AND pg_temp.contar('SELECT count(*) FROM public.servico_insumos') = 0);
RESET ROLE;
UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
 WHERE clinica_id = pg_temp.id('c1') AND profissional_id = pg_temp.id('p1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('I2 a profissional sem Estoque lê insumos e lotes (para a evolução), mas não o histórico',
    pg_temp.contar('SELECT count(*) FROM public.insumos') >= 3
    AND pg_temp.contar('SELECT count(*) FROM public.insumo_lotes') >= 3
    AND pg_temp.contar('SELECT count(*) FROM public.insumo_movimentos') = 0);
INSERT INTO _ret SELECT 'i3_ins', pg_temp.erro(format(
    $q$INSERT INTO public.insumos (clinica_id, nome, unidade) VALUES (%L, 'Direto', 'ml')$q$, pg_temp.id('c1'))), NULL;
INSERT INTO _ret SELECT 'i3_upd', pg_temp.erro(format(
    $q$UPDATE public.insumo_lotes SET saldo = 999 WHERE id = %L$q$, pg_temp.id('AB'))), NULL;
RESET ROLE;
SELECT pg_temp.ok('I3 ninguém grava direto nas tabelas (insert recusado, update sem efeito)',
    (SELECT t FROM _ret WHERE k = 'i3_ins') IS NOT NULL AND pg_temp.saldo('AB') = 0,
    (SELECT t FROM _ret WHERE k = 'i3_upd'));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('I4 a profissional sem Estoque não ajusta nem monta receita',
    pg_temp.erro(format($q$SELECT public.ajustar_estoque_insumo(%L, 1, 'contagem', NULL)$q$, pg_temp.id('EF')))
      = pg_temp.texto('insumos.sem_permissao')
    AND pg_temp.erro(format($q$SELECT public.salvar_receita_servico(%L, '[]'::jsonb)$q$, pg_temp.id('sA')))
      = pg_temp.texto('insumos.sem_permissao'));
SELECT pg_temp.ok('I5 a lista de insumos traz o saldo somado dos lotes e o selo de estoque baixo',
    (SELECT saldo = 25 AND baixo FROM public.insumos_da_clinica(pg_temp.id('c1')) WHERE id = pg_temp.id('tox')),
    (SELECT format('saldo %s, baixo %s', saldo, baixo) FROM public.insumos_da_clinica(pg_temp.id('c1'))
      WHERE id = pg_temp.id('tox')));
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('I6 a cliente não chama a lista de insumos',
    pg_temp.erro(format('SELECT * FROM public.insumos_da_clinica(%L)', pg_temp.id('c1')))
      = pg_temp.texto('insumos.sem_permissao'));

-- ---------------------------------------------------------------------------
-- J. Excluir
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('J1 insumo com movimento não se exclui (desative)',
    pg_temp.erro(format('SELECT public.excluir_insumo(%L)', pg_temp.id('tox'))) = pg_temp.texto('insumos.em_uso'));
SELECT pg_temp.ok('J2 entrada que já teve saída não se exclui',
    pg_temp.erro(format('SELECT public.excluir_entrada_insumo(%L)', pg_temp.id('AB'))) = pg_temp.texto('insumos.entrada_em_uso'));
INSERT INTO _ctx SELECT 'gaze', public.salvar_insumo(pg_temp.id('c1'), NULL, 'Gaze', 'unidade', 'pacote', 50, 0, true);
INSERT INTO _ctx SELECT 'GZ', public.registrar_entrada_insumo(pg_temp.id('gaze'), 1, 30, NULL, NULL, NULL, true, NULL);
INSERT INTO _ret SELECT 'conta_gz', (SELECT id::text FROM public.contas WHERE insumo_lote_id = pg_temp.id('GZ')), NULL;
SELECT pg_temp.ok('J3 entrada sem saída se exclui, junto com a conta pendente',
    pg_temp.erro(format('SELECT public.excluir_entrada_insumo(%L)', pg_temp.id('GZ'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('J4 a conta pendente da entrada excluída sai do financeiro',
    (SELECT t FROM _ret WHERE k = 'conta_gz') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.contas WHERE id = (SELECT t FROM _ret WHERE k = 'conta_gz')::uuid));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('J5 insumo sem movimento se exclui',
    pg_temp.erro(format('SELECT public.excluir_insumo(%L)', pg_temp.id('acido'))) IS NULL);

-- ---------------------------------------------------------------------------
-- K. Resultado do mês e margem
-- ---------------------------------------------------------------------------
-- Despesa "Insumos" lançada à mão, paga hoje: continua no Resultado. A conta
-- da compra das luvas, paga hoje: fica fora (o consumo é que vira custo).
SELECT public.pagar_despesa((SELECT id FROM public.contas WHERE insumo_lote_id = pg_temp.id('LV')),
                            public.fn_hoje_sp(), 'pix', false);
INSERT INTO _ctx SELECT 'manual', public.criar_despesa(pg_temp.id('c1'), 'Algodão', 'insumos', 33, public.fn_hoje_sp());
SELECT public.pagar_despesa(pg_temp.id('manual'), public.fn_hoje_sp(), 'pix', false);
INSERT INTO _ret
SELECT 'res_' || chave, NULL, mes FROM public.financeiro_resultado(pg_temp.id('c1'), public.fn_hoje_sp())
 WHERE chave IN ('custo_insumos', 'perdas_insumos', 'despesa_insumos');
RESET ROLE;
INSERT INTO _ret
SELECT 'esperado_custo', NULL, COALESCE(sum(ic.custo), 0)
  FROM public.insumo_consumos ic JOIN public.agendamentos a ON a.id = ic.agendamento_id
 WHERE ic.clinica_id = pg_temp.id('c1')
   AND date_trunc('month', a.data_hora AT TIME ZONE 'America/Sao_Paulo')
       = date_trunc('month', public.fn_hoje_sp()::timestamp);
SELECT pg_temp.ok('K1 Resultado: "custo_insumos" soma o custo dos atendimentos do mês',
    (SELECT n FROM _ret WHERE k = 'res_custo_insumos') = (SELECT n FROM _ret WHERE k = 'esperado_custo'),
    format('%s / %s', (SELECT n FROM _ret WHERE k = 'res_custo_insumos'), (SELECT n FROM _ret WHERE k = 'esperado_custo')));
SELECT pg_temp.ok('K2 Resultado: "perdas_insumos" traz a perda de 5 U × R$ 11 = R$ 55',
    (SELECT n FROM _ret WHERE k = 'res_perdas_insumos') = 55, (SELECT n FROM _ret WHERE k = 'res_perdas_insumos')::text);
SELECT pg_temp.ok('K3 Resultado: a compra lançada pela entrada fica fora da despesa Insumos; a manual entra',
    (SELECT n FROM _ret WHERE k = 'res_despesa_insumos')
      = 33 + COALESCE((SELECT sum(valor) FROM public.contas
                        WHERE clinica_id = pg_temp.id('c1') AND despesa AND categoria = 'insumos'
                          AND status_pagamento = 'pago' AND insumo_lote_id IS NULL AND id <> pg_temp.id('manual')
                          AND date_trunc('month', data_pagamento AT TIME ZONE 'America/Sao_Paulo')
                              = date_trunc('month', public.fn_hoje_sp()::timestamp)), 0),
    (SELECT n FROM _ret WHERE k = 'res_despesa_insumos')::text);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('K4 margem por procedimento: o serviço traz atendimentos, receita e o custo dos insumos',
    (SELECT atendimentos >= 3 AND custo_insumos >= 720.80 + 3280 AND receita >= 2700
       FROM public.margem_procedimentos(pg_temp.id('c1'), public.fn_hoje_sp() - 10, public.fn_hoje_sp())
      WHERE servico_id = pg_temp.id('sA')),
    (SELECT format('%s / %s / %s', atendimentos, receita, custo_insumos)
       FROM public.margem_procedimentos(pg_temp.id('c1'), public.fn_hoje_sp() - 10, public.fn_hoje_sp())
      WHERE servico_id = pg_temp.id('sA')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('K5 sem a permissão Financeiro não lê a margem',
    pg_temp.erro(format('SELECT * FROM public.margem_procedimentos(%L, %L, %L)', pg_temp.id('c1'),
                        public.fn_hoje_sp() - 10, public.fn_hoje_sp())) = pg_temp.texto('financeiro.sem_permissao'));

-- ---------------------------------------------------------------------------
-- L. Alertas
-- ---------------------------------------------------------------------------
-- Um lote de luvas que vence em 15 dias.
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT public.registrar_entrada_insumo(pg_temp.id('luva'), 1, 40, 'LV15', public.fn_hoje_sp() + 15, NULL);
RESET ROLE;
DELETE FROM public.notificacoes WHERE clinica_id = pg_temp.id('c1') AND tipo = 'insumos_alerta';
SELECT public.fn_alertas_insumos();
SELECT pg_temp.ok('L1 o alerta do dia avisa o admin (toxina abaixo do mínimo, luvas vencendo em 15 dias)',
    EXISTS (SELECT 1 FROM public.notificacoes
             WHERE user_id = pg_temp.id('a1') AND clinica_id = pg_temp.id('c1') AND tipo = 'insumos_alerta'
               AND (metadata -> 'i18n' -> 'params' ->> 'baixo')::int >= 1
               AND (metadata -> 'i18n' -> 'params' ->> 'vencendo')::int >= 1),
    (SELECT metadata::text FROM public.notificacoes
      WHERE user_id = pg_temp.id('a1') AND clinica_id = pg_temp.id('c1') AND tipo = 'insumos_alerta' LIMIT 1));
SELECT public.fn_alertas_insumos();
SELECT pg_temp.ok('L2 sem nada novo, não avisa de novo',
    (SELECT count(*) FROM public.notificacoes
      WHERE user_id = pg_temp.id('a1') AND clinica_id = pg_temp.id('c1') AND tipo = 'insumos_alerta') = 1);
SELECT pg_temp.ok('L3 a profissional sem Estoque não recebe o alerta',
    NOT EXISTS (SELECT 1 FROM public.notificacoes
                 WHERE user_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1') AND tipo = 'insumos_alerta'));
SELECT pg_temp.ok('L4 o agendador roda às 09:15 de Brasília',
    EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'alertas_insumos' AND schedule = '15 12 * * *'));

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
