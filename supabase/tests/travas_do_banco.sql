-- ============================================================================
-- Auditoria de dezembro, P-15, P-20, P-27, P-28, P-29 e P-30: travas do banco,
-- leitura por lista de clínicas e recursos do plano por código
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/travas_do_banco.sql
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
CREATE FUNCTION pg_temp.jwt(p UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT pg_temp.jwt(pg_temp.id(p));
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
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; sem UUID := '00000000-0000-4000-a000-0000000015a1';
    cli UUID := '00000000-0000-4000-a000-0000000015c1'; c UUID; prof UUID; pk UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    IF c1 IS NULL OR c2 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).'; END IF;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', sem, 'authenticated', 'authenticated',
            'sem.permissao.p15@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Sem Permissao"}'),
           ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.p15@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente P15"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (sem, 'Sem Permissao', 'sem.permissao.p15@seguranca.test', '11955550151', 'profissional'),
           (cli, 'Cliente P15', 'cliente.p15@seguranca.test', '11955550152', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo;
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo, permissoes)
    VALUES (sem, c1, 'profissional', true, '{}');
    SELECT profissional_id INTO p1 FROM public.profissional_clinicas x WHERE clinica_id = c1 AND papel = 'profissional' AND ativo
       AND profissional_id <> sem AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas y WHERE y.profissional_id = x.profissional_id AND y.clinica_id = c2)
     ORDER BY 1 LIMIT 1;
    SELECT profissional_id INTO p2 FROM public.profissional_clinicas x WHERE clinica_id = c2 AND papel = 'profissional' AND ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas y WHERE y.profissional_id = x.profissional_id AND y.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('sem', sem),
        ('adm', (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1)),
        ('sup', (SELECT id FROM public.perfis WHERE tipo = 'super_admin' LIMIT 1)),
        ('cli', cli),
        ('s1', (SELECT id FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1));
    INSERT INTO public.termos_modelo (clinica_id, nome, conteudo, criado_por) VALUES (c1, 'Termo P27', 'x', p1);
    -- Movimento nas duas clínicas, para a comparação do P-20 ter o que comparar.
    FOREACH c IN ARRAY ARRAY[c1, c2] LOOP
        prof := CASE WHEN c = c1 THEN p1 ELSE p2 END;
        INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
        SELECT c, cli, prof, (SELECT id FROM public.servicos WHERE clinica_id = c LIMIT 1),
               timestamptz '2033-06-01 09:00:00-03' + make_interval(days => g), 100, 'pendente' FROM generate_series(1, 3) g;
        INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria, despesa, profissional_id, data_vencimento)
        VALUES (c, 'Entrada', 10, 'receber', 'pago', 'geral', false, NULL, current_date),
               (c, 'Entrada da profissional', 10, 'receber', 'pago', 'geral', false, prof, current_date),
               (c, 'Aluguel', 10, 'pagar', 'pendente', 'aluguel', true, NULL, current_date);
        INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes, ativo) VALUES (c, 'Pacote P20', 500, 5, true) RETURNING id INTO pk;
        INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, template_id, valor_pago, sessoes_totais, status) VALUES (c, cli, pk, 500, 5, 'ativo');
        INSERT INTO public.pagamentos_transacoes (clinica_id, cliente_id, gateway_payment_id, metodo, tipo, valor, status)
        VALUES (c, cli, 'pay_p20_' || c, 'pix', 'total', 100, 'pendente');
    END LOOP;
END $$;

-- ---------- P-15 ----------
SELECT pg_temp.ok('A1 nem o dono do banco apaga a clínica sem nomeá-la',
    pg_temp.erro(format('DELETE FROM public.clinicas WHERE id = %L', pg_temp.id('c1'))) = '23001');
SELECT pg_temp.como('sup');
SELECT pg_temp.ok('A2 o dono da plataforma também não',
    pg_temp.erro(format('DELETE FROM public.clinicas WHERE id = %L', pg_temp.id('c1'))) = '23001');
SELECT set_config('lembre.apagar_clinica', pg_temp.id('c1')::text, true);
SELECT pg_temp.ok('A3 nem nomeando a clínica pela API',
    pg_temp.erro(format('DELETE FROM public.clinicas WHERE id = %L', pg_temp.id('c1'))) = '23001');
SELECT set_config('lembre.apagar_clinica', '', true);
SELECT pg_temp.ok('A4 desativar continua funcionando',
    pg_temp.erro(format('UPDATE public.clinicas SET ativo = false WHERE id = %L', pg_temp.id('c2'))) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('A5 desativou', NOT (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('c2')));
UPDATE public.clinicas SET ativo = true, suspensa_manual = false WHERE id = pg_temp.id('c2'); -- T-18: a suspensão à mão só cai por escrito
WITH x AS (INSERT INTO public.clinicas (nome_comercial, slug) VALUES ('Clínica P15', 'clinica-p15-teste') RETURNING id)
INSERT INTO _ctx SELECT 'c9', id FROM x;
SELECT set_config('lembre.apagar_clinica', pg_temp.id('c9')::text, true);
SELECT pg_temp.ok('A6 pelo SQL Editor, nomeando a clínica, dá para apagar',
    pg_temp.erro(format('DELETE FROM public.clinicas WHERE id = %L', pg_temp.id('c9'))) IS NULL);

-- ---------- P-27 ----------
SELECT pg_temp.como('adm');
SELECT pg_temp.ok('B1 profissional de outra clínica não recebe serviço daqui', pg_temp.erro(format(
    'INSERT INTO public.profissional_servicos VALUES (%L, %L)', pg_temp.id('p2'), pg_temp.id('s1'))) = '23514');
SELECT pg_temp.ok('B2 a da casa recebe', pg_temp.erro(format(
    'INSERT INTO public.profissional_servicos VALUES (%L, %L) ON CONFLICT DO NOTHING', pg_temp.id('sem'), pg_temp.id('s1'))) IS NULL);
SELECT pg_temp.como('p1');
SELECT pg_temp.ok('B3 profissional não grava horário em clínica onde não trabalha', pg_temp.erro(format(
    'INSERT INTO public.horarios_trabalho_profissional (profissional_id, clinica_id, dia_semana) VALUES (%L, %L, 1)',
    pg_temp.id('p1'), pg_temp.id('c2'))) = '23514');
SELECT pg_temp.ok('B4 nem almoço', pg_temp.erro(format(
    'INSERT INTO public.horarios_almoco_profissional (profissional_id, clinica_id, dia_semana, hora_inicio, hora_fim) VALUES (%L, %L, 1, ''12:00'', ''13:00'')',
    pg_temp.id('p1'), pg_temp.id('c2'))) = '23514');
SELECT pg_temp.ok('B5 nem leva o próprio modelo de termo para lá', pg_temp.erro(format(
    'UPDATE public.termos_modelo SET clinica_id = %L WHERE nome = ''Termo P27''', pg_temp.id('c2'))) = '42501');
RESET ROLE;

-- ---------- P-28 ----------
SELECT pg_temp.ok('C1 visitante não tem direito de gravar em nenhuma tabela', NOT EXISTS (
    SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
       AND (has_any_column_privilege('anon', c.oid, 'INSERT') OR has_any_column_privilege('anon', c.oid, 'UPDATE')
            OR has_table_privilege('anon', c.oid, 'DELETE') OR has_table_privilege('anon', c.oid, 'TRUNCATE'))));
CREATE TABLE public._nova_p28 (id INT);
SELECT pg_temp.ok('C2 e uma tabela nova já nasce assim', NOT has_table_privilege('anon', 'public._nova_p28', 'INSERT'));

-- ---------- P-30 ----------
CREATE FUNCTION pg_temp.nota(p_clinica TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.erro(format('INSERT INTO public.nfse_notas (clinica_id, descricao, valor) VALUES (%L, ''Teste'', 10)', pg_temp.id(p_clinica)));
$$;
SELECT pg_temp.como('sem');
SELECT pg_temp.ok('D1 sem a permissão financeiro não cria nota', pg_temp.nota('c1') = '42501', pg_temp.nota('c1'));
RESET ROLE;
UPDATE public.profissional_clinicas SET permissoes = '{"financeiro": true}' WHERE profissional_id = pg_temp.id('sem');
SELECT pg_temp.como('sem');
SELECT pg_temp.ok('D2 com ela, cria', pg_temp.nota('c1') IS NULL, pg_temp.nota('c1'));
SELECT pg_temp.ok('D3 mas não em outra clínica', pg_temp.nota('c2') = '42501');
RESET ROLE;
UPDATE public.profissional_clinicas SET permissoes = '{}' WHERE profissional_id = pg_temp.id('sem');

-- ---------- P-20: ninguém passa a ver mais nem menos ----------
-- Conta com a regra (como a pessoa) e sem a regra, com as funções linha a linha de antes.
CREATE FUNCTION pg_temp.comparar(p_quem TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_ve BIGINT[]; v_devia BIGINT[];
    eu UUID := pg_temp.id(p_quem);
BEGIN
    PERFORM pg_temp.como(p_quem);
    v_ve := ARRAY[(SELECT count(*) FROM public.agendamentos), (SELECT count(*) FROM public.contas),
                  (SELECT count(*) FROM public.vendas_produtos), (SELECT count(*) FROM public.pacotes_contratados),
                  (SELECT count(*) FROM public.clinica_clientes), (SELECT count(*) FROM public.dashboard_atividades),
                  (SELECT count(*) FROM public.perfis), (SELECT count(*) FROM public.pagamentos_transacoes),
                  (SELECT count(*) FROM public.avaliacoes)];
    RESET ROLE;
    v_devia := ARRAY[
        (SELECT count(*) FROM public.agendamentos WHERE eu IN (cliente_id, profissional_id) OR public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.contas WHERE public.is_clinic_admin(clinica_id) OR public.is_super_admin() OR eu = profissional_id
            OR (public.has_permissao(clinica_id, 'caixa') AND (NOT despesa OR caixa_id IS NOT NULL))
            OR (despesa AND public.has_permissao(clinica_id, 'financeiro'))),
        (SELECT count(*) FROM public.vendas_produtos WHERE eu = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.pacotes_contratados WHERE eu = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.clinica_clientes WHERE eu = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.dashboard_atividades WHERE public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.perfis p WHERE p.id = eu OR public.is_super_admin()
            OR (p.tipo IN ('profissional', 'admin') AND public.fn_equipe_do_meu_atendimento(p.id))
            OR EXISTS (SELECT 1 FROM public.profissional_clinicas pc WHERE pc.profissional_id = p.id AND public.is_clinic_member(pc.clinica_id)
                          -- a própria tabela de vínculos já só mostra o próprio, ou todos para o admin
                          AND (pc.profissional_id = eu OR public.is_clinic_admin(pc.clinica_id)))
            OR EXISTS (SELECT 1 FROM public.clinica_clientes cc WHERE cc.cliente_id = p.id AND public.is_clinic_member(cc.clinica_id))),
        (SELECT count(*) FROM public.pagamentos_transacoes WHERE eu = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin()),
        (SELECT count(*) FROM public.avaliacoes WHERE eu IN (cliente_id, profissional_id) OR public.is_clinic_member(clinica_id) OR public.is_super_admin())];
    PERFORM pg_temp.ok('E ' || p_quem || ' vê exatamente o mesmo de antes', v_ve = v_devia, v_ve::text || ' x ' || v_devia::text);
END;
$$;
SELECT pg_temp.comparar('adm');
SELECT pg_temp.comparar('p1');
SELECT pg_temp.comparar('sem');
UPDATE public.profissional_clinicas SET permissoes = '{"caixa": true}' WHERE profissional_id = pg_temp.id('sem');
SELECT pg_temp.comparar('sem');
UPDATE public.profissional_clinicas SET permissoes = '{"financeiro": true}' WHERE profissional_id = pg_temp.id('sem');
SELECT pg_temp.comparar('sem');
SELECT pg_temp.comparar('cli');
SELECT pg_temp.comparar('sup');
UPDATE public.profissional_clinicas SET ativo = false WHERE profissional_id = pg_temp.id('sem');
SELECT pg_temp.comparar('sem');
UPDATE public.profissional_clinicas SET ativo = true WHERE profissional_id = pg_temp.id('sem');
-- Duas etapas ligadas e não confirmadas nesta entrada: a lista de clínicas fica vazia.
INSERT INTO auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
VALUES (gen_random_uuid(), pg_temp.id('sem'), 'totp', 'verified', now(), now());
SELECT pg_temp.comparar('sem');
SELECT pg_temp.como('sem');
SELECT pg_temp.ok('E sem a segunda etapa, nenhuma clínica', NOT EXISTS (SELECT 1 FROM public.minhas_clinicas()));
RESET ROLE;

-- ---------- P-29 ----------
SELECT set_config('request.jwt.claims', '', true);
CREATE FUNCTION pg_temp.recursos(p_nome TEXT) RETURNS TEXT[] LANGUAGE sql AS $$
    SELECT recursos_codigos FROM public.planos_assinatura WHERE nome = p_nome;
$$;
SELECT pg_temp.ok('F1 cada plano libera o mesmo que o texto liberava', pg_temp.recursos('Starter') = '{}'
    AND pg_temp.recursos('Pro') = ARRAY['pacotes_produtos', 'relatorios_avancados'] AND cardinality(pg_temp.recursos('Empresarial')) = 6,
    pg_temp.recursos('Pro')::text);
UPDATE public.planos_assinatura SET recursos = '["Tudo liberado", "Acesso a todos os recursos"]', recursos_codigos = ARRAY['nfe']
 WHERE id = (SELECT plano_id FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('c1'));
SELECT pg_temp.ok('F2 mudar o texto do cartão não libera função', public.fn_clinic_has_feature(pg_temp.id('c1'), 'nfe')
    AND NOT public.fn_clinic_has_feature(pg_temp.id('c1'), 'pacotes_produtos'));
SELECT pg_temp.ok('F3 recurso desconhecido e clínica sem plano são negados', NOT public.fn_clinic_has_feature(pg_temp.id('c1'), 'inventado')
    AND NOT public.fn_clinic_has_feature(gen_random_uuid(), 'nfe'));
SELECT pg_temp.ok('F4 código errado não entra no plano',
    pg_temp.erro($q$UPDATE public.planos_assinatura SET recursos_codigos = ARRAY['nfee']$q$) = '23514');

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
