-- ============================================================================
-- Item 14.3, PR B: limite de tentativas da página pública de pagamento
-- ----------------------------------------------------------------------------
-- 15 por link e 20 por IP em 1 hora; só o service_role chama.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/link_pagamento_tentativas.sql
--
-- Termina com um erro proposital trazendo o resumo ("RESULTADO: ..."), o que
-- desfaz os dados de teste. Passou quando a mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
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
-- n tentativas seguidas; devolve quantas passaram.
CREATE FUNCTION pg_temp.tentar(p_ip TEXT, p_cob UUID, n INT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE passou INT := 0;
BEGIN
    FOR i IN 1..n LOOP
        IF public.cobranca_avulsa_tentativa(p_ip, p_cob) THEN passou := passou + 1; END IF;
    END LOOP;
    RETURN passou;
END;
$$;

DO $$
DECLARE c1 UUID; l1 UUID; l2 UUID; l3 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    INSERT INTO public.cobrancas_avulsas (clinica_id, nome, validade, total)
    VALUES (c1, 'Teste Um', current_date + 7, 10) RETURNING id INTO l1;
    INSERT INTO public.cobrancas_avulsas (clinica_id, nome, validade, total)
    VALUES (c1, 'Teste Dois', current_date + 7, 10) RETURNING id INTO l2;
    INSERT INTO public.cobrancas_avulsas (clinica_id, nome, validade, total)
    VALUES (c1, 'Teste Tres', current_date + 7, 10) RETURNING id INTO l3;
    INSERT INTO _ctx VALUES ('l1', l1), ('l2', l2), ('l3', l3);
END $$;

SELECT pg_temp.ok('T1 o mesmo link aceita 15 tentativas em 1 hora (de IPs diferentes)',
    (SELECT sum(pg_temp.tentar('ip-' || g, pg_temp.id('l1'), 1)) FROM generate_series(1, 16) g) = 15);
SELECT pg_temp.ok('T2 o mesmo IP aceita 20 tentativas em 1 hora (em links diferentes)',
    pg_temp.tentar('ip-x', pg_temp.id('l2'), 10) + pg_temp.tentar('ip-x', pg_temp.id('l3'), 11) = 20);
CREATE TEMP TABLE _t3 AS SELECT public.cobranca_avulsa_tentativa('', pg_temp.id('l3')) AS passou;
SELECT pg_temp.ok('T3 IP vazio conta como "sem-ip"',
    (SELECT passou FROM _t3)
    AND EXISTS (SELECT 1 FROM public.cobranca_avulsa_tentativas WHERE ip_hash = 'sem-ip'));
SELECT pg_temp.ok('T4 sem link, recusa',
    NOT public.cobranca_avulsa_tentativa('ip-y', NULL));
SELECT pg_temp.ok('T5 só o service_role chama',
    NOT has_function_privilege('anon', 'public.cobranca_avulsa_tentativa(text, uuid)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.cobranca_avulsa_tentativa(text, uuid)', 'EXECUTE')
    AND has_function_privilege('service_role', 'public.cobranca_avulsa_tentativa(text, uuid)', 'EXECUTE'));
WITH v AS (UPDATE public.cobranca_avulsa_tentativas SET criado_em = now() - interval '2 hours'
           WHERE cobranca_id = pg_temp.id('l1') RETURNING 1)
SELECT pg_temp.ok('T6 tentativa antiga (mais de 1 hora) não conta', (SELECT count(*) FROM v) = 15);
SELECT pg_temp.ok('T7 depois da janela, o link volta a aceitar',
    public.cobranca_avulsa_tentativa('ip-z', pg_temp.id('l1')));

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
