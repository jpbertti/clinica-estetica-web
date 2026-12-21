-- ============================================================================
-- Item 14.4: orientações pós-procedimento
-- ----------------------------------------------------------------------------
-- Os modelos (quem cria, muda e vê; um modelo por serviço; modelo privado sem
-- serviço; produtos para usar em casa), o envio sozinho na conclusão (uma vez
-- por atendimento, variáveis trocadas, notificação e e-mail, limite diário),
-- o envio à mão (quem pode, só concluído, até 5) e a leitura da cliente.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/orientacoes_pos.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, t TEXT, u UUID, i INT);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

-- As funções do servidor só são anotadas.
CREATE TEMP TABLE _chamadas (n SERIAL, funcao TEXT, corpo JSONB);
GRANT ALL ON _chamadas TO authenticated, anon;
GRANT USAGE ON SEQUENCE _chamadas_n_seq TO authenticated, anon;
CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    INSERT INTO pg_temp._chamadas (funcao, corpo) VALUES (p_name, p_body) RETURNING n::bigint;
$$;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ok(TEXT, BOOLEAN, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'orientacoes.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;

-- Salva um modelo e guarda o id (ou o erro) em _ret.
CREATE FUNCTION pg_temp.salvar(p_k TEXT, p_id UUID, p_titulo TEXT, p_texto TEXT, p_produtos JSONB,
                               p_servicos UUID[], p_ativo BOOLEAN DEFAULT true, p_comp BOOLEAN DEFAULT true,
                               p_clinica TEXT DEFAULT 'c1')
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO _ret (k, u) VALUES (p_k, public.salvar_orientacao_modelo(
        pg_temp.id(p_clinica), p_id, p_titulo, p_texto, p_produtos, p_servicos, p_ativo, p_comp));
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _ret (k, t) VALUES (p_k, SQLERRM);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.salvar(TEXT, UUID, TEXT, TEXT, JSONB, UUID[], BOOLEAN, BOOLEAN, TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ret_erro(p_k TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT t FROM _ret WHERE k = p_k;
$$;
CREATE FUNCTION pg_temp.ret_id(p_k TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT u FROM _ret WHERE k = p_k;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ret_id(TEXT) TO authenticated, anon;
-- Envia à mão e guarda o id (ou o erro).
CREATE FUNCTION pg_temp.enviar(p_k TEXT, p_ag TEXT, p_modelo UUID, p_titulo TEXT, p_texto TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO _ret (k, u) VALUES (p_k, public.enviar_orientacoes(
        pg_temp.id(p_ag), p_modelo, p_titulo, p_texto, '[]'::jsonb));
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _ret (k, t) VALUES (p_k, SQLERRM);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.enviar(TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated, anon;
-- Muda o status do atendimento (como dono, com o usuário da sessão em auth.uid()).
CREATE FUNCTION pg_temp.status(p_ag TEXT, p_status TEXT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.agendamentos SET status = p_status WHERE id = pg_temp.id(p_ag);
$$;
CREATE FUNCTION pg_temp.enviadas(p_ag TEXT, p_origem TEXT DEFAULT NULL) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    SELECT count(*) FROM public.orientacoes_enviadas
     WHERE agendamento_id = pg_temp.id(p_ag) AND (p_origem IS NULL OR origem = p_origem);
$$;
CREATE FUNCTION pg_temp.emails(p_id UUID) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    SELECT count(*) FROM _chamadas
     WHERE funcao = 'send-email' AND corpo->>'tarefa' = 'orientacoes_cliente' AND corpo->>'orientacaoId' = p_id::text;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; a1 UUID; a2 UUID; s1 UUID; s2 UUID; s3 UUID; s_outra UUID;
    prod UUID; prod_outra UUID;
    r RECORD;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    SELECT id INTO s_outra FROM public.servicos WHERE clinica_id = c2 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR a1 IS NULL OR a2 IS NULL
       OR s1 IS NULL OR s2 IS NULL OR s_outra IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, p2, a1, a2);
    UPDATE public.servicos SET nome = 'Limpeza de pele teste 14.4' WHERE id = s1;
    -- O seed tem 2 serviços por clínica: o terceiro é deste teste.
    INSERT INTO public.servicos (clinica_id, nome, descricao, preco, duracao_minutos, ativo)
    VALUES (c1, 'Toxina teste 14.4', 'Serviço do teste.', 100, 30, true) RETURNING id INTO s3;

    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual)
    VALUES (c1, 'Protetor solar teste 14.4', 10, 5) RETURNING id INTO prod;
    INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual)
    VALUES (c2, 'Produto da outra clínica 14.4', 10, 5) RETURNING id INTO prod_outra;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('a1', a1), ('a2', a2),
                            ('s1', s1), ('s2', s2), ('s3', s3), ('s_outra', s_outra),
                            ('prod', prod), ('prod_outra', prod_outra);

    -- k, nome, e-mail
    FOR r IN SELECT * FROM (VALUES
        ('cliA', 'Ana Orientações Teste',      'ana.orientacoes@exemplo.com'),
        ('cliB', 'Bruna Importada Teste',      'sem-email.orient12345@importado.invalid'),
        ('cliC', 'Carla Limite Teste',         'carla.orientacoes@exemplo.com')
    ) v(k, nome, email) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                                email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
        VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.id(r.k), 'authenticated', 'authenticated',
                r.email, '', now(), now(), now(), '{}', json_build_object('full_name', r.nome)::jsonb);
        INSERT INTO public.perfis (id, nome_completo, email, tipo)
        VALUES (pg_temp.id(r.k), r.nome, r.email, 'cliente')
        ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo, email = EXCLUDED.email;
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem, recebe_retorno)
        VALUES (c1, pg_temp.id(r.k), 'proprio', false)
        ON CONFLICT DO NOTHING;
    END LOOP;

    -- Atendimentos no passado, ainda confirmados (criado_em antes, pela regra da data futura).
    -- k, cliente, profissional, serviço
    FOR r IN SELECT * FROM (VALUES
        ('agA',  'cliA', p1, s1, timestamptz '2020-03-02 09:00:00-03'),
        ('agA2', 'cliA', p1, s2, timestamptz '2020-03-03 09:00:00-03'),
        ('agB',  'cliB', p1, s1, timestamptz '2020-03-04 09:00:00-03'),
        ('agC',  'cliC', p1, s1, timestamptz '2020-03-05 09:00:00-03'),
        ('agP2', 'cliA', p2, s3, timestamptz '2020-03-06 09:00:00-03'),
        ('agAberto', 'cliA', p1, s1, timestamptz '2020-03-09 09:00:00-03')
    ) v(k, cli, prof, srv, quando) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO public.agendamentos (id, clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                         valor_total, status, criado_em)
        VALUES (pg_temp.id(r.k), c1, pg_temp.id(r.cli), r.prof, r.srv,
                r.quando, 100, 'confirmado', timestamptz '2020-03-01 09:00:00-03');
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- M. Modelos
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.salvar('m1', NULL, '  Cuidados   após a {{servico}} ',
    E'Olá, {{cliente}}!\nNão usar maquiagem por 12 horas. Atendimento em {{data}} com {{profissional}} na {{clinica}}.',
    jsonb_build_array(jsonb_build_object('nome', ' Protetor   solar ', 'uso', 'Manhã', 'produto_id', pg_temp.id('prod')),
                      jsonb_build_object('nome', 'Gel de limpeza', 'uso', '')),
    ARRAY[pg_temp.id('s1'), pg_temp.id('s1')]);
SELECT pg_temp.ok('M1 a profissional cria um modelo compartilhado com um serviço',
    pg_temp.ret_id('m1') IS NOT NULL, pg_temp.ret_erro('m1'));
RESET ROLE;
SELECT pg_temp.ok('M2 título sem espaços sobrando, produtos normalizados e o serviço ligado uma vez',
    (SELECT titulo = 'Cuidados após a {{servico}}'
            AND produtos = jsonb_build_array(
                jsonb_build_object('nome', 'Protetor solar', 'uso', 'Manhã', 'produto_id', pg_temp.id('prod')),
                jsonb_build_object('nome', 'Gel de limpeza', 'uso', ''))
            AND criado_por = pg_temp.id('p1')
       FROM public.orientacoes_modelo WHERE id = pg_temp.ret_id('m1'))
    AND (SELECT count(*) FROM public.orientacoes_modelo_servicos WHERE modelo_id = pg_temp.ret_id('m1')) = 1);

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.salvar('m2', NULL, 'Outro', 'Texto', '[]', ARRAY[pg_temp.id('s1')]);
SELECT pg_temp.ok('M3 serviço que já tem modelo é recusado',
    pg_temp.ret_erro('m2') = pg_temp.texto('orientacoes.servico_em_uso'), pg_temp.ret_erro('m2'));
SELECT pg_temp.salvar('m3', NULL, 'Privado', 'Texto', '[]', ARRAY[pg_temp.id('s2')], true, false);
SELECT pg_temp.ok('M4 modelo privado não tem serviço',
    pg_temp.ret_erro('m3') = pg_temp.texto('orientacoes.privado_sem_servico'), pg_temp.ret_erro('m3'));
SELECT pg_temp.salvar('m4', NULL, 'Outro', 'Texto', '[]', ARRAY[pg_temp.id('s_outra')]);
SELECT pg_temp.ok('M5 serviço de outra clínica é recusado',
    pg_temp.ret_erro('m4') = pg_temp.texto('orientacoes.servico_invalido'), pg_temp.ret_erro('m4'));
SELECT pg_temp.salvar('m5', NULL, 'Outro', 'Texto',
    jsonb_build_array(jsonb_build_object('nome', 'X', 'produto_id', pg_temp.id('prod_outra'))), '{}');
SELECT pg_temp.salvar('m6', NULL, 'Outro', 'Texto',
    (SELECT jsonb_agg(jsonb_build_object('nome', 'P' || g)) FROM generate_series(1, 21) g), '{}');
SELECT pg_temp.salvar('m7', NULL, 'Outro', 'Texto', jsonb_build_array(jsonb_build_object('nome', '')), '{}');
SELECT pg_temp.ok('M6 produto de outra clínica, mais de 20 produtos e produto sem nome são recusados',
    pg_temp.ret_erro('m5') = pg_temp.texto('orientacoes.produtos_invalidos')
    AND pg_temp.ret_erro('m6') = pg_temp.texto('orientacoes.produtos_invalidos')
    AND pg_temp.ret_erro('m7') = pg_temp.texto('orientacoes.produtos_invalidos'));
SELECT pg_temp.salvar('m8', NULL, '   ', 'Texto', '[]', '{}');
SELECT pg_temp.salvar('m9', NULL, 'Título', '  ', '[]', '{}');
SELECT pg_temp.salvar('m10', NULL, repeat('a', 121), 'Texto', '[]', '{}');
SELECT pg_temp.ok('M7 título vazio ou longo e texto vazio são recusados',
    pg_temp.ret_erro('m8') = pg_temp.texto('orientacoes.titulo_invalido')
    AND pg_temp.ret_erro('m9') = pg_temp.texto('orientacoes.texto_invalido')
    AND pg_temp.ret_erro('m10') = pg_temp.texto('orientacoes.titulo_invalido'));
SELECT pg_temp.salvar('m11', pg_temp.ret_id('m1'), 'Mudado', 'Texto', '[]', '{}');
SELECT pg_temp.ok('M8 outra profissional não muda o modelo de quem criou',
    pg_temp.ret_erro('m11') = pg_temp.texto('orientacoes.sem_permissao'), pg_temp.ret_erro('m11'));
SELECT pg_temp.ok('M9 nem apaga',
    pg_temp.erro(format('SELECT public.excluir_orientacao_modelo(%L)', pg_temp.ret_id('m1')))
        = pg_temp.texto('orientacoes.sem_permissao'));
SELECT pg_temp.salvar('m12', NULL, 'Só meu', 'Texto', '[]', '{}', true, false);
SELECT pg_temp.ok('M10 modelo privado sem serviço passa', pg_temp.ret_id('m12') IS NOT NULL, pg_temp.ret_erro('m12'));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M11 a outra profissional não vê o modelo privado; vê o compartilhado',
    NOT EXISTS (SELECT 1 FROM public.orientacoes_modelo WHERE id = pg_temp.ret_id('m12'))
    AND EXISTS (SELECT 1 FROM public.orientacoes_modelo WHERE id = pg_temp.ret_id('m1')));
SELECT pg_temp.ok('M12 o app não grava os modelos direto',
    pg_temp.erro(format($q$INSERT INTO public.orientacoes_modelo (clinica_id, titulo, texto) VALUES (%L, 'x', 'y')$q$,
                        pg_temp.id('c1'))) LIKE '%permission denied%'
    AND pg_temp.erro(format($q$UPDATE public.orientacoes_modelo SET titulo = 'x' WHERE id = %L$q$,
                            pg_temp.ret_id('m1'))) LIKE '%permission denied%');

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.salvar('m13', NULL, 'Invasor', 'Texto', '[]', '{}');
SELECT pg_temp.ok('M13 admin de outra clínica não cria modelo nesta',
    pg_temp.ret_erro('m13') = pg_temp.texto('orientacoes.sem_permissao'), pg_temp.ret_erro('m13'));
SELECT pg_temp.ok('M14 nem vê os modelos dela',
    NOT EXISTS (SELECT 1 FROM public.orientacoes_modelo WHERE id = pg_temp.ret_id('m1')));

-- O admin muda o modelo da profissional: desligado, fica sem serviço.
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.salvar('m14', NULL, 'Para desligar', 'Texto', '[]', ARRAY[pg_temp.id('s2')]);
SELECT pg_temp.salvar('m15', pg_temp.ret_id('m14'), 'Para desligar', 'Texto', '[]', ARRAY[pg_temp.id('s2')], false);
RESET ROLE;
SELECT pg_temp.ok('M15 modelo desligado perde os serviços',
    pg_temp.ret_id('m15') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.orientacoes_modelo_servicos WHERE modelo_id = pg_temp.ret_id('m14')),
    pg_temp.ret_erro('m15'));

-- ---------------------------------------------------------------------------
-- A. Sozinho, na conclusão
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
RESET ROLE;
INSERT INTO _ret (k, i) VALUES ('emails0', public.fn_emails_avisos_hoje());
SELECT pg_temp.status('agA', 'concluido');
INSERT INTO _ret (k, u) SELECT 'envA', id FROM public.orientacoes_enviadas WHERE agendamento_id = pg_temp.id('agA');
SELECT pg_temp.ok('A1 concluir o atendimento gera as orientações do serviço',
    pg_temp.enviadas('agA', 'automatico') = 1);
SELECT pg_temp.ok('A2 com as variáveis trocadas e os nomes guardados',
    (SELECT titulo = 'Cuidados após a Limpeza de pele teste 14.4'
            AND texto LIKE E'Olá, Ana!\nNão usar maquiagem por 12 horas. Atendimento em 02/03/2020 com %'
            AND texto LIKE '% na ' || clinica_nome || '.'
            AND servico_nome = 'Limpeza de pele teste 14.4'
            AND profissional_id = pg_temp.id('p1') AND enviado_por = pg_temp.id('p1')
            AND modelo_id = pg_temp.ret_id('m1') AND jsonb_array_length(produtos) = 2
       FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA')),
    (SELECT titulo || ' | ' || texto FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA')));
SELECT pg_temp.ok('A3 a cliente recebe a notificação com o link das orientações, mesmo sem receber os avisos',
    EXISTS (SELECT 1 FROM public.notificacoes
             WHERE user_id = pg_temp.id('cliA') AND tipo = 'orientacoes'
               AND metadata->>'url' = '/minhas-orientacoes/' || pg_temp.ret_id('envA')
               AND mensagem LIKE 'Ana, aqui estão os cuidados depois do seu atendimento de Limpeza de pele teste 14.4 em %'));
SELECT pg_temp.ok('A4 e o e-mail é pedido uma vez',
    pg_temp.emails(pg_temp.ret_id('envA')) = 1
    AND (SELECT email FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA')));
SELECT pg_temp.status('agA', 'confirmado');
SELECT pg_temp.status('agA', 'concluido');
SELECT pg_temp.ok('A5 desfazer e concluir de novo não repete', pg_temp.enviadas('agA') = 1);
SELECT pg_temp.status('agA2', 'concluido');
SELECT pg_temp.ok('A6 serviço sem modelo não envia nada', pg_temp.enviadas('agA2') = 0);
SELECT pg_temp.status('agB', 'concluido');
SELECT pg_temp.ok('A7 conta sem e-mail (importada): só a notificação',
    pg_temp.enviadas('agB') = 1
    AND NOT (SELECT email FROM public.orientacoes_enviadas WHERE agendamento_id = pg_temp.id('agB'))
    AND (SELECT count(*) FROM _chamadas c JOIN public.orientacoes_enviadas e
           ON c.corpo->>'orientacaoId' = e.id::text WHERE e.agendamento_id = pg_temp.id('agB')) = 0
    AND EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliB') AND tipo = 'orientacoes'));

-- Limite diário de e-mails (80, somando os avisos).
INSERT INTO public.aniversarios_envios (clinica_id, cliente_id, ano, aniversario, canal, email)
SELECT pg_temp.id('c1'), pg_temp.id('cliC'), 2100 + g, public.fn_hoje_sp(), 'app', true
  FROM generate_series(0, 79) g;
SELECT pg_temp.status('agC', 'concluido');
SELECT pg_temp.ok('A8 com 80 e-mails no dia, sai só a notificação',
    pg_temp.enviadas('agC') = 1
    AND NOT (SELECT email FROM public.orientacoes_enviadas WHERE agendamento_id = pg_temp.id('agC')));
SELECT pg_temp.ok('A9 os e-mails das orientações contam no limite do dia',
    public.fn_emails_avisos_hoje() = (SELECT i FROM _ret WHERE k = 'emails0') + 81,
    public.fn_emails_avisos_hoje()::text);
DELETE FROM public.aniversarios_envios WHERE cliente_id = pg_temp.id('cliC');

-- ---------------------------------------------------------------------------
-- E. Enviar à mão
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.enviar('e1', 'agA', pg_temp.ret_id('m1'), 'Cuidados da {{cliente}}', E'Retorno em 15 dias.\nNada de sol.');
SELECT pg_temp.ok('E1 a profissional do atendimento envia com o texto ajustado',
    pg_temp.ret_id('e1') IS NOT NULL, pg_temp.ret_erro('e1'));
RESET ROLE;
SELECT pg_temp.ok('E2 o envio à mão fica ao lado do automático, com o texto de quem enviou',
    pg_temp.enviadas('agA', 'manual') = 1 AND pg_temp.enviadas('agA', 'automatico') = 1
    AND (SELECT titulo = 'Cuidados da Ana' AND texto = E'Retorno em 15 dias.\nNada de sol.'
                AND produtos = '[]'::jsonb AND modelo_id = pg_temp.ret_id('m1')
           FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('e1')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.enviar('e2', 'agAberto', NULL, 'Título', 'Texto');
SELECT pg_temp.ok('E3 atendimento ainda não concluído não envia',
    pg_temp.ret_erro('e2') = pg_temp.texto('orientacoes.atendimento_nao_concluido'), pg_temp.ret_erro('e2'));
SELECT pg_temp.enviar('e3', 'agA', pg_temp.ret_id('m12'), 'Título', 'Texto');
SELECT pg_temp.ok('E4 modelo privado de outra pessoa não é usado',
    pg_temp.ret_erro('e3') = pg_temp.texto('orientacoes.nao_encontrado'), pg_temp.ret_erro('e3'));
SELECT pg_temp.enviar('e4', 'agA', NULL, '', 'Texto');
SELECT pg_temp.ok('E5 título vazio é recusado',
    pg_temp.ret_erro('e4') = pg_temp.texto('orientacoes.titulo_invalido'), pg_temp.ret_erro('e4'));
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.enviar('e5', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.ok('E6 outra profissional da clínica não envia no atendimento de outra',
    pg_temp.ret_erro('e5') = pg_temp.texto('orientacoes.sem_permissao_envio'), pg_temp.ret_erro('e5'));
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.enviar('e6', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.ok('E7 alguém de outra clínica nem acha o atendimento',
    pg_temp.ret_erro('e6') = pg_temp.texto('orientacoes.atendimento_invalido'), pg_temp.ret_erro('e6'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('e7', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.enviar('e8', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.enviar('e9', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.enviar('e10', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.enviar('e11', 'agA', NULL, 'Título', 'Texto');
SELECT pg_temp.ok('E8 o admin envia; o sexto envio à mão do mesmo atendimento é recusado',
    pg_temp.ret_id('e7') IS NOT NULL AND pg_temp.ret_id('e10') IS NOT NULL
    AND pg_temp.ret_erro('e11') = pg_temp.texto('orientacoes.limite_envios'), pg_temp.ret_erro('e11'));

-- ---------------------------------------------------------------------------
-- L. A cliente lê
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.ok('L1 a cliente lê as próprias orientações',
    (SELECT count(*) FROM public.orientacoes_enviadas) = 6);
SELECT pg_temp.ok('L2 e não altera nem apaga',
    pg_temp.erro(format($q$UPDATE public.orientacoes_enviadas SET texto = 'x' WHERE id = %L$q$,
                        pg_temp.ret_id('envA'))) LIKE '%permission denied%'
    AND pg_temp.erro(format('DELETE FROM public.orientacoes_enviadas WHERE id = %L',
                            pg_temp.ret_id('envA'))) LIKE '%permission denied%');
SELECT public.marcar_orientacao_lida(pg_temp.ret_id('envA'));
SELECT pg_temp.ok('L3 marca como lida',
    (SELECT lida_em IS NOT NULL FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA')));
SELECT pg_temp.como(pg_temp.id('cliB'));
SELECT pg_temp.ok('L4 outra cliente não vê as orientações da Ana',
    NOT EXISTS (SELECT 1 FROM public.orientacoes_enviadas WHERE cliente_id = pg_temp.id('cliA')));
SELECT public.marcar_orientacao_lida(pg_temp.ret_id('e1'));
RESET ROLE;
SELECT pg_temp.ok('L5 e não marca a dela como lida',
    (SELECT lida_em IS NULL FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('e1')));
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('L6 a equipe da clínica vê o que foi enviado',
    EXISTS (SELECT 1 FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA')));
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('L7 outra clínica não vê',
    NOT EXISTS (SELECT 1 FROM public.orientacoes_enviadas WHERE cliente_id = pg_temp.id('cliA')));

-- Apagar o modelo não apaga o que foi enviado.
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('L8 quem criou apaga o modelo',
    pg_temp.erro(format('SELECT public.excluir_orientacao_modelo(%L)', pg_temp.ret_id('m1'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('L9 e as orientações enviadas ficam',
    (SELECT modelo_id IS NULL FROM public.orientacoes_enviadas WHERE id = pg_temp.ret_id('envA'))
    AND NOT EXISTS (SELECT 1 FROM public.orientacoes_modelo_servicos WHERE servico_id = pg_temp.id('s1')));

-- ---------------------------------------------------------------------------
-- S. Privilégios
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('S1 anon não chama as funções novas',
    NOT has_function_privilege('anon', 'public.salvar_orientacao_modelo(uuid, uuid, text, text, jsonb, uuid[], boolean, boolean)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.excluir_orientacao_modelo(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.enviar_orientacoes(uuid, uuid, text, text, jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.marcar_orientacao_lida(uuid)', 'EXECUTE'));
SELECT pg_temp.ok('S2 o app não chama as funções internas',
    NOT has_function_privilege('authenticated', 'public.fn_orientacoes_registrar(uuid, uuid, text, text, jsonb, text, uuid)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_orientacoes_produtos(uuid, jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_orientacoes_ao_concluir()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_emails_avisos_hoje()', 'EXECUTE'));
SELECT pg_temp.ok('S3 o app não grava os envios nem os serviços dos modelos',
    NOT has_table_privilege('authenticated', 'public.orientacoes_enviadas', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.orientacoes_enviadas', 'UPDATE')
    AND NOT has_table_privilege('authenticated', 'public.orientacoes_modelo_servicos', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.orientacoes_enviadas', 'SELECT'));

-- Resultado (o erro desfaz tudo). As falhas vêm primeiro: o CI mostra só
-- as 40 primeiras linhas.
RESET ROLE;
DO $$
DECLARE r RECORD; total INT; falhas INT; msg TEXT := '';
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO total, falhas FROM _res;
    FOR r IN SELECT * FROM _res ORDER BY ok, n LOOP
        msg := msg || E'\n' || CASE WHEN r.ok THEN '  ok   ' ELSE '  FALHA ' END || r.teste
               || COALESCE(' — ' || r.detalhe, '');
    END LOOP;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', total, falhas, msg;
END $$;
