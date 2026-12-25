-- ============================================================================
-- Testes: caixa fechado não muda, e toda mudança fica registrada (auditoria, P-02)
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/caixa_fechado.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;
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

-- Roda o SQL e devolve quantas linhas mudou (a RLS esconde a linha em vez de dar erro).
CREATE FUNCTION pg_temp.linhas(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.linhas(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.lancar(p_caixa UUID, p_valor NUMERIC, p_categoria TEXT, p_quem UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format($f$INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria,
                                                forma_pagamento, data_vencimento, data_pagamento, caixa_id, criado_por)
                     VALUES (%L, 'Sangria: troco', %L, 'pagar', 'pago', %L, 'dinheiro', current_date, now(), %L, %L)$f$,
                  pg_temp.id('c1'), p_valor, p_categoria, p_caixa, p_quem);
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; adm1 UUID; adm2 UUID; prof UUID; cx UUID; ct UUID; cx2 UUID;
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
    DELETE FROM auth.mfa_factors WHERE user_id IN (adm1, adm2, prof);
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() WHERE clinica_id IN (c1, c2) AND status = 'aberto';
    UPDATE public.profissional_clinicas SET permissoes = '{"caixa": true}'::jsonb
     WHERE profissional_id = prof AND clinica_id = c1;

    -- Um caixa de ontem, já fechado, com um atendimento recebido em dinheiro.
    INSERT INTO public.caixas (clinica_id, usuario_id, aberto_em, saldo_inicial, status)
    VALUES (c1, adm1, now() - interval '1 day', 100, 'aberto') RETURNING id INTO cx;
    INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, forma_pagamento,
                               data_vencimento, data_pagamento, caixa_id)
    VALUES (c1, 'Atendimento', 500, 'receber', 'pago', 'procedimento', 'dinheiro', current_date - 1,
            now() - interval '1 day', cx) RETURNING id INTO ct;
    UPDATE public.caixas SET status = 'fechado', fechado_em = now() - interval '12 hours', saldo_final_real = 600 WHERE id = cx;
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status)
    VALUES (c2, adm2, 0, 'aberto') RETURNING id INTO cx2;
    DELETE FROM public.financeiro_auditoria;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('adm1', adm1), ('adm2', adm2), ('prof', prof),
                            ('velho', cx), ('conta', ct), ('outra', cx2);
END $$;

-- ── F. Quem tem só 'caixa' não mexe no que está fechado ─────────────────────
SELECT pg_temp.como(pg_temp.id('prof'));
SELECT pg_temp.ok('F1 não altera o saldo de um caixa fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(format('UPDATE public.caixas SET saldo_final_real = 200 WHERE id = %L', pg_temp.id('velho'))) r) x;
SELECT pg_temp.ok('F2 não reabre direto na tabela', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(format($q$UPDATE public.caixas SET status = 'aberto' WHERE id = %L$q$, pg_temp.id('velho'))) r) x;
SELECT pg_temp.ok('F3 não apaga o caixa',
                  pg_temp.linhas(format('DELETE FROM public.caixas WHERE id = %L', pg_temp.id('velho'))) = 0);
SELECT pg_temp.ok('F4 não muda o valor de um lançamento',
                  pg_temp.linhas(format('UPDATE public.contas SET valor = 1 WHERE id = %L', pg_temp.id('conta'))) = 0);
SELECT pg_temp.ok('F5 não apaga um lançamento',
                  pg_temp.linhas(format('DELETE FROM public.contas WHERE id = %L', pg_temp.id('conta'))) = 0);
SELECT pg_temp.ok('F6 não lança em caixa fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('velho'), 50, 'sangria', pg_temp.id('prof'))) r) x;
SELECT pg_temp.ok('F7 não reabre pela função', r LIKE 'Só o admin%', r)
  FROM (SELECT pg_temp.erro(format($q$SELECT public.reabrir_caixa(%L, 'erro no troco')$q$, pg_temp.id('velho'))) r) x;

-- ── A. O caixa do dia continua funcionando ──────────────────────────────────
WITH novo AS (
    INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status, aberto_em, saldo_final_real)
    VALUES (pg_temp.id('c1'), pg_temp.id('adm1'), 80, 'fechado', now() - interval '9 days', 999)
    RETURNING id
) INSERT INTO _ctx SELECT 'novo', id FROM novo;
SELECT pg_temp.ok('A1 abre sempre aberto, agora, no nome de quem está logado e sem saldo final',
                  status = 'aberto' AND usuario_id = pg_temp.id('prof') AND aberto_em = now() AND saldo_final_real IS NULL,
                  row(c.*)::text)
  FROM public.caixas c WHERE id = pg_temp.id('novo');
SELECT pg_temp.ok('A2 faz sangria no caixa aberto', r IS NULL, r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('novo'), 30, 'sangria', pg_temp.id('prof'))) r) x;
SELECT pg_temp.ok('A3 não lança no nome de outra pessoa', r LIKE '%row-level security%', r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('novo'), 30, 'sangria', pg_temp.id('adm1'))) r) x;
SELECT pg_temp.ok('A4 não inventa venda nem atendimento na mão', r LIKE '%row-level security%', r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('novo'), 30, c, pg_temp.id('prof'))) r
          FROM unnest(ARRAY['procedimento', 'venda_produto']) c) x;
SELECT pg_temp.ok('A5 não lança no caixa de outra clínica', r LIKE '%row-level security%', r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('outra'), 30, 'sangria', pg_temp.id('prof'))) r) x;
SELECT pg_temp.ok('A6 não muda o saldo inicial', r LIKE 'Os dados de abertura%', r)
  FROM (SELECT pg_temp.erro(format('UPDATE public.caixas SET saldo_inicial = 0 WHERE id = %L', pg_temp.id('novo'))) r) x;
SELECT pg_temp.ok('A7 não apaga nem altera a sangria que fez',
                  pg_temp.linhas(format('DELETE FROM public.contas WHERE caixa_id = %L', pg_temp.id('novo'))) = 0
                  AND pg_temp.linhas(format('UPDATE public.contas SET valor = 1 WHERE caixa_id = %L', pg_temp.id('novo'))) = 0);

-- Reabrir com outro aberto não pode, nem para o admin.
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('R1 com outro caixa aberto não reabre', r LIKE 'Já existe um caixa aberto%', r)
  FROM (SELECT pg_temp.erro(format($q$SELECT public.reabrir_caixa(%L, 'erro no troco')$q$, pg_temp.id('velho'))) r) x;

SELECT pg_temp.como(pg_temp.id('prof'));
UPDATE public.caixas SET status = 'fechado', saldo_final_real = 50, fechado_em = now() - interval '5 days'
 WHERE id = pg_temp.id('novo');
SELECT pg_temp.ok('A8 fecha, com a hora do servidor', status = 'fechado' AND fechado_em = now() AND saldo_final_real = 50)
  FROM public.caixas WHERE id = pg_temp.id('novo');
SELECT pg_temp.ok('A9 quem tem só caixa não lê o registro', count(*) = 0) FROM public.financeiro_auditoria;

-- ── D. As funções do banco também respeitam o caixa fechado ─────────────────
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('D1 admin também não altera caixa fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(format('UPDATE public.caixas SET saldo_final_real = 1 WHERE id = %L', pg_temp.id('velho'))) r) x;
RESET ROLE;
-- Como dentro de uma função SECURITY DEFINER: dono da tabela, pessoa logada.
SELECT pg_temp.ok('D2 função não lança em caixa fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(pg_temp.lancar(pg_temp.id('velho'), 50, 'sangria', pg_temp.id('adm1'))) r) x;
SELECT pg_temp.ok('D3 função não tira lançamento de caixa fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(format('DELETE FROM public.contas WHERE id = %L', pg_temp.id('conta'))) r) x;
SELECT pg_temp.ok('D4 função não muda valor de lançamento fechado', r LIKE 'Este caixa já foi fechado%', r)
  FROM (SELECT pg_temp.erro(format('UPDATE public.contas SET valor = 1 WHERE id = %L', pg_temp.id('conta'))) r) x;
SELECT pg_temp.ok('D5 corrigir o título continua liberado', r IS NULL, r)
  FROM (SELECT pg_temp.erro(format($q$UPDATE public.contas SET titulo = 'Limpeza de pele' WHERE id = %L$q$, pg_temp.id('conta'))) r) x;

-- ── R. Reabrir com motivo ───────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('R2 admin de outra clínica não acha o caixa', r LIKE 'Caixa não encontrado%', r)
  FROM (SELECT pg_temp.erro(format($q$SELECT public.reabrir_caixa(%L, 'erro no troco')$q$, pg_temp.id('velho'))) r) x;
SELECT pg_temp.como(pg_temp.id('adm1'));
SELECT pg_temp.ok('R3 sem motivo não reabre', r LIKE 'Conte o motivo%', r)
  FROM (SELECT pg_temp.erro(format($q$SELECT public.reabrir_caixa(%L, '  ')$q$, pg_temp.id('velho'))) r) x;
SELECT public.reabrir_caixa(pg_temp.id('velho'), ' Troco lançado errado ');
SELECT pg_temp.ok('R4 admin reabre com motivo', status = 'aberto' AND fechado_em IS NULL)
  FROM public.caixas WHERE id = pg_temp.id('velho');
SELECT pg_temp.ok('R5 fica registrado quem reabriu, por quê e o saldo que estava',
                  count(*) = 1 AND bool_and(usuario_id = pg_temp.id('adm1') AND motivo = 'Troco lançado errado'
                                            AND (antes ->> 'saldo_final_real')::numeric = 600))
  FROM public.financeiro_auditoria WHERE registro_id = pg_temp.id('velho') AND acao = 'reabrir';
SELECT pg_temp.ok('R6 abrir e fechar do dia também ficaram, em ordem',
                  array_agg(acao ORDER BY id) = ARRAY['abrir', 'fechar'], array_agg(acao ORDER BY id)::text)
  FROM public.financeiro_auditoria WHERE registro_id = pg_temp.id('novo');

-- ── L. O registro ───────────────────────────────────────────────────────────
SELECT pg_temp.ok('L1 nem o admin grava, altera ou apaga o registro', bool_and(r LIKE 'permission denied%'), string_agg(r, ' | '))
  FROM (SELECT pg_temp.erro(q) r FROM unnest(ARRAY[
        'DELETE FROM public.financeiro_auditoria',
        $q$UPDATE public.financeiro_auditoria SET motivo = 'x'$q$,
        format($q$INSERT INTO public.financeiro_auditoria (clinica_id, tabela, registro_id, acao) VALUES (%L, 'caixas', %L, 'abrir')$q$,
               pg_temp.id('c1'), pg_temp.id('velho'))]) q) x;
RESET ROLE;
UPDATE public.contas SET valor = 450 WHERE id = pg_temp.id('conta');
DELETE FROM public.contas WHERE id = pg_temp.id('conta');
SELECT pg_temp.ok('L2 mudança e exclusão de lançamento guardam o valor antigo e o novo',
                  array_agg(acao || ':' || (antes ->> 'valor') || '>' || COALESCE(depois ->> 'valor', '') ORDER BY id)
                      = ARRAY['alterar:500.00>450.00', 'excluir:450.00>'],
                  array_agg(acao || ':' || (antes ->> 'valor') || '>' || COALESCE(depois ->> 'valor', '') ORDER BY id)::text)
  FROM public.financeiro_auditoria WHERE registro_id = pg_temp.id('conta');
SELECT pg_temp.como(pg_temp.id('adm2'));
SELECT pg_temp.ok('L3 outra clínica não lê o registro', count(*) = 0)
  FROM public.financeiro_auditoria WHERE clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.dono();

-- ── Resultado (o erro desfaz tudo) ──────────────────────────────────────────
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
