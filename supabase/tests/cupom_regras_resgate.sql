-- ============================================================================
-- Fase 3, item 3.2: regras do cupom no resgate
-- ----------------------------------------------------------------------------
-- O app só tem cupom da assinatura (mensalidade da clínica); não existe cupom
-- de serviço. Este arquivo cobre as regras do resgate que ainda não tinham
-- teste: inativo, vencido, plano e ciclo, e que a recusa não gasta uso. O
-- código exato, o limite de usos, o resgate repetido e a devolução estão em
-- seguranca_c09_c16_c19_cobranca.sql; validar_cupom (tela), em
-- seguranca_cupom_avaliacoes.sql.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/cupom_regras_resgate.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica e dois planos ativos).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, service_role;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, service_role;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, service_role;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, v JSONB);
GRANT ALL ON _ret TO authenticated, service_role;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.como_servico() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
    SELECT set_config('role', 'service_role', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.ret(p_k TEXT) RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT v FROM _ret WHERE k = p_k;
$$;
-- Resgata como a Edge Function e guarda o retorno em _ret[k].
CREATE FUNCTION pg_temp.resgatar(p_k TEXT, p_codigo TEXT, p_plano TEXT, p_ciclo TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE r JSONB;
BEGIN
    BEGIN
        EXECUTE 'SELECT public.fn_cupom_plataforma_resgatar($1, $2, $3, $4)'
           INTO r USING pg_temp.id('c1'), p_codigo, pg_temp.id(p_plano), p_ciclo;
    EXCEPTION WHEN OTHERS THEN
        r := jsonb_build_object('ok', false, 'erro', SQLERRM);
    END;
    INSERT INTO _ret (k, v) VALUES (p_k, r) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
END;
$$;
-- validar_cupom como a admin (o que a tela mostra).
CREATE FUNCTION pg_temp.validar(p_k TEXT, p_codigo TEXT, p_plano TEXT, p_ciclo TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE r JSONB;
BEGIN
    BEGIN
        EXECUTE 'SELECT public.validar_cupom($1, $2, $3)'
           INTO r USING p_codigo, pg_temp.id(p_plano), p_ciclo;
    EXCEPTION WHEN OTHERS THEN
        r := jsonb_build_object('ok', false, 'erro', SQLERRM);
    END;
    INSERT INTO _ret (k, v) VALUES (p_k, r) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
END;
$$;
CREATE FUNCTION pg_temp.usos(p_codigo TEXT) RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT usos FROM public.cupons WHERE codigo = p_codigo;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE c1 UUID; a1 UUID; pa UUID; pb UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT id INTO pa FROM public.planos_assinatura WHERE ativo ORDER BY ordem, id LIMIT 1;
    SELECT id INTO pb FROM public.planos_assinatura WHERE ativo AND id <> pa ORDER BY ordem, id LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR pa IS NULL OR pb IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e dois planos ativos).';
    END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('pa', pa), ('pb', pb);

    INSERT INTO public.cupons (codigo, tipo, valor, ativo, validade, max_usos, usos, duracao_cobrancas,
                               planos_ids, ciclos) VALUES
        ('INATIVO32',  'percentual', 10, false, NULL,               NULL, 0, 1, NULL,         NULL),
        ('VENCIDO32',  'percentual', 10, true,  current_date - 1,   NULL, 0, 1, NULL,         NULL),
        ('HOJE32',     'reais',      15, true,  current_date,       NULL, 0, 3, NULL,         NULL),
        ('PLANOA32',   'percentual', 20, true,  NULL,               NULL, 0, 1, ARRAY[pa],    NULL),
        ('ANUAL32',    'percentual', 30, true,  NULL,               NULL, 0, 1, NULL,         ARRAY['anual']),
        ('COMBINA32',  'percentual', 25, true,  NULL,               5,    0, 2, ARRAY[pa],    ARRAY['mensal','anual']);
END $$;

-- ---------------------------------------------------------------------------
-- U. Recusas do resgate (como o servidor)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('inativo', 'INATIVO32', 'pa', 'mensal');
SELECT pg_temp.resgatar('vencido', 'VENCIDO32', 'pa', 'mensal');
SELECT pg_temp.resgatar('plano',   'PLANOA32',  'pb', 'mensal');
SELECT pg_temp.resgatar('ciclo',   'ANUAL32',   'pa', 'mensal');
SELECT pg_temp.resgatar('comb_pl', 'COMBINA32', 'pb', 'mensal');
SELECT pg_temp.resgatar('comb_ci', 'COMBINA32', 'pa', 'semestral');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('U1 cupom desligado: "inativo"', pg_temp.ret('inativo')->>'motivo' = 'inativo',
                  pg_temp.ret('inativo')::text);
SELECT pg_temp.ok('U2 cupom vencido ontem: "expirado"', pg_temp.ret('vencido')->>'motivo' = 'expirado',
                  pg_temp.ret('vencido')::text);
SELECT pg_temp.ok('U3 cupom de outro plano: "plano"', pg_temp.ret('plano')->>'motivo' = 'plano',
                  pg_temp.ret('plano')::text);
SELECT pg_temp.ok('U4 cupom só do anual no mensal: "ciclo"', pg_temp.ret('ciclo')->>'motivo' = 'ciclo',
                  pg_temp.ret('ciclo')::text);
SELECT pg_temp.ok('U5 plano e ciclo juntos: o plano errado recusa', pg_temp.ret('comb_pl')->>'motivo' = 'plano',
                  pg_temp.ret('comb_pl')::text);
SELECT pg_temp.ok('U6 plano e ciclo juntos: o ciclo errado recusa', pg_temp.ret('comb_ci')->>'motivo' = 'ciclo',
                  pg_temp.ret('comb_ci')::text);
SELECT pg_temp.ok('U7 nenhuma recusa gastou uso nem registrou resgate',
                  (SELECT sum(usos) FROM public.cupons WHERE codigo LIKE '%32') = 0
                  AND NOT EXISTS (SELECT 1 FROM public.cupons_resgates r JOIN public.cupons c ON c.id = r.cupom_id
                                   WHERE c.codigo LIKE '%32'),
                  (SELECT string_agg(codigo || '=' || usos, ', ') FROM public.cupons WHERE codigo LIKE '%32'));

-- ---------------------------------------------------------------------------
-- A. Resgates aceitos
-- ---------------------------------------------------------------------------
SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('hoje',    'HOJE32',    'pb', 'semestral');
SELECT pg_temp.resgatar('comb_ok', 'COMBINA32', 'pa', 'anual');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('A1 cupom que vence hoje ainda vale', (pg_temp.ret('hoje')->>'ok')::boolean,
                  pg_temp.ret('hoje')::text);
SELECT pg_temp.ok('A2 o resgate devolve tipo, valor e duração para a cobrança',
                  pg_temp.ret('hoje')->>'tipo' = 'reais' AND (pg_temp.ret('hoje')->>'valor')::numeric = 15
                  AND (pg_temp.ret('hoje')->>'duracao_cobrancas')::int = 3,
                  pg_temp.ret('hoje')::text);
SELECT pg_temp.ok('A3 plano e ciclo certos: resgata e conta 1 uso',
                  (pg_temp.ret('comb_ok')->>'ok')::boolean AND pg_temp.usos('COMBINA32') = 1,
                  pg_temp.ret('comb_ok')::text || ' usos=' || pg_temp.usos('COMBINA32'));

-- ---------------------------------------------------------------------------
-- V. A tela (validar_cupom) concorda com o resgate
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.validar('v_inativo', 'INATIVO32', 'pa', 'mensal');
SELECT pg_temp.validar('v_vencido', 'VENCIDO32', 'pa', 'mensal');
SELECT pg_temp.validar('v_plano',   'PLANOA32',  'pb', 'mensal');
SELECT pg_temp.validar('v_ciclo',   'ANUAL32',   'pa', 'mensal');
SELECT pg_temp.validar('v_ok',      'PLANOA32',  'pa', 'mensal');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('V1 inativo e vencido: a tela diz só "inválido"',
                  pg_temp.ret('v_inativo')->>'motivo' = 'invalido' AND pg_temp.ret('v_vencido')->>'motivo' = 'invalido',
                  pg_temp.ret('v_inativo')::text || ' ' || pg_temp.ret('v_vencido')::text);
SELECT pg_temp.ok('V2 plano e ciclo errados: a tela diz o motivo',
                  pg_temp.ret('v_plano')->>'motivo' = 'plano' AND pg_temp.ret('v_ciclo')->>'motivo' = 'ciclo',
                  pg_temp.ret('v_plano')::text || ' ' || pg_temp.ret('v_ciclo')::text);
SELECT pg_temp.ok('V3 plano certo: a tela aceita e não gasta uso',
                  (pg_temp.ret('v_ok')->>'ok')::boolean AND pg_temp.usos('PLANOA32') = 0,
                  pg_temp.ret('v_ok')::text);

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
