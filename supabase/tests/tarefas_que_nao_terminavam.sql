-- ============================================================================
-- T-02 (a equipe contrata pacote pela cliente) e T-06 (plano visível à equipe)
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/tarefas_que_nao_terminavam.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Tenta contratar com valores adulterados; devolve a mensagem do erro ou null.
CREATE FUNCTION pg_temp.contratar(p_chave TEXT, p_clinica TEXT, p_cliente TEXT, p_tpl TEXT, p_prof TEXT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, profissional_id, valor_pago,
                                            sessoes_totais, sessoes_realizadas, status, pago, pago_em, pagamento_escolha)
    VALUES (pg_temp.id(p_clinica), pg_temp.id(p_cliente), pg_temp.id(p_tpl), pg_temp.id(p_prof), 1, 99, 0, 'ativo', true, now(), 'online')
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_chave, v);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END;
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; tp UUID;
    cli UUID := '00000000-0000-4000-a000-0000000002a1'; fora UUID := '00000000-0000-4000-a000-0000000002a2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    IF c1 IS NULL OR c2 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).'; END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('cli', cli), ('fora', fora),
        ('adm', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1)),
        ('prof', (SELECT x.profissional_id FROM public.profissional_clinicas x WHERE x.clinica_id = c1 AND x.papel = 'profissional' AND x.ativo
                     AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas y WHERE y.profissional_id = x.profissional_id AND y.clinica_id = c2)
                   ORDER BY 1 LIMIT 1)),
        ('prof2', (SELECT x.profissional_id FROM public.profissional_clinicas x WHERE x.clinica_id = c2 AND x.papel = 'profissional' AND x.ativo
                     AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas y WHERE y.profissional_id = x.profissional_id AND y.clinica_id = c1)
                   ORDER BY 1 LIMIT 1));
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE profissional_id = pg_temp.id('prof') AND clinica_id = c1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email, '', now(), now(), now(), '{}', '{}'
      FROM (VALUES (cli, 'cliente.t02@seguranca.test'), (fora, 'fora.t02@seguranca.test')) x (id, email);
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente T02', 'cliente.t02@seguranca.test', '11955550021', 'cliente'),
           (fora, 'Fora T02', 'fora.t02@seguranca.test', '11955550022', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, valor_promocional, quantidade_sessoes, comissao_percentual, ativo)
    VALUES (c1, 'Pacote T02', 500, 400, 5, 12, true) RETURNING id INTO tp;
    INSERT INTO _ctx VALUES ('t1', tp);
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c1, 'Pacote T02 inativo', 500, 5, false) RETURNING id INTO tp;
    INSERT INTO _ctx VALUES ('t_inativo', tp);
    INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo)
    VALUES (c2, 'Pacote T02 outra', 500, 5, true) RETURNING id INTO tp;
    INSERT INTO _ctx VALUES ('t2', tp);
END $$;

-- ---------- T-02 ----------
DO $$
DECLARE v TEXT;
BEGIN
    PERFORM pg_temp.como('adm');
    v := pg_temp.contratar('k_adm', 'c1', 'cli', 't1', 'prof');
    PERFORM pg_temp.ok('A1 admin contrata por uma cliente da clínica', v IS NULL, v);
    v := pg_temp.contratar('x1', 'c1', 'fora', 't1', 'prof');
    PERFORM pg_temp.ok('A2 pessoa sem vínculo é recusada', v LIKE '%ainda não é cliente%', v);
    v := pg_temp.contratar('x2', 'c1', 'cli', 't_inativo', 'prof');
    PERFORM pg_temp.ok('A3 pacote inativo é recusado', v = 'Pacote indisponível nesta clínica.', v);
    v := pg_temp.contratar('x3', 'c1', 'cli', 't2', 'prof');
    PERFORM pg_temp.ok('A4 pacote de outra clínica é recusado', v = 'Pacote indisponível nesta clínica.', v);
    v := pg_temp.contratar('x4', 'c1', 'cli', 't1', 'prof2');
    PERFORM pg_temp.ok('A5 profissional de outra clínica é recusado', v = 'Este profissional não atende nesta clínica.', v);
    v := pg_temp.contratar('x5', 'c2', 'cli', 't2', 'prof2');
    PERFORM pg_temp.ok('A6 admin não contrata em outra clínica', v IS NOT NULL, v);

    PERFORM pg_temp.como('prof');
    v := pg_temp.contratar('k_prof', 'c1', 'cli', 't1', 'prof');
    PERFORM pg_temp.ok('A7 profissional sem caixa também contrata', v IS NULL, v);

    PERFORM pg_temp.como('cli');
    v := pg_temp.contratar('x6', 'c1', 'fora', 't1', 'prof');
    PERFORM pg_temp.ok('A8 cliente não contrata por outra pessoa', v IS NOT NULL, v);
END $$;
RESET ROLE;
SELECT pg_temp.ok('A9 ' || c.k || ': valores do modelo e sem pagamento',
                  k.valor_pago = 400 AND k.sessoes_totais = 5 AND NOT k.pago AND k.pago_em IS NULL
                  AND k.comissao_percentual = 12 AND k.pagamento_escolha = 'clinica',
                  format('valor=%s sessoes=%s pago=%s escolha=%s', k.valor_pago, k.sessoes_totais, k.pago, k.pagamento_escolha))
  FROM _ctx c JOIN public.pacotes_contratados k ON k.id = c.v WHERE c.k IN ('k_adm', 'k_prof');
SELECT pg_temp.ok('A10 a pessoa sem vínculo continua sem vínculo',
                  NOT EXISTS (SELECT 1 FROM public.clinica_clientes WHERE cliente_id = pg_temp.id('fora')));

-- ---------- T-06 ----------
DO $$
DECLARE v TEXT[]; n INT;
BEGIN
    PERFORM pg_temp.como('prof');
    SELECT recursos_codigos INTO v FROM public.plano_da_clinica(pg_temp.id('c1'));
    SELECT count(*) INTO n FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('c1');
    PERFORM pg_temp.ok('B1 a profissional vê os recursos do plano', v IS NOT NULL, v::text);
    PERFORM pg_temp.ok('B2 e continua sem ler a assinatura', n = 0, n::text);
    SELECT count(*) INTO n FROM public.plano_da_clinica(pg_temp.id('c2'));
    PERFORM pg_temp.ok('B3 nada da clínica dos outros', n = 0, n::text);
    PERFORM pg_temp.como('cli');
    SELECT count(*) INTO n FROM public.plano_da_clinica(pg_temp.id('c1'));
    PERFORM pg_temp.ok('B4 a cliente não vê o plano', n = 0, n::text);
END $$;
RESET ROLE;
SELECT pg_temp.ok('B5 sem login não chama', NOT has_function_privilege('anon', 'public.plano_da_clinica(uuid)', 'EXECUTE'));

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
