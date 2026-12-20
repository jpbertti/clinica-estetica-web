-- ============================================================================
-- Item 12.8, PR A: cupom da clínica
-- ----------------------------------------------------------------------------
-- Criar e editar (permissão, código, valor, período, limites, serviços,
-- cliente), quem lê, a prévia, aplicar (cliente e caixa), os limites (total,
-- por cliente, primeira visita, serviço, cliente só, período, ativo), as
-- travas (pago, outro desconto, cobrança pendente, link aberto, desconto
-- travado), tirar o cupom, a devolução do uso (cancelado, estorno), excluir e
-- o resumo.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/cupom_clinica.sql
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
-- As mensagens esperadas, lidas pelo dono (o papel authenticated não lê a tabela).
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'cupom.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
-- Criar cupom como o usuário atual.
CREATE FUNCTION pg_temp.criar(p_codigo TEXT, p_tipo TEXT, p_valor NUMERIC, p_inicio DATE DEFAULT NULL,
                              p_fim DATE DEFAULT NULL, p_max_usos INT DEFAULT NULL, p_por_cliente INT DEFAULT 1,
                              p_primeira BOOLEAN DEFAULT false, p_servicos UUID[] DEFAULT NULL,
                              p_cliente UUID DEFAULT NULL, p_ativo BOOLEAN DEFAULT true)
RETURNS UUID LANGUAGE sql AS $$
    SELECT public.salvar_cupom_clinica(pg_temp.id('c1'), NULL, p_codigo, p_tipo, p_valor, p_inicio, p_fim,
                                       p_max_usos, p_por_cliente, p_primeira, p_servicos, p_cliente, NULL, p_ativo);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.criar(TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, BOOLEAN)
    TO authenticated, anon;
-- Motivo da prévia (ou 'ok').
CREATE FUNCTION pg_temp.motivo(p_ag TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT COALESCE(r ->> 'motivo', 'ok')
      FROM public.validar_cupom_clinica(pg_temp.id(p_ag), p_codigo) r;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.motivo(TEXT, TEXT) TO authenticated, anon;
-- Erro de aplicar (NULL quando aplicou).
CREATE FUNCTION pg_temp.aplicar(p_ag TEXT, p_codigo TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format('SELECT public.aplicar_cupom_clinica(%L, %L)', pg_temp.id(p_ag), p_codigo));
$$;
GRANT EXECUTE ON FUNCTION pg_temp.aplicar(TEXT, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ag(p_id UUID) RETURNS public.agendamentos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.agendamentos WHERE id = p_id;
$$;
CREATE FUNCTION pg_temp.uso(p_ag UUID) RETURNS public.cupons_clinica_usos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.cupons_clinica_usos WHERE agendamento_id = p_ag ORDER BY criado_em DESC, id LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; sA UUID; sB UUID; sOutra UUID; outra UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000128c1';
    cli2 UUID := '00000000-0000-4000-a000-0000000128c2';
    i INT;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO outra FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO sA FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO sB FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> sA ORDER BY nome LIMIT 1;
    SELECT id INTO sOutra FROM public.servicos WHERE clinica_id = outra ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL OR sA IS NULL OR sB IS NULL OR sOutra IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.cupom@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cora Cupom Teste"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.cupom@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Dalia Outra Teste"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cora Cupom Teste', 'cliente.cupom@exemplo.com', '11955551281', 'cliente'),
           (cli2, 'Dalia Outra Teste', 'cliente2.cupom@exemplo.com', '11955551282', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, cli2, 'proprio') ON CONFLICT DO NOTHING;

    -- p1 começa sem nenhuma permissão (nem caixa nem financeiro).
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p1;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('sA', sA), ('sB', sB), ('sOutra', sOutra),
                            ('cli', cli), ('cli2', cli2);

    -- Agendamentos de R$ 150, serviço sA, em dias diferentes.
    --   ag1 a ag8: da cli; ag_pago: da cli, pago na clínica; ag_cli2: da cli2.
    FOR i IN 1..10 LOOP
        WITH a AS (
            INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                             status, valor_total)
            VALUES (c1, CASE WHEN i = 10 THEN cli2 ELSE cli END, p1, sA,
                    date_trunc('day', now()) + make_interval(days => 40 + i, hours => 14),
                    'pendente', 150)
            RETURNING id)
        INSERT INTO _ctx
        SELECT (ARRAY['ag1', 'ag2', 'ag3', 'ag4', 'ag5', 'ag6', 'ag7', 'ag8', 'ag_pago', 'ag_cli2'])[i], a.id FROM a;
    END LOOP;
    UPDATE public.agendamentos SET pago = true, valor_pago = 150, forma_pagamento = 'dinheiro'
     WHERE id = (SELECT v FROM _ctx WHERE k = 'ag_pago');
END $$;

-- ---------------------------------------------------------------------------
-- A. Criar e editar
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('A1 profissional sem a permissão Financeiro não cria cupom',
    pg_temp.erro($q$SELECT pg_temp.criar('VERAO10', 'percentual', 10)$q$) = pg_temp.texto('cupom.sem_permissao'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A2 código com espaço não vale',
    pg_temp.erro($q$SELECT pg_temp.criar('VER AO', 'percentual', 10)$q$) = pg_temp.texto('cupom.codigo_invalido'));
SELECT pg_temp.ok('A3 mais de 100% não vale',
    pg_temp.erro($q$SELECT pg_temp.criar('MUITO', 'percentual', 120)$q$) = pg_temp.texto('cupom.valor_invalido'));
SELECT pg_temp.ok('A4 fim antes do início não vale',
    pg_temp.erro($q$SELECT pg_temp.criar('DATAS', 'percentual', 10, public.fn_hoje_sp(), public.fn_hoje_sp() - 1)$q$)
      = pg_temp.texto('cupom.periodo_invalido'));
SELECT pg_temp.ok('A5 serviço de outra clínica não vale',
    pg_temp.erro(format($q$SELECT pg_temp.criar('OUTRA', 'percentual', 10, NULL, NULL, NULL, 1, false, ARRAY[%L]::uuid[])$q$,
                        pg_temp.id('sOutra'))) = pg_temp.texto('cupom.servico_invalido'));
SELECT pg_temp.ok('A6 cupom de uma cliente só exige cliente da clínica',
    pg_temp.erro(format($q$SELECT pg_temp.criar('SOELA', 'reais', 10, NULL, NULL, NULL, 1, false, NULL, %L)$q$,
                        pg_temp.id('p1'))) = pg_temp.texto('cupom.cliente_invalida'));

INSERT INTO _ctx SELECT 'verao', pg_temp.criar('verao10', 'percentual', 10);
INSERT INTO _ctx SELECT 'r20', pg_temp.criar('R20', 'reais', 20, NULL, NULL, 2, NULL);
INSERT INTO _ctx SELECT 'soserv', pg_temp.criar('SOSERV', 'percentual', 50, NULL, NULL, NULL, 1, false,
                                                ARRAY[pg_temp.id('sB')]);
INSERT INTO _ctx SELECT 'primeira', pg_temp.criar('PRIMEIRA', 'percentual', 15, NULL, NULL, NULL, 1, true);
INSERT INTO _ctx SELECT 'dalia', pg_temp.criar('DALIA', 'reais', 30, NULL, NULL, NULL, 1, false, NULL, pg_temp.id('cli2'));
INSERT INTO _ctx SELECT 'futuro', pg_temp.criar('FUTURO', 'percentual', 10, public.fn_hoje_sp() + 5);
INSERT INTO _ctx SELECT 'inativo', pg_temp.criar('INATIVO', 'percentual', 10, NULL, NULL, NULL, 1, false, NULL, NULL, false);
INSERT INTO _ctx SELECT 'vencido', pg_temp.criar('VENCIDO', 'percentual', 10, public.fn_hoje_sp() - 10, public.fn_hoje_sp() - 1);
INSERT INTO _ctx SELECT 'caixa5', pg_temp.criar('CAIXA5', 'reais', 5);

SELECT pg_temp.ok('A7 o código é guardado em maiúsculas',
    (SELECT codigo FROM public.cupons_clinica WHERE id = pg_temp.id('verao')) = 'VERAO10');
SELECT pg_temp.ok('A8 código repetido, mesmo em minúsculas, não vale',
    pg_temp.erro($q$SELECT pg_temp.criar('Verao10', 'reais', 5)$q$) = pg_temp.texto('cupom.codigo_repetido'));
SELECT pg_temp.ok('A9 sem limite por cliente fica nulo (ilimitado); o padrão é 1',
    (SELECT max_por_cliente FROM public.cupons_clinica WHERE id = pg_temp.id('r20')) IS NULL
    AND (SELECT max_por_cliente FROM public.cupons_clinica WHERE id = pg_temp.id('verao')) = 1);

-- ---------------------------------------------------------------------------
-- B. Quem lê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('B1 a cliente não lê os cupons da clínica', (SELECT count(*) FROM public.cupons_clinica) = 0);
SELECT pg_temp.ok('B2 a cliente não grava direto',
    pg_temp.erro(format($q$INSERT INTO public.cupons_clinica (clinica_id, codigo, tipo, valor, inicio)
                           VALUES (%L, 'HACK', 'percentual', 100, current_date)$q$, pg_temp.id('c1'))) IS NOT NULL);
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B3 profissional sem Financeiro não lê', (SELECT count(*) FROM public.cupons_clinica) = 0);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B4 o admin lê os cupons da clínica', (SELECT count(*) FROM public.cupons_clinica) = 9);

-- ---------------------------------------------------------------------------
-- C. Prévia e aplicar (a própria cliente)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret (k, j) SELECT 'prev1', public.validar_cupom_clinica(pg_temp.id('ag1'), ' verao10 ');
SELECT pg_temp.ok('C1 prévia: 10% de R$ 150 dá R$ 15 de desconto e R$ 135 de total',
    (SELECT (j ->> 'ok')::boolean AND (j ->> 'desconto')::numeric = 15 AND (j ->> 'total')::numeric = 135
            AND j ->> 'codigo' = 'VERAO10' AND NOT j ? 'cupom_id' FROM _ret WHERE k = 'prev1'),
    (SELECT j::text FROM _ret WHERE k = 'prev1'));
SELECT pg_temp.ok('C2 código que não existe', pg_temp.motivo('ag1', 'NADA') = 'nao_encontrado');
SELECT pg_temp.ok('C3 cupom de outra cliente responde como não encontrado', pg_temp.motivo('ag1', 'DALIA') = 'nao_encontrado');
SELECT pg_temp.ok('C4 inativo, ainda não começou e vencido',
    pg_temp.motivo('ag1', 'INATIVO') = 'inativo' AND pg_temp.motivo('ag1', 'FUTURO') = 'ainda_nao_vale'
    AND pg_temp.motivo('ag1', 'VENCIDO') = 'vencido');
SELECT pg_temp.ok('C5 cupom de outro serviço', pg_temp.motivo('ag1', 'SOSERV') = 'outro_servico');

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C6 outra cliente não usa cupom no agendamento da cli',
    pg_temp.aplicar('ag1', 'VERAO10') = pg_temp.texto('cupom.agendamento_invalido')
    AND pg_temp.motivo('ag1', 'VERAO10') = 'agendamento_invalido');

SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret (k, j) SELECT 'apl1', public.aplicar_cupom_clinica(pg_temp.id('ag1'), 'verao10');
SELECT pg_temp.ok('C7 aplicar devolve o desconto', (SELECT (j ->> 'ok')::boolean AND (j ->> 'total')::numeric = 135
                                                     FROM _ret WHERE k = 'apl1'));
SELECT pg_temp.ok('C8 a cliente lê o próprio uso', (SELECT count(*) FROM public.cupons_clinica_usos) = 1);
SELECT pg_temp.ok('C9 o mesmo cupom de novo: só 1 uso por cliente', pg_temp.aplicar('ag2', 'VERAO10') = pg_temp.texto('cupom.ja_usado'));
SELECT pg_temp.ok('C10 não soma com outro desconto', pg_temp.aplicar('ag1', 'R20') = pg_temp.texto('cupom.outro_desconto'));
SELECT pg_temp.ok('C11 R20 sem limite por cliente: a cli usa duas vezes',
    pg_temp.aplicar('ag2', 'R20') IS NULL AND pg_temp.aplicar('ag3', 'R20') IS NULL);
SELECT pg_temp.ok('C12 agendamento pago não aceita', pg_temp.motivo('ag_pago', 'CAIXA5') = 'agendamento_pago');

SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C13 R20 chegou a 2 usos: esgotado', pg_temp.aplicar('ag_cli2', 'R20') = pg_temp.texto('cupom.esgotado'));
SELECT pg_temp.ok('C14 primeira visita: a cli2 não tem atendimento concluído', pg_temp.aplicar('ag_cli2', 'PRIMEIRA') IS NULL);

RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C15 o agendamento ficou com o desconto do cupom',
    (pg_temp.ag(pg_temp.id('ag1'))).valor_total = 135 AND (pg_temp.ag(pg_temp.id('ag1'))).valor_original = 150
    AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_valor = 15 AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_tipo = 'percentual'
    AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_motivo = 'Cupom VERAO10'
    AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_aplicado_por = pg_temp.id('cli'));
SELECT pg_temp.ok('C16 o uso guarda o valor de antes e o desconto',
    (pg_temp.uso(pg_temp.id('ag1'))).valor_original = 150 AND (pg_temp.uso(pg_temp.id('ag1'))).desconto = 15
    AND (pg_temp.uso(pg_temp.id('ag1'))).devolvido_em IS NULL
    AND (pg_temp.ag(pg_temp.id('ag2'))).valor_total = 130);
SELECT pg_temp.ok('C17 a prévia não grava nada',
    (pg_temp.ag(pg_temp.id('ag4'))).valor_total = 150 AND (pg_temp.ag(pg_temp.id('ag4'))).desconto_valor = 0);

-- ag5 concluído: a cli já veio à clínica.
UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag5');
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('C18 primeira visita: a cli já tem atendimento concluído', pg_temp.motivo('ag4', 'PRIMEIRA') = 'so_primeira_visita');

-- ---------------------------------------------------------------------------
-- D. Caixa, travas, tirar e devolver
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('D1 profissional sem caixa não aplica cupom na cliente',
    pg_temp.aplicar('ag7', 'CAIXA5') = pg_temp.texto('cupom.agendamento_invalido'));
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.profissional_clinicas SET permissoes = '{"caixa": true}'::jsonb
 WHERE clinica_id = pg_temp.id('c1') AND profissional_id = pg_temp.id('p1');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('D2 com caixa, aplica', pg_temp.aplicar('ag7', 'caixa5') IS NULL);
SELECT pg_temp.ok('D3 com o cupom, o caixa não muda o desconto nem o valor direto',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET desconto_valor = 0, valor_total = 150 WHERE id = %L$q$,
                        pg_temp.id('ag7'))) = pg_temp.texto('cupom.desconto_travado'));
SELECT pg_temp.ok('D4 mudar outra coisa passa',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'confirmado' WHERE id = %L$q$,
                        pg_temp.id('ag7'))) IS NULL);
SELECT pg_temp.ok('D5 caixa sem Financeiro não vê o resumo',
    pg_temp.erro(format('SELECT * FROM public.cupons_clinica_resumo(%L)', pg_temp.id('c1')))
      = pg_temp.texto('cupom.sem_permissao'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D6 o uso do caixa registra quem aplicou',
    (pg_temp.uso(pg_temp.id('ag7'))).aplicado_por = pg_temp.id('p1')
    AND (pg_temp.ag(pg_temp.id('ag7'))).valor_total = 145);

-- Cobrança online pendente em ag6; ag4 num link de pagamento aberto.
INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, gateway_payment_id, metodo, tipo, valor, status)
VALUES (pg_temp.id('c1'), pg_temp.id('ag6'), 'pay_cupom_teste', 'pix', 'total', 150, 'pendente');
WITH c AS (
    INSERT INTO public.cobrancas_avulsas (clinica_id, cliente_id, nome, validade, total)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli'), 'Cora Cupom Teste', public.fn_hoje_sp() + 7, 150)
    RETURNING id)
INSERT INTO public.cobranca_avulsa_itens (cobranca_id, clinica_id, ordem, tipo, agendamento_id, nome,
                                          valor_unitario, valor_total)
SELECT c.id, pg_temp.id('c1'), 1, 'agendamento', pg_temp.id('ag4'), 'Atendimento', 150, 150 FROM c;

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('D7 com cobrança online pendente, não aplica', pg_temp.motivo('ag6', 'CAIXA5') = 'cobranca_pendente');
SELECT pg_temp.ok('D8 em link de pagamento aberto, não aplica', pg_temp.motivo('ag4', 'CAIXA5') = 'em_link');

-- Tirar: o valor volta e o uso volta.
SELECT pg_temp.ok('D9 tirar o cupom', pg_temp.erro(format('SELECT public.remover_cupom_clinica(%L)', pg_temp.id('ag1'))) IS NULL);
SELECT pg_temp.ok('D10 tirar de novo: não tem cupom',
    pg_temp.erro(format('SELECT public.remover_cupom_clinica(%L)', pg_temp.id('ag1'))) = pg_temp.texto('cupom.sem_cupom'));
SELECT pg_temp.ok('D11 com o uso devolvido, a cli usa o VERAO10 de novo', pg_temp.aplicar('ag8', 'VERAO10') IS NULL);

RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D12 tirado: valor de volta, sem desconto, uso devolvido como removido',
    (pg_temp.ag(pg_temp.id('ag1'))).valor_total = 150 AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_valor = 0
    AND (pg_temp.ag(pg_temp.id('ag1'))).valor_original IS NULL
    AND (pg_temp.ag(pg_temp.id('ag1'))).desconto_motivo IS NULL
    AND (pg_temp.uso(pg_temp.id('ag1'))).devolvido_motivo = 'removido');

-- Cancelado sem pagamento: o uso volta.
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('ag8');
SELECT pg_temp.ok('D13 cancelado sem pagamento: uso devolvido como cancelado',
    (pg_temp.uso(pg_temp.id('ag8'))).devolvido_motivo = 'cancelado');

-- Cancelado com valor pago: o uso fica; quando o estorno zera o valor, volta.
UPDATE public.agendamentos SET pago = true, valor_pago = 130, forma_pagamento = 'dinheiro' WHERE id = pg_temp.id('ag3');
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('ag3');
SELECT pg_temp.ok('D14 cancelado com valor pago: o uso fica',
    (pg_temp.uso(pg_temp.id('ag3'))).devolvido_em IS NULL);
UPDATE public.agendamentos SET pago = false, valor_pago = 0 WHERE id = pg_temp.id('ag3');
SELECT pg_temp.ok('D15 o estorno zera o valor do cancelado: o uso volta',
    (pg_temp.uso(pg_temp.id('ag3'))).devolvido_motivo = 'cancelado');

-- Depois de devolvido, o desconto do agendamento cancelado fica livre.
SELECT pg_temp.ok('D16 sem uso ativo, o desconto não está mais travado',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET desconto_valor = 0 WHERE id = %L$q$, pg_temp.id('ag8'))) IS NULL);

-- ---------------------------------------------------------------------------
-- E. Editar, excluir e resumo
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('E1 cupom já usado não muda o valor',
    pg_temp.erro(format($q$SELECT public.salvar_cupom_clinica(%L, %L, 'VERAO10', 'percentual', 20)$q$,
                        pg_temp.id('c1'), pg_temp.id('verao'))) = pg_temp.texto('cupom.uso_trava'));
INSERT INTO _ret (k, t) SELECT 'e2',
    pg_temp.erro(format($q$SELECT public.salvar_cupom_clinica(%L, %L, 'verao10', 'percentual', 10, NULL,
                           public.fn_hoje_sp() + 30, 50, 2, false, NULL, NULL, 'Promoção de verão', false)$q$,
                        pg_temp.id('c1'), pg_temp.id('verao')));
SELECT pg_temp.ok('E2 cupom já usado muda limite, fim e ativo',
    (SELECT t IS NULL FROM _ret WHERE k = 'e2')
    AND (SELECT NOT ativo AND max_usos = 50 AND max_por_cliente = 2 AND descricao = 'Promoção de verão'
           FROM public.cupons_clinica WHERE id = pg_temp.id('verao')),
    (SELECT t FROM _ret WHERE k = 'e2'));
SELECT pg_temp.ok('E3 cupom sem uso muda o valor',
    pg_temp.erro(format($q$SELECT public.salvar_cupom_clinica(%L, %L, 'FUTURO2', 'reais', 25, public.fn_hoje_sp() + 5)$q$,
                        pg_temp.id('c1'), pg_temp.id('futuro'))) IS NULL);
SELECT pg_temp.ok('E4 com uso ativo, não exclui',
    pg_temp.erro(format('SELECT public.excluir_cupom_clinica(%L)', pg_temp.id('r20'))) = pg_temp.texto('cupom.exclui_com_uso'));
INSERT INTO _ret (k, t) SELECT 'e5', pg_temp.erro(format('SELECT public.excluir_cupom_clinica(%L)', pg_temp.id('verao')));
SELECT pg_temp.ok('E5 só com usos devolvidos, exclui',
    (SELECT t IS NULL FROM _ret WHERE k = 'e5')
    AND NOT EXISTS (SELECT 1 FROM public.cupons_clinica WHERE id = pg_temp.id('verao')),
    (SELECT t FROM _ret WHERE k = 'e5'));
SELECT pg_temp.ok('E6 resumo: R20 com 1 uso ativo, R$ 20 de desconto e R$ 130 de atendimento',
    (SELECT usos = 1 AND desconto = 20 AND faturado = 130
       FROM public.cupons_clinica_resumo(pg_temp.id('c1')) WHERE cupom_id = pg_temp.id('r20')),
    (SELECT format('%s / %s / %s', usos, desconto, faturado)
       FROM public.cupons_clinica_resumo(pg_temp.id('c1')) WHERE cupom_id = pg_temp.id('r20')));
SELECT pg_temp.ok('E7 resumo: cupom sem uso aparece com zero',
    (SELECT usos = 0 AND desconto = 0 FROM public.cupons_clinica_resumo(pg_temp.id('c1'))
      WHERE cupom_id = pg_temp.id('soserv')));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E8 profissional sem Financeiro não exclui',
    pg_temp.erro(format('SELECT public.excluir_cupom_clinica(%L)', pg_temp.id('soserv'))) = pg_temp.texto('cupom.sem_permissao'));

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
