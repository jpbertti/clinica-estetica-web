-- ============================================================================
-- Fase 2, item 2.14 (Avaliação geral, H12): cartão pela página do Asaas
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/pagamento_cartao_pagina.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Roda como postgres: é o mesmo caminho do service_role na Edge Function
-- process-payment, a única que grava transações.
--
-- Pré-requisito: seed demo (clínica bella-estetica com serviço e profissional).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Executa e devolve o código do erro (NULL quando passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;
-- Cria uma transação de teste e devolve o código do erro (NULL quando passou).
CREATE FUNCTION pg_temp.tx(p_ag UUID, p_metodo TEXT, p_status TEXT DEFAULT 'pendente', p_chave TEXT DEFAULT NULL,
                           p_link TEXT DEFAULT 'https://sandbox.asaas.com/i/teste')
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v_id UUID;
BEGIN
    INSERT INTO public.pagamentos_transacoes
        (clinica_id, agendamento_id, cliente_id, metodo, tipo, valor, status, gateway_payment_id, pix_payload,
         link_pagamento)
    SELECT a.clinica_id, a.id, a.cliente_id, p_metodo, 'total', 10, p_status,
           'pay_teste_' || gen_random_uuid(), CASE WHEN p_metodo = 'pix' THEN 'payload' END,
           CASE WHEN p_metodo = 'cartao_credito' THEN p_link END
      FROM public.agendamentos a WHERE a.id = p_ag
    RETURNING id INTO STRICT v_id;
    IF p_chave IS NOT NULL THEN INSERT INTO _ctx VALUES (p_chave, v_id); END IF;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
END;
$$;

DO $$
DECLARE
    c1 UUID; s1 UUID; p1 UUID; ag1 UUID; ag2 UUID;
    u1 UUID := '00000000-0000-4000-a000-0000000000c2';
    dia TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' + interval '70 days');
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR s1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (clínica bella-estetica incompleta).';
    END IF;

    -- Cliente de teste com dois agendamentos futuros.
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'teste.cartao@fase2.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Cartao"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Cliente Cartao', 'teste.cartao@fase2.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '10 hours', 10, 'confirmado') RETURNING id INTO ag1;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, u1, p1, s1, dia + interval '1 day 10 hours', 10, 'pendente') RETURNING id INTO ag2;

    INSERT INTO _ctx VALUES ('c1', c1), ('ag1', ag1), ('ag2', ag2);
END $$;

-- ---------------------------------------------------------------------------
-- A. Link da página de pagamento
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('A1 a transação guarda o link da página do Asaas',
                  EXISTS (SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'public' AND table_name = 'pagamentos_transacoes'
                             AND column_name = 'link_pagamento'));
SELECT pg_temp.ok('A2 cartão pendente com link é gravado',
                  pg_temp.tx(pg_temp.id('ag1'), 'cartao_credito', 'pendente', 'cc1') IS NULL);
SELECT pg_temp.ok('A3 link gigante é recusado (23514)',
                  pg_temp.tx(pg_temp.id('ag2'), 'cartao_credito', 'pendente', NULL, 'https://x/' || repeat('a', 2100)) = '23514');

-- ---------------------------------------------------------------------------
-- B. Um cartão pendente por agendamento (clique duplo, duas abas)
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('B1 o segundo cartão pendente do mesmo agendamento é recusado (violação de único)',
                  pg_temp.tx(pg_temp.id('ag1'), 'cartao_credito') = '23505');
SELECT pg_temp.ok('B2 Pix pendente no mesmo agendamento continua permitido',
                  pg_temp.tx(pg_temp.id('ag1'), 'pix') IS NULL);
SELECT pg_temp.ok('B3 outro agendamento tem o próprio cartão pendente',
                  pg_temp.tx(pg_temp.id('ag2'), 'cartao_credito') IS NULL);
SELECT pg_temp.ok('B4 cartão já confirmado não conta como pendente',
                  pg_temp.tx(pg_temp.id('ag1'), 'cartao_credito', 'confirmado') IS NULL);
UPDATE public.pagamentos_transacoes SET status = 'falhou' WHERE id = pg_temp.id('cc1');
SELECT pg_temp.ok('B5 depois de marcar o antigo como falhou, um cartão novo passa',
                  pg_temp.tx(pg_temp.id('ag1'), 'cartao_credito') IS NULL);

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
