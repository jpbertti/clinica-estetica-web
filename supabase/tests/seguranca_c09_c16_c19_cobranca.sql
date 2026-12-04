-- ============================================================================
-- Segurança C09, C16, C18 e C19: cobrança da plataforma (mensalidade)
-- ----------------------------------------------------------------------------
-- C09: o cadastro anônimo escolhia o tamanho do teste grátis (36500 dias ou
--      NULL) e o cron nunca vencia um teste com trial_ate NULL.
-- C16: assinatura 'ativa' nunca vencia (cartão parcelado não tem recorrência)
--      e o estorno do pagamento não cortava o acesso.
-- C18: o cupom era procurado com ILIKE no código digitado, então 'P%' achava
--      um cupom que a pessoa não conhecia.
-- C19: o limite de usos era lido e regravado depois das chamadas ao Asaas
--      (dois resgates ao mesmo tempo passavam) e a mesma clínica resgatava
--      o mesmo cupom de novo a cada nova assinatura.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c09_c16_c19_cobranca.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, service_role, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, service_role, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, service_role, anon;

-- Guarda o retorno das RPCs entre os passos.
CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, v JSONB);
GRANT ALL ON _ret TO authenticated, service_role, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.como_anon() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
-- Como as Edge Functions (service role, sem usuário).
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
-- Roda um comando e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
-- Resgata um cupom como a Edge Function e guarda o retorno em _ret[k]
-- (ou {"erro": ...} se a chamada falhou).
CREATE FUNCTION pg_temp.resgatar(p_k TEXT, p_clinica UUID, p_codigo TEXT, p_plano UUID, p_ciclo TEXT)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE r JSONB;
BEGIN
    BEGIN
        EXECUTE 'SELECT public.fn_cupom_plataforma_resgatar($1, $2, $3, $4)'
           INTO r USING p_clinica, p_codigo, p_plano, p_ciclo;
    EXCEPTION WHEN OTHERS THEN
        r := jsonb_build_object('ok', false, 'erro', SQLERRM);
    END;
    INSERT INTO _ret (k, v) VALUES (p_k, r) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
    RETURN r;
END;
$$;
CREATE FUNCTION pg_temp.ret(p_k TEXT) RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT v FROM _ret WHERE k = p_k;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; plano UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT id INTO plano FROM public.planos_assinatura WHERE ativo ORDER BY ordem LIMIT 1;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('plano', plano);

    -- Assinatura das duas clínicas sempre existe (o seed cria; aqui garante).
    INSERT INTO public.assinaturas_clinicas (clinica_id, plano_id, status, data_inicio)
    SELECT x, plano, 'ativa', now() FROM unnest(ARRAY[c1, c2]) AS x
     WHERE NOT EXISTS (SELECT 1 FROM public.assinaturas_clinicas a WHERE a.clinica_id = x);

    -- Cupons: um "secreto" de parceiro, um comum e um com 1 uso só.
    INSERT INTO public.cupons (codigo, tipo, valor, ativo, max_usos, usos, duracao_cobrancas) VALUES
        ('PARCEIROC19', 'percentual', 100, true, NULL, 0, 1),
        ('BEMVINDOC19', 'percentual', 10, true, NULL, 0, 1),
        ('UNICOC19',    'reais',      5,  true, 1,    0, 1);
END $$;

-- ===========================================================================
-- C09: teste grátis decidido no servidor
-- ===========================================================================
-- Desde 04/12 (fase 1, item 1.2) só o servidor cadastra clínica, pela Edge
-- Function cadastrar-clinica. O teste chama como o servidor.
RESET ROLE;
DO $$
DECLARE r1 JSONB; r2 JSONB; e1 TEXT; e2 TEXT;
BEGIN
    BEGIN
        r1 := public.register_clinic_owner('c09.longo@seguranca.test', 'SenhaTesteC09', 'C09 Longo', NULL,
              'C09 Longo', 'c09-longo', NULL, NULL, NULL, pg_temp.id('plano'), 36500);
    EXCEPTION WHEN OTHERS THEN e1 := SQLERRM;
    END;
    BEGIN
        r2 := public.register_clinic_owner('c09.nulo@seguranca.test', 'SenhaTesteC09', 'C09 Nulo', NULL,
              'C09 Nulo', 'c09-nulo', NULL, NULL, NULL, pg_temp.id('plano'), NULL);
    EXCEPTION WHEN OTHERS THEN e2 := SQLERRM;
    END;
    PERFORM pg_temp.ok('T1 cadastro com 36500 dias fica com no máximo 30 dias de teste',
        e1 IS NULL AND (r1->>'trial_ate')::timestamptz <= now() + interval '30 days 1 minute',
        COALESCE(e1, r1->>'trial_ate'));
    PERFORM pg_temp.ok('T2 cadastro com dias NULL fica com 30 dias de teste',
        e2 IS NULL AND (r2->>'trial_ate') IS NOT NULL
        AND (r2->>'trial_ate')::timestamptz <= now() + interval '30 days 1 minute',
        COALESCE(e2, COALESCE(r2->>'trial_ate', 'NULL')));
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- Teste já gravado sem data (dado antigo): o cron precisa vencer.
UPDATE public.assinaturas_clinicas SET status = 'trial', trial_ate = NULL, proximo_vencimento = NULL
 WHERE clinica_id = pg_temp.id('c2');
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('c2');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('T3 teste sem data (trial_ate NULL) vence e corta o acesso',
    a.status = 'expirada' AND NOT c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c2');

-- ===========================================================================
-- C16: assinatura 'ativa' vence; estorno corta o acesso
-- ===========================================================================
-- Ativa com vencimento há 30 dias e nenhum pagamento novo (parcelado acabou).
UPDATE public.assinaturas_clinicas
   SET status = 'ativa', ciclo = 'semestral', proximo_vencimento = now() - interval '30 days', bloqueio_em = NULL
 WHERE clinica_id = pg_temp.id('c1');
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('c1');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('V1 ativa vencida há 30 dias deixa de valer e corta o acesso',
    a.status = 'inadimplente' AND NOT c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Vencida há 3 dias: ainda dentro da carência de 7 dias.
UPDATE public.assinaturas_clinicas
   SET status = 'ativa', proximo_vencimento = now() - interval '3 days', bloqueio_em = NULL
 WHERE clinica_id = pg_temp.id('c1');
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('c1');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('V2 ativa vencida há 3 dias segue com acesso (carência)',
    a.status = 'ativa' AND c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Em dia (vence no mês que vem).
UPDATE public.assinaturas_clinicas
   SET status = 'ativa', proximo_vencimento = now() + interval '20 days', bloqueio_em = NULL
 WHERE clinica_id = pg_temp.id('c1');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('V3 ativa em dia segue com acesso',
    a.status = 'ativa' AND c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Só o servidor roda o vencimento.
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V4 admin de clínica não roda fn_processar_assinaturas_vencidas',
    pg_temp.chamar('SELECT public.fn_processar_assinaturas_vencidas()') ILIKE '%permission%',
    pg_temp.chamar('SELECT public.fn_processar_assinaturas_vencidas()'));
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- Estorno do pagamento que liberou o período atual.
INSERT INTO public.assinaturas_faturas (clinica_id, gateway_payment_id, valor, status, vencimento, pago_em) VALUES
    (pg_temp.id('c1'), 'pay_c16_antigo', 100, 'pago', current_date - 40, now() - interval '40 days'),
    (pg_temp.id('c1'), 'pay_c16_atual',  100, 'pago', current_date - 10, now() - interval '10 days');

-- Estorno de uma fatura antiga (já existe pagamento mais novo): nada muda.
SELECT pg_temp.como_servico();
UPDATE public.assinaturas_faturas SET status = 'estornado', pago_em = NULL WHERE gateway_payment_id = 'pay_c16_antigo';
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('E1 estorno de fatura antiga mantém a assinatura ativa',
    a.status = 'ativa' AND c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Estorno do pagamento mais recente (como o webhook grava): corta o acesso.
SELECT pg_temp.como_servico();
UPDATE public.assinaturas_faturas SET status = 'estornado', pago_em = NULL WHERE gateway_payment_id = 'pay_c16_atual';
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('E2 estorno do último pagamento deixa inadimplente e corta o acesso',
    a.status = 'inadimplente' AND NOT c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Mesmo depois do cron (bloqueio_em já passou).
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('E3 depois do estorno o cron não devolve o acesso',
    NOT c.ativo, format('status=%s ativo=%s', a.status, c.ativo))
  FROM public.assinaturas_clinicas a JOIN public.clinicas c ON c.id = a.clinica_id
 WHERE a.clinica_id = pg_temp.id('c1');

-- Volta ao normal para os testes de cupom.
UPDATE public.assinaturas_clinicas SET status = 'ativa', proximo_vencimento = now() + interval '20 days', bloqueio_em = NULL
 WHERE clinica_id IN (pg_temp.id('c1'), pg_temp.id('c2'));
UPDATE public.clinicas SET ativo = true WHERE id IN (pg_temp.id('c1'), pg_temp.id('c2'));

-- ===========================================================================
-- C18: código exato (sem curinga)
-- ===========================================================================
SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('curinga1', pg_temp.id('c1'), 'P%', pg_temp.id('plano'), 'mensal');
SELECT pg_temp.resgatar('curinga2', pg_temp.id('c1'), 'PARCEIRO___', pg_temp.id('plano'), 'mensal');
SELECT pg_temp.resgatar('curinga3', pg_temp.id('c1'), 'P*', pg_temp.id('plano'), 'mensal');
SELECT pg_temp.resgatar('exato', pg_temp.id('c1'), '  bemvindoc19 ', pg_temp.id('plano'), 'mensal');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('K1 código "P%" não acha o cupom do parceiro',
    pg_temp.ret('curinga1')->>'motivo' = 'nao_encontrado', pg_temp.ret('curinga1')::text);
SELECT pg_temp.ok('K2 código "PARCEIRO___" não acha o cupom do parceiro',
    pg_temp.ret('curinga2')->>'motivo' = 'nao_encontrado', pg_temp.ret('curinga2')::text);
SELECT pg_temp.ok('K3 código "P*" não acha o cupom do parceiro',
    pg_temp.ret('curinga3')->>'motivo' = 'nao_encontrado', pg_temp.ret('curinga3')::text);
SELECT pg_temp.ok('K4 código exato (sem diferença de maiúsculas e espaços) resgata',
    (pg_temp.ret('exato')->>'ok')::boolean AND pg_temp.ret('exato')->>'codigo' = 'BEMVINDOC19',
    pg_temp.ret('exato')::text);
SELECT pg_temp.ok('K5 cupom do parceiro não foi usado',
    usos = 0, 'usos=' || usos) FROM public.cupons WHERE codigo = 'PARCEIROC19';

-- ===========================================================================
-- C19: um resgate por clínica e limite de usos atômico
-- ===========================================================================
SELECT pg_temp.ok('R1 resgate conta um uso na hora',
    usos = 1, 'usos=' || usos) FROM public.cupons WHERE codigo = 'BEMVINDOC19';

SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('repetido', pg_temp.id('c1'), 'BEMVINDOC19', pg_temp.id('plano'), 'anual');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('R2 a mesma clínica não resgata o mesmo cupom de novo',
    pg_temp.ret('repetido')->>'motivo' = 'ja_usado', pg_temp.ret('repetido')::text);
SELECT pg_temp.ok('R3 a tentativa repetida não conta uso',
    usos = 1, 'usos=' || usos) FROM public.cupons WHERE codigo = 'BEMVINDOC19';

-- Limite de 1 uso: a primeira clínica leva, a segunda não.
SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('unico1', pg_temp.id('c1'), 'UNICOC19', pg_temp.id('plano'), 'mensal');
SELECT pg_temp.resgatar('unico2', pg_temp.id('c2'), 'UNICOC19', pg_temp.id('plano'), 'mensal');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('R4 primeira clínica resgata o cupom de 1 uso',
    (pg_temp.ret('unico1')->>'ok')::boolean, pg_temp.ret('unico1')::text);
SELECT pg_temp.ok('R5 segunda clínica recebe "esgotado"',
    pg_temp.ret('unico2')->>'motivo' = 'esgotado', pg_temp.ret('unico2')::text);
SELECT pg_temp.ok('R6 usos não passa do limite',
    usos = 1, 'usos=' || usos) FROM public.cupons WHERE codigo = 'UNICOC19';

-- Falhou no Asaas: a Edge Function devolve o resgate.
SELECT pg_temp.como_servico();
SELECT pg_temp.ok('R7 devolver o resgate funciona para o servidor',
    pg_temp.chamar(format('SELECT public.fn_cupom_plataforma_devolver(%L, %L)',
        pg_temp.id('c1'), (SELECT id FROM public.cupons WHERE codigo = 'UNICOC19'))) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('R8 depois de devolver, o uso volta',
    usos = 0, 'usos=' || usos) FROM public.cupons WHERE codigo = 'UNICOC19';
SELECT pg_temp.como_servico();
SELECT pg_temp.resgatar('unico3', pg_temp.id('c2'), 'UNICOC19', pg_temp.id('plano'), 'mensal');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('R9 com o uso devolvido, outra clínica consegue resgatar',
    (pg_temp.ret('unico3')->>'ok')::boolean, pg_temp.ret('unico3')::text);

-- Só o servidor resgata (o admin não chama direto).
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('R10 admin de clínica não chama o resgate direto',
    COALESCE(pg_temp.chamar(format('SELECT public.fn_cupom_plataforma_resgatar(%L, %L, %L, %L)',
        pg_temp.id('c1'), 'PARCEIROC19', pg_temp.id('plano'), 'mensal')), '') ILIKE '%permission%');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('R11 cupom do parceiro segue sem uso',
    usos = 0, 'usos=' || usos) FROM public.cupons WHERE codigo = 'PARCEIROC19';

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
