-- ============================================================================
-- Fase 3, item 3.2: comissão do atendimento avulso (fora de pacote)
-- ----------------------------------------------------------------------------
-- fn_recalcular_comissao_agendamento (trigger) grava valor_comissao =
-- valor_total x % de comissão do profissional, arredondado em centavos:
--   - ao criar, ao mudar o valor, ao pagar e ao concluir;
--   - não mexe no atendimento cancelado nem no já fechado (o % novo não volta);
--   - quem não tem caixa não escolhe valor nem comissão (fn_guard_agendamento).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/comissao_avulso.sql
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
-- Comissão gravada no atendimento.
CREATE FUNCTION pg_temp.com(p_ag TEXT) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT valor_comissao FROM public.agendamentos WHERE id = pg_temp.id(p_ag);
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; p2 UUID; s1 UUID; ag UUID;
    cli UUID := '00000000-0000-4000-a000-0000000032c1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.ativo AND pc.profissional_id <> p1 ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR p2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    -- p1: 10% e sem caixa. p2: sem % definido.
    -- A comissão é do vínculo com a clínica (auditoria 12/12, V1).
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 10 WHERE profissional_id = p1 AND clinica_id = c1;
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 0 WHERE profissional_id = p2 AND clinica_id = c1;
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE profissional_id = p1 AND clinica_id = c1;
    UPDATE public.servicos SET preco = 200, preco_promocional = NULL WHERE id = s1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.avulso@fase3.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Avulso"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Avulso', 'cliente.avulso@fase3.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('p2', p2), ('s1', s1), ('cli', cli);

    -- Atendimento avulso de R$ 200 com p1, marcado e não pago.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2036-04-01 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('ag', ag);

    -- Com p2 (sem %).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status)
    VALUES (c1, cli, p2, s1, timestamptz '2036-04-01 09:00:00-03', 200, 'confirmado') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('ag_sem_pct', ag);

    -- R$ 99,99 a 12,5% = 12,49875: arredonda para 12,50.
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 12.5 WHERE profissional_id = p1 AND clinica_id = c1;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2036-04-02 09:00:00-03', 99.99, 'confirmado') RETURNING id INTO ag;
    INSERT INTO _ctx VALUES ('ag_centavos', ag);
    UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 10 WHERE profissional_id = p1 AND clinica_id = c1;
END $$;

-- ---------------------------------------------------------------------------
-- K. Conta da comissão
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('K1 ao criar: R$ 200 a 10% = R$ 20', pg_temp.com('ag') = 20, pg_temp.com('ag')::text);
SELECT pg_temp.ok('K2 profissional sem % definido: comissão 0',
                  pg_temp.com('ag_sem_pct') = 0, pg_temp.com('ag_sem_pct')::text);
SELECT pg_temp.ok('K3 arredonda em centavos (99,99 a 12,5% = 12,50)',
                  pg_temp.com('ag_centavos') = 12.50, pg_temp.com('ag_centavos')::text);

UPDATE public.agendamentos SET valor_total = 300 WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('K4 o valor muda (desconto, troca de serviço): a comissão acompanha',
                  pg_temp.com('ag') = 30, pg_temp.com('ag')::text);

-- O % muda antes do pagamento: vale o % do dia em que foi pago.
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 20 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
UPDATE public.agendamentos SET observacoes = 'só uma nota' WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('K5 editar outro campo não refaz a conta com o % novo',
                  pg_temp.com('ag') = 30, pg_temp.com('ag')::text);
UPDATE public.agendamentos SET pago = true, valor_pago = 300, data_pagamento = now() WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('K6 ao pagar, refaz com o % vigente (300 a 20% = 60)',
                  pg_temp.com('ag') = 60, pg_temp.com('ag')::text);

UPDATE public.agendamentos SET status = 'concluido' WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('K7 concluir o atendimento pago mantém a comissão (60)',
                  pg_temp.com('ag') = 60, pg_temp.com('ag')::text);

-- Atendimento fechado: o % novo não volta para trás.
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 50 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
UPDATE public.agendamentos SET observacoes = 'outra nota' WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('K8 atendimento fechado: mudar o % depois não altera a comissão',
                  pg_temp.com('ag') = 60, pg_temp.com('ag')::text);
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 10 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');

-- Cancelado: a comissão fica como estava.
UPDATE public.agendamentos SET status = 'cancelado', valor_total = 1000 WHERE id = pg_temp.id('ag_centavos');
SELECT pg_temp.ok('K9 cancelado não refaz a conta',
                  pg_temp.com('ag_centavos') = 12.50, pg_temp.com('ag_centavos')::text);

-- ---------------------------------------------------------------------------
-- E. Quem não tem caixa (pelo app)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                 valor_total, status, valor_comissao)
VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id('s1'),
        timestamptz '2036-04-03 09:00:00-03', 50000, 'confirmado', 9999);
UPDATE public.agendamentos SET valor_comissao = 9999, valor_total = 50000
 WHERE profissional_id = pg_temp.id('p1') AND data_hora = timestamptz '2036-04-03 09:00:00-03';
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('E1 sem caixa: valor é o do serviço e a comissão sai dele (200 a 10% = 20)',
                  valor_total = 200 AND valor_comissao = 20,
                  format('valor=%s comissao=%s', valor_total, valor_comissao))
  FROM public.agendamentos
 WHERE profissional_id = pg_temp.id('p1') AND data_hora = timestamptz '2036-04-03 09:00:00-03';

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
