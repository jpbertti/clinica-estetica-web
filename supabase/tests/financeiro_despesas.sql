-- ============================================================================
-- Testes: despesas do financeiro (item 11.1, PR A) e a permissão 'financeiro'.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/financeiro_despesas.sql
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

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
-- Depois do RESET ROLE: limpa o JWT.
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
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

DO $$
DECLARE
    c1 UUID; c2 UUID; adm1 UUID; adm2 UUID; prof UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO adm1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO prof FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.clinica_id, pc.profissional_id INTO c2, adm2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id <> c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR adm1 IS NULL OR prof IS NULL OR adm2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('adm1', adm1), ('adm2', adm2), ('prof', prof);

    -- Sem 2FA nos usuários de teste, sem caixa aberto, profissional sem permissões.
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id = c1 AND status = 'aberto';
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = prof AND clinica_id = c1;
END $$;

-- ── Admin cria ──────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
INSERT INTO _ctx
SELECT 'simples', public.criar_despesa(pg_temp.id('c1'), 'Aluguel de dezembro', 'aluguel', 2500, DATE '2026-12-10',
                                       'Imobiliária Exemplo', 'boleto', NULL, 1, NULL);
INSERT INTO _ctx
SELECT 'serie', public.criar_despesa(pg_temp.id('c1'), 'Internet', 'outros', 100, DATE '2027-01-31',
                                     NULL, 'pix', NULL, 12, NULL);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('D1 despesa simples: uma linha pendente, fora do caixa',
    (SELECT count(*) = 1 AND bool_and(despesa AND status_pagamento = 'pendente' AND caixa_id IS NULL
                                       AND tipo_conta = 'pagar' AND fornecedor = 'Imobiliária Exemplo')
       FROM public.contas WHERE id = pg_temp.id('simples')));

SELECT pg_temp.ok('D2 repetir 12 vezes cria 12, uma por mês (31/01 cai no fim de fevereiro)',
    (SELECT count(*) = 12 AND min(data_vencimento) = DATE '2027-01-31'
            AND max(data_vencimento) = DATE '2027-12-31'
            AND bool_or(data_vencimento = DATE '2027-02-28')
       FROM public.contas
      WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))));

-- ── Validação ───────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('D3 valor zero é recusado',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'aluguel', 0, current_date)$q$, pg_temp.id('c1'))) LIKE 'Confira a despesa%');
SELECT pg_temp.ok('D4 categoria fora da lista é recusada',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'viagem', 10, current_date)$q$, pg_temp.id('c1'))) LIKE 'Confira a despesa%');
SELECT pg_temp.ok('D5 comprovante na pasta de outra clínica é recusado',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'aluguel', 10, current_date, NULL, NULL, NULL, 1, %L)$q$,
                        pg_temp.id('c1'), pg_temp.id('c2') || '/recibo.pdf')) IS NOT NULL);
SELECT pg_temp.ok('D6 repetir mais de 60 vezes é recusado',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'aluguel', 10, current_date, NULL, NULL, NULL, 61)$q$, pg_temp.id('c1'))) LIKE 'Escolha de 1 a 60%');
SELECT pg_temp.ok('D7 zero vezes é recusado',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'aluguel', 10, current_date, NULL, NULL, NULL, 0)$q$, pg_temp.id('c1'))) LIKE 'Escolha de 1 a 60%');
INSERT INTO _ctx
SELECT 'serie60', public.criar_despesa(pg_temp.id('c1'), 'Equipamento parcelado', 'outros', 150, DATE '2027-01-15',
                                       NULL, 'boleto', NULL, 60, NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('D8 repetir 60 vezes cria 60, até dezembro de 2031',
    (SELECT count(*) = 60 AND max(data_vencimento) = DATE '2031-12-15'
       FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie60'))));
DELETE FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie60'));

-- ── Permissões ──────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P1 profissional sem financeiro não cria',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'X', 'aluguel', 10, current_date)$q$, pg_temp.id('c1'))) LIKE 'Você não tem permissão%');
SELECT pg_temp.ok('P2 profissional sem financeiro não vê despesas',
    NOT EXISTS (SELECT 1 FROM public.contas WHERE despesa));
RESET ROLE;
SELECT pg_temp.dono();

UPDATE public.profissional_clinicas SET permissoes = '{"caixa": true}'::jsonb
 WHERE profissional_id = pg_temp.id('prof') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P3 só com caixa: não vê despesa que não passou pelo caixa',
    NOT EXISTS (SELECT 1 FROM public.contas WHERE despesa));
UPDATE public.contas SET valor = 1 WHERE id = pg_temp.id('simples');
SELECT pg_temp.ok('P4 só com caixa: não cria despesa direto na tabela',
    pg_temp.erro(format($q$INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, categoria, data_vencimento, despesa)
                          VALUES (%L, 'X', 10, 'pagar', 'aluguel', current_date, true)$q$, pg_temp.id('c1'))) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('P5 só com caixa: não altera despesa direto na tabela',
    (SELECT valor = 2500 FROM public.contas WHERE id = pg_temp.id('simples')));

UPDATE public.profissional_clinicas SET permissoes = '{"financeiro": true}'::jsonb
 WHERE profissional_id = pg_temp.id('prof') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('P6 profissional com financeiro vê as despesas',
    (SELECT count(*) = 13 FROM public.contas WHERE despesa AND clinica_id = pg_temp.id('c1')));
SELECT pg_temp.ok('P7 profissional com financeiro cria',
    pg_temp.erro(format($q$SELECT public.criar_despesa(%L, 'Luvas', 'insumos', 80, current_date)$q$, pg_temp.id('c1'))) IS NULL);
SELECT pg_temp.ok('P8 com financeiro mas sem caixa: não paga pelo caixa',
    pg_temp.erro(format($q$SELECT public.pagar_despesa(%L, current_date, 'dinheiro', true)$q$, pg_temp.id('simples'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('P9 admin de outra clínica não vê as despesas',
    NOT EXISTS (SELECT 1 FROM public.contas WHERE despesa AND clinica_id = pg_temp.id('c1')));
SELECT pg_temp.ok('P10 admin de outra clínica não paga',
    pg_temp.erro(format($q$SELECT public.pagar_despesa(%L, current_date, 'pix')$q$, pg_temp.id('simples'))) LIKE 'Você não tem permissão%');
SELECT pg_temp.ok('P11 admin de outra clínica não exclui',
    pg_temp.erro(format($q$SELECT public.excluir_despesa(%L)$q$, pg_temp.id('simples'))) LIKE 'Você não tem permissão%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('P12 visitante não chama as funções',
    NOT has_function_privilege('anon', 'public.criar_despesa(uuid,text,text,numeric,date,text,text,text,integer,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.pagar_despesa(uuid,date,text,boolean)', 'EXECUTE'));

-- ── Pagar ───────────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('G1 data no futuro é recusada',
    pg_temp.erro(format($q$SELECT public.pagar_despesa(%L, current_date + 5, 'pix')$q$, pg_temp.id('simples'))) LIKE 'A data do pagamento%');
SELECT pg_temp.ok('G2 pelo caixa sem caixa aberto é recusado',
    pg_temp.erro(format($q$SELECT public.pagar_despesa(%L, current_date, 'dinheiro', true)$q$, pg_temp.id('simples'))) LIKE 'Não há caixa aberto%');
SELECT public.pagar_despesa(pg_temp.id('simples'), current_date - 3, 'boleto');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G3 pago por fora: data informada, fora do caixa',
    (SELECT status_pagamento = 'pago' AND caixa_id IS NULL
            AND (data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date = current_date - 3
       FROM public.contas WHERE id = pg_temp.id('simples')));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('G4 pagar de novo é recusado',
    pg_temp.erro(format($q$SELECT public.pagar_despesa(%L, current_date, 'pix')$q$, pg_temp.id('simples'))) LIKE 'Esta despesa já está paga%');
SELECT pg_temp.ok('G5 paga não pode ser excluída',
    pg_temp.erro(format($q$SELECT public.excluir_despesa(%L)$q$, pg_temp.id('simples'))) LIKE 'Desfaça o pagamento%');
SELECT pg_temp.ok('G6 paga não muda de valor',
    pg_temp.erro(format($q$SELECT public.atualizar_despesa(%L, 'Aluguel de dezembro', 'aluguel', 3000, DATE '2026-12-10')$q$, pg_temp.id('simples'))) LIKE 'Desfaça o pagamento%');
SELECT public.desfazer_pagamento_despesa(pg_temp.id('simples'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G7 desfazer volta a pendente',
    (SELECT status_pagamento = 'pendente' AND data_pagamento IS NULL FROM public.contas WHERE id = pg_temp.id('simples')));

-- Pelo caixa
WITH novo AS (
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('adm1'), 500, 'aberto') RETURNING id
)
INSERT INTO _ctx SELECT 'caixa', id FROM novo;
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.pagar_despesa(pg_temp.id('simples'), NULL, 'dinheiro', true);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('G8 pago pelo caixa: vira saída do caixa aberto',
    (SELECT status_pagamento = 'pago' AND caixa_id = pg_temp.id('caixa') FROM public.contas WHERE id = pg_temp.id('simples')));

UPDATE public.profissional_clinicas SET permissoes = '{"caixa": true}'::jsonb
 WHERE profissional_id = pg_temp.id('prof') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('G9 só com caixa: vê a despesa que saiu do caixa, e só ela',
    (SELECT count(*) = 1 AND bool_and(id = pg_temp.id('simples')) FROM public.contas WHERE despesa));
RESET ROLE;
SELECT pg_temp.dono();

UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE id = pg_temp.id('caixa');
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('G10 caixa fechado: o pagamento não é desfeito',
    pg_temp.erro(format($q$SELECT public.desfazer_pagamento_despesa(%L)$q$, pg_temp.id('simples'))) LIKE 'O caixa deste pagamento%');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Série: editar e excluir "esta e as próximas" ────────────────────────────
INSERT INTO _ctx
SELECT 'serie_marco', id FROM public.contas
 WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))
   AND data_vencimento = DATE '2027-03-31';
INSERT INTO _ctx
SELECT 'serie_junho', id FROM public.contas
 WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))
   AND data_vencimento = DATE '2027-06-30';

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.pagar_despesa(pg_temp.id('serie'), current_date, 'pix');
SELECT public.atualizar_despesa(pg_temp.id('serie_marco'), 'Internet fibra', 'outros', 120, DATE '2027-03-31',
                                NULL, 'pix', NULL, NULL, 'proximas');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S1 editar "esta e as próximas" muda de março em diante',
    (SELECT bool_and(CASE WHEN data_vencimento >= DATE '2027-03-31' THEN valor = 120 AND titulo = 'Internet fibra'
                          ELSE valor = 100 AND titulo = 'Internet' END)
       FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.atualizar_despesa(pg_temp.id('serie_marco'), 'Internet fibra', 'outros', 130, DATE '2027-04-02',
                                NULL, 'pix', NULL, NULL, 'esta');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S2 editar "só esta" não mexe nas outras',
    (SELECT count(*) FILTER (WHERE valor = 130) = 1 AND bool_or(data_vencimento = DATE '2027-04-02')
       FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.excluir_despesa(pg_temp.id('serie_junho'), 'proximas');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S3 excluir "esta e as próximas" deixa janeiro a maio',
    (SELECT count(*) = 5 AND max(data_vencimento) < DATE '2027-06-01'
       FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))));

SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT public.excluir_despesa(pg_temp.id('serie_marco'), 'esta');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S4 excluir "só esta" tira uma',
    (SELECT count(*) = 4 FROM public.contas WHERE serie_id = (SELECT serie_id FROM public.contas WHERE id = pg_temp.id('serie'))));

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
