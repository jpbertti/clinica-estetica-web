-- ============================================================================
-- Auditoria de dezembro, P-19 e P-24: último e próximo atendimento, e os
-- primeiros passos do painel
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/painel_e_clientes.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END;
$$;

DO $$
DECLARE
    c1 UUID; nova UUID := '00000000-0000-4000-a000-000000002401'; prof UUID; serv UUID;
    com UUID := '00000000-0000-4000-a000-0000000024c1'; sem UUID := '00000000-0000-4000-a000-0000000024c2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    IF c1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica).'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', com, 'authenticated', 'authenticated',
            'com.visita.p24@painel.test', '', now(), now(), now(), '{}', '{"full_name":"Com Visita"}'),
           ('00000000-0000-0000-0000-000000000000', sem, 'authenticated', 'authenticated',
            'sem.visita.p24@painel.test', '', now(), now(), now(), '{}', '{"full_name":"Sem Visita"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (com, 'Com Visita', 'com.visita.p24@painel.test', '11955550241', 'cliente'),
           (sem, 'Sem Visita', 'sem.visita.p24@painel.test', '11955550242', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, com, 'cadastro_clinica'), (c1, sem, 'cadastro_clinica') ON CONFLICT DO NOTHING;
    SELECT profissional_id INTO prof FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'profissional' AND ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO serv FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1;
    -- Datas fora da agenda do seed; as travas de horário não são o assunto deste teste.
    ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
    ALTER TABLE public.clinicas DISABLE TRIGGER USER;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status, criado_em) VALUES
        (c1, com, prof, serv, '2020-03-01 09:00-03', 100, 'concluido', '2020-01-01'),
        (c1, com, prof, serv, '2020-04-01 09:00-03', 100, 'concluido', '2020-01-01'),
        (c1, com, prof, serv, '2020-05-01 09:00-03', 100, 'cancelado', '2020-01-01'),
        (c1, com, prof, serv, '2020-06-01 09:00-03', 100, 'pendente', '2020-01-01'),
        (c1, com, prof, serv, '2033-05-01 09:00-03', 100, 'cancelado', '2020-01-01'),
        (c1, com, prof, serv, '2033-06-01 09:00-03', 100, 'confirmado', '2020-01-01'),
        (c1, com, prof, serv, '2033-07-01 09:00-03', 100, 'pendente', '2020-01-01');
    INSERT INTO public.clinicas (id, nome_comercial, slug) VALUES (nova, 'Clínica Nova P19', 'nova-p19');
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo) VALUES
        ((SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1), nova, 'admin', true);
    SET CONSTRAINTS ALL IMMEDIATE;
    ALTER TABLE public.agendamentos ENABLE TRIGGER USER;
    ALTER TABLE public.clinicas ENABLE TRIGGER USER;
    INSERT INTO _ctx VALUES ('c1', c1), ('nova', nova), ('com', com), ('sem', sem),
        ('adm', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1)),
        ('sup', (SELECT id FROM public.perfis WHERE tipo = 'super_admin' LIMIT 1));
END $$;

-- P-24: último concluído e próximo marcado ------------------------------------
SELECT pg_temp.como('adm');
SELECT pg_temp.ok('A1 último é o último concluído, sem futuro nem cancelado',
    (SELECT ultimo_agendamento = '2020-04-01 09:00-03' FROM public.listar_clientes_clinica(pg_temp.id('c1')) WHERE id = pg_temp.id('com')));
SELECT pg_temp.ok('A2 próximo é o primeiro marcado daqui para a frente, sem cancelado',
    (SELECT proximo_agendamento = '2033-06-01 09:00-03' FROM public.listar_clientes_clinica(pg_temp.id('c1')) WHERE id = pg_temp.id('com')));
SELECT pg_temp.ok('A3 quem nunca veio aparece na lista, sem datas',
    (SELECT ultimo_agendamento IS NULL AND proximo_agendamento IS NULL AND NOT tem_concluido
       FROM public.listar_clientes_clinica(pg_temp.id('c1')) WHERE id = pg_temp.id('sem')));
SELECT pg_temp.ok('A4 admin de clínica não abre a lista geral',
    pg_temp.erro('SELECT public.super_admin_clientes(NULL)') = '42501');

-- P-19: primeiros passos --------------------------------------------------------
SELECT pg_temp.ok('B1 clínica em uso: serviço e profissional prontos',
    (SELECT (r->>'servico')::boolean AND (r->>'profissional')::boolean FROM public.clinica_primeiros_passos(pg_temp.id('c1')) r));
SELECT pg_temp.ok('B2 clínica nova: nada pronto (o admin não conta como profissional)',
    public.clinica_primeiros_passos(pg_temp.id('nova'))
      @> '{"servico":false,"profissional":false,"horario":false,"pagamento":false,"identidade":false,"ligado":false,"pronta":false,"sem_profissional":0,"ligar_a":null}'::jsonb,
    public.clinica_primeiros_passos(pg_temp.id('nova'))::text);

SELECT pg_temp.como('com');
SELECT pg_temp.ok('A5 cliente não lista os clientes da clínica',
    pg_temp.erro(format('SELECT * FROM public.listar_clientes_clinica(%L)', pg_temp.id('c1'))) = '42501');

SELECT pg_temp.como('sup');
SELECT pg_temp.ok('A6 super admin vê o último concluído',
    (SELECT (c->>'ultimo_agendamento')::timestamptz = '2020-04-01 09:00-03'
       FROM jsonb_array_elements(public.super_admin_clientes('com.visita.p24')) c));

RESET ROLE;
SELECT pg_temp.ok('C1 visitante sem login não chama as funções',
    NOT has_function_privilege('anon', 'public.listar_clientes_clinica(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.clinica_primeiros_passos(uuid)', 'EXECUTE'));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
