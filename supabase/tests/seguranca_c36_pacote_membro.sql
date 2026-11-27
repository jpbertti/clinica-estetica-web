-- ============================================================================
-- Segurança C36: membro sem caixa não cria contrato de pacote pago
-- ----------------------------------------------------------------------------
-- O ataque: um profissional sem permissão de caixa grava para si mesmo um
-- contrato em pacotes_contratados já pago, com valor e sessões à vontade.
-- A guarda deixava qualquer membro passar direto, e a fidelidade dava pontos
-- pelo valor (resgatáveis em recompensas da clínica), sem lançamento no caixa.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c36_pacote_membro.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;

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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; t1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000036a1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;
    INSERT INTO public.fidelidade_config (clinica_id, ativo, pontos_por_real, inclui_pacotes)
    VALUES (c1, true, 1, true)
    ON CONFLICT (clinica_id) DO UPDATE SET ativo = true, pontos_por_real = 1, inclui_pacotes = true;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote C36', 500, 5, true) RETURNING id INTO t1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c36@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C36"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente C36', 'cliente.c36@seguranca.test', '11955550361', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('t1', t1), ('cli', cli);
END $$;

-- ---------------------------------------------------------------------------
-- K. Profissional sem caixa contratando para si
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, pago, pago_em)
        VALUES (pg_temp.id('c1'), pg_temp.id('p1'), 100000, 99, true, now());
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('K1 sem modelo de pacote o contrato é recusado', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago,
                                                sessoes_totais, pago, pago_em)
        VALUES (pg_temp.id('c1'), pg_temp.id('p1'), pg_temp.id('t1'), 100000, 99, true, now())
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('k_prof', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('K2 com modelo, o contrato é gravado', v_err IS NULL, v_err);
END $$;
RESET ROLE;
SELECT pg_temp.ok('K3 valor e sessões vêm do modelo e o contrato nasce não pago',
                  valor_pago = 500 AND sessoes_totais = 5 AND NOT pago AND caixa_id IS NULL,
                  format('valor=%s sessoes=%s pago=%s', valor_pago, sessoes_totais, pago))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_prof');
SELECT pg_temp.ok('K4 nenhum ponto de fidelidade por contrato do próprio profissional',
                  COALESCE(sum(t.pontos), 0) = 0, format('pontos=%s', COALESCE(sum(t.pontos), 0)))
  FROM public.fidelidade_transacoes t
  JOIN public.pacotes_contratados k ON k.id = t.ref_id AND t.origem = 'pacote'
 WHERE k.cliente_id = pg_temp.id('p1');

-- ---------------------------------------------------------------------------
-- L. Admin: nem ele cria contrato já pago (pagamento é pelo caixa)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago,
                                                sessoes_totais, pago, pago_em)
        VALUES (pg_temp.id('c1'), pg_temp.id('a1'), pg_temp.id('t1'), 500, 5, true, now())
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('k_admin', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('L1 admin grava contrato', v_err IS NULL, v_err);
END $$;
RESET ROLE;
SELECT pg_temp.ok('L2 contrato nasce não pago mesmo pelo admin', NOT pago, format('pago=%s', pago))
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_admin');

-- ---------------------------------------------------------------------------
-- R. Regressões: cliente contrata e admin registra o pagamento
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago, sessoes_totais)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('t1'), 1, 1)
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('k_cli', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('R1 cliente contrata pelo modelo', v_err IS NULL, v_err);
END $$;
RESET ROLE;
SELECT pg_temp.ok('R2 contrato do cliente com valores do modelo',
                  valor_pago = 500 AND sessoes_totais = 5 AND NOT pago)
  FROM public.pacotes_contratados WHERE id = pg_temp.id('k_cli');

SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.pacotes_contratados SET pago = true, pago_em = now(), forma_pagamento = 'pix'
 WHERE id = pg_temp.id('k_cli');
RESET ROLE;
SELECT pg_temp.ok('R3 admin registra o pagamento e entra no caixa',
                  k.pago AND EXISTS (SELECT 1 FROM public.contas c
                                      WHERE c.metadata ->> 'pacote_contratado_id' = k.id::text),
                  format('pago=%s', k.pago))
  FROM public.pacotes_contratados k WHERE k.id = pg_temp.id('k_cli');
SELECT pg_temp.ok('R4 pontos do pacote pago vão para o cliente',
                  COALESCE(sum(pontos), 0) = 500, format('pontos=%s', COALESCE(sum(pontos), 0)))
  FROM public.fidelidade_transacoes WHERE origem = 'pacote' AND ref_id = pg_temp.id('k_cli');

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
