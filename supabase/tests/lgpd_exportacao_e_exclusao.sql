-- ============================================================================
-- Auditoria de dezembro, P-10 e P-11: baixar e excluir meus dados
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/lgpd_exportacao_e_exclusao.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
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
    c1 UUID; adm UUID; s1 UUID; ag UUID; f1 UUID; f2 UUID;
    cli UUID := '00000000-0000-4000-a000-000000000ad1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT profissional_id INTO adm FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR adm IS NULL OR s1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
                            raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated', 'p10@seguranca.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo) VALUES (cli, 'Cliente P10', 'p10@seguranca.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli, adm, s1, timestamptz '2033-07-01 09:00-03', 100, 'confirmado') RETURNING id INTO ag;
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, agendamento_id, respostas_cliente)
    VALUES (c1, cli, 'facial', ag, '{"alergia": "nenhuma"}') RETURNING id INTO f1;
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, respostas_cliente)
    VALUES (c1, cli, 'facial', '{"alergia": "nenhuma"}') RETURNING id INTO f2;
    INSERT INTO _ctx VALUES ('adm', adm), ('cli', cli), ('ag', ag), ('f1', f1), ('f2', f2);
END $$;

-- Toda tabela com cliente_id tem que estar na lista, dentro ou fora de propósito.
INSERT INTO _res (teste, ok, detalhe)
SELECT 'A1 nenhuma tabela com dados de cliente ficou esquecida', count(*) = 0, string_agg(c.table_name, ', ')
  FROM information_schema.columns c
  JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
 WHERE c.table_schema = 'public' AND c.column_name = 'cliente_id'
   AND c.table_name NOT IN (SELECT tabela FROM public.fn_exportacao_tabelas());
INSERT INTO _res (teste, ok, detalhe)
SELECT 'A2 coluna com nome de segredo não sai no arquivo', count(*) = 0, string_agg(c.table_name || '.' || c.column_name, ', ')
  FROM information_schema.columns c JOIN public.fn_exportacao_tabelas() l ON l.tabela = c.table_name
 WHERE c.table_schema = 'public' AND l.fora IS NULL AND NOT c.column_name = ANY (l.ocultar)
   AND c.column_name ~ '(token|senha|secret|nota_interna|^auth$|p256dh)';
INSERT INTO _res (teste, ok, detalhe)
SELECT 'A3 as colunas ocultadas existem', count(*) = 0, string_agg(l.tabela || '.' || o, ', ')
  FROM public.fn_exportacao_tabelas() l CROSS JOIN unnest(l.ocultar) o
 WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
                    WHERE c.table_schema = 'public' AND c.table_name = l.tabela AND c.column_name = o);

INSERT INTO public.evolucoes (clinica_id, cliente_id, profissional_id, data_atendimento, fecha_em)
SELECT clinica_id, cliente_id, pg_temp.id('adm'), now(), now() FROM public.agendamentos WHERE id = pg_temp.id('ag');
UPDATE public.perfis SET data_nascimento = '1990-05-10' WHERE id = pg_temp.id('cli');
INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES (gen_random_uuid(), pg_temp.id('cli'), now(), now());

SELECT pg_temp.como('cli');
CREATE TEMP TABLE _exp AS SELECT public.exportar_meus_dados() AS d;
SELECT pg_temp.ok('B1 traz atendimentos, fichas e evoluções',
    jsonb_array_length(d->'agendamentos') = 1 AND jsonb_array_length(d->'fichas_anamnese') = 2 AND jsonb_array_length(d->'evolucoes') = 1) FROM _exp;
SELECT pg_temp.ok('B2 e as áreas que faltavam',
    d ?& ARRAY['orientacoes_enviadas', 'fidelidade_transacoes', 'vendas_produtos', 'lista_espera', 'orcamentos', 'orcamento_itens',
               'pagamentos_transacoes', 'nfse_notas', 'evolucao_produtos', 'fotos_arquivos']) FROM _exp;
SELECT pg_temp.ok('B3 sem o token do agendamento nem a comissão', NOT (d->'agendamentos'->0) ?| ARRAY['acao_token', 'valor_comissao']) FROM _exp;
SELECT public.excluir_meus_dados();
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('C1 a exclusão apaga a data de nascimento e as sessões',
    (SELECT data_nascimento IS NULL FROM public.perfis WHERE id = pg_temp.id('cli'))
    AND NOT EXISTS (SELECT 1 FROM auth.sessions WHERE user_id = pg_temp.id('cli')));
UPDATE public.fichas_anamnese SET respostas_cliente = '{"data_nascimento": "10/05/1990"}' WHERE id = pg_temp.id('f1');
SELECT pg_temp.ok('C2 mexer na ficha depois não devolve a data', (SELECT data_nascimento IS NULL FROM public.perfis WHERE id = pg_temp.id('cli')));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
