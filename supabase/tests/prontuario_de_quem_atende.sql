-- ============================================================================
-- Auditoria de dezembro, P-07: prontuário só para quem atende e o admin
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/prontuario_de_quem_atende.sql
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
-- Quantas linhas do prontuário da cliente quem está logado vê (7 = tudo).
CREATE FUNCTION pg_temp.ve() RETURNS BIGINT LANGUAGE sql AS $$
    SELECT (SELECT count(*) FROM public.fichas_anamnese WHERE cliente_id = pg_temp.id('cli'))
         + (SELECT count(*) FROM public.termos_assinados WHERE cliente_id = pg_temp.id('cli'))
         + (SELECT count(*) FROM public.evolucoes WHERE cliente_id = pg_temp.id('cli'))
         + (SELECT count(*) FROM public.evolucao_produtos WHERE evolucao_id = pg_temp.id('ev'))
         + (SELECT count(*) FROM public.fotos_sessoes WHERE cliente_id = pg_temp.id('cli'))
         + (SELECT count(*) FROM public.fotos_arquivos WHERE sessao_id = pg_temp.id('fs'))
         + (SELECT count(*) FROM storage.objects WHERE bucket_id = 'antes-depois' AND name LIKE '%/' || pg_temp.id('cli')::text || '/%');
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; adm UUID; adm2 UUID; s1 UUID; ag UUID; ev UUID; fs UUID; r RECORD;
    pre TEXT := '00000000-0000-4000-a000-0000000007';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT profissional_id INTO adm FROM public.profissional_clinicas WHERE clinica_id = c1 AND papel = 'admin' AND ativo LIMIT 1;
    SELECT profissional_id INTO adm2 FROM public.profissional_clinicas
     WHERE clinica_id = c2 AND papel = 'admin' AND ativo
       AND profissional_id NOT IN (SELECT profissional_id FROM public.profissional_clinicas WHERE clinica_id = c1) LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR adm IS NULL OR adm2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).';
    END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('adm', adm), ('adm2', adm2), ('s1', s1);
    FOR r IN SELECT * FROM (VALUES ('cli', 'd1', 'cliente'), ('atende', 'd2', 'profissional'), ('outro', 'd3', 'profissional'),
                                   ('recepcao', 'd4', 'profissional'), ('dono', 'd5', 'super_admin')) x(k, fim, tipo) LOOP
        INSERT INTO _ctx VALUES (r.k, (pre || r.fim)::uuid);
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
                                raw_app_meta_data, raw_user_meta_data)
        VALUES ('00000000-0000-0000-0000-000000000000', (pre || r.fim)::uuid, 'authenticated', 'authenticated',
                r.k || '.p07@seguranca.test', '', now(), now(), now(), '{}', '{}');
        INSERT INTO public.perfis (id, nome_completo, email, tipo, ativo)
        VALUES ((pre || r.fim)::uuid, r.k || ' P07', r.k || '.p07@seguranca.test', r.tipo, true)
        ON CONFLICT (id) DO UPDATE SET tipo = EXCLUDED.tipo, ativo = true;
    END LOOP;
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo, permissoes) VALUES
        (pg_temp.id('atende'), c1, 'profissional', true, '{}'), (pg_temp.id('outro'), c1, 'profissional', true, '{}'),
        (pg_temp.id('recepcao'), c1, 'profissional', true, '{"clientes": true, "caixa": true, "agenda": true, "financeiro": true}');

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, pg_temp.id('cli'), pg_temp.id('atende'), s1, timestamptz '2033-06-01 09:00-03', 100, 'confirmado') RETURNING id INTO ag;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, pg_temp.id('cli'), pg_temp.id('outro'), s1, timestamptz '2033-06-02 09:00-03', 100, 'cancelado');
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo) VALUES (c1, pg_temp.id('cli'), 'facial');
    INSERT INTO public.termos_assinados (clinica_id, cliente_id, titulo, conteudo_snapshot, assinante_nome, assinatura_imagem)
    VALUES (c1, pg_temp.id('cli'), 'Termo', 'Texto', 'Cliente', 'data:image/png;base64,AAAA');
    INSERT INTO public.evolucoes (clinica_id, cliente_id, profissional_id, agendamento_id, data_atendimento, fecha_em)
    VALUES (c1, pg_temp.id('cli'), adm, NULL, now() - interval '3 days', now() - interval '2 days') RETURNING id INTO ev;
    INSERT INTO _ctx VALUES ('ev', ev), ('ag', ag);
    ALTER TABLE public.evolucao_produtos DISABLE TRIGGER USER;
    INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, ordem, produto, lote) VALUES (ev, c1, 0, 'Toxina', 'LOTEP07');
    ALTER TABLE public.evolucao_produtos ENABLE TRIGGER USER;
    INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, titulo) VALUES (c1, pg_temp.id('cli'), 'Rosto') RETURNING id INTO fs;
    INSERT INTO _ctx VALUES ('fs', fs);
    INSERT INTO public.fotos_arquivos (sessao_id, momento, storage_path) VALUES (fs, 'antes', c1 || '/' || pg_temp.id('cli') || '/' || fs || '/a.webp');
    INSERT INTO storage.objects (bucket_id, name) VALUES ('antes-depois', c1 || '/' || pg_temp.id('cli') || '/' || fs || '/a.webp');
END $$;

SELECT pg_temp.como('atende');
SELECT pg_temp.ok('A1 quem atende vê o prontuário inteiro', pg_temp.ve() = 7, pg_temp.ve()::text);
SELECT pg_temp.ok('A2 e registra ficha', pg_temp.erro(format(
    'INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo) VALUES (%L, %L, %L)', pg_temp.id('c1'), pg_temp.id('cli'), 'facial')) IS NULL);
RESET ROLE;
SELECT pg_temp.como('adm');
SELECT pg_temp.ok('A3 o admin da clínica vê tudo', pg_temp.ve() = 8, pg_temp.ve()::text);
RESET ROLE;
SELECT pg_temp.como('cli');
SELECT pg_temp.ok('A4 a cliente continua vendo o que é dela', (SELECT count(*) FROM public.fichas_anamnese) = 2
    AND (SELECT count(*) FROM public.fotos_arquivos) = 1 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'antes-depois') = 1);
RESET ROLE;

SELECT pg_temp.como('outro');
SELECT pg_temp.ok('B1 outro profissional (só com horário cancelado) não vê nada', pg_temp.ve() = 0, pg_temp.ve()::text);
SELECT pg_temp.ok('B2 nem cria ficha, termo, sessão de fotos ou arquivo',
    pg_temp.erro(format('INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo) VALUES (%L, %L, %L)', pg_temp.id('c1'), pg_temp.id('cli'), 'facial')) = '42501'
    AND pg_temp.erro(format('INSERT INTO public.termos_assinados (clinica_id, cliente_id, titulo, conteudo_snapshot, assinante_nome, assinatura_imagem) VALUES (%L, %L, %L, %L, %L, %L)',
                            pg_temp.id('c1'), pg_temp.id('cli'), 't', 'x', 'n', 'data:image/png;base64,AAAA')) = '42501'
    AND pg_temp.erro(format('INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, titulo) VALUES (%L, %L, %L)', pg_temp.id('c1'), pg_temp.id('cli'), 'x')) = '42501'
    AND pg_temp.erro(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'antes-depois', pg_temp.id('c1') || '/' || pg_temp.id('cli') || '/x/b.webp')) = '42501');
SELECT pg_temp.ok('B3 adendo na evolução: não encontrada', pg_temp.erro(format('SELECT public.adicionar_adendo_evolucao(%L, %L)', pg_temp.id('ev'), 'x')) = 'P0002');
SELECT pg_temp.ok('B4 caminho fora do formato não quebra a leitura', NOT public.fn_pasta_prontuario('qualquer/coisa.webp') AND NOT public.fn_pasta_prontuario('solto'));
RESET ROLE;
SELECT pg_temp.como('recepcao');
SELECT pg_temp.ok('B5 recepção com as outras permissões não vê', pg_temp.ve() = 0, pg_temp.ve()::text);
RESET ROLE;
SELECT pg_temp.como('dono');
SELECT pg_temp.ok('B6 o dono da plataforma não vê', pg_temp.ve() = 0, pg_temp.ve()::text);
SELECT pg_temp.ok('B7 nem pela busca de lote', pg_temp.erro(format('SELECT * FROM public.buscar_lote(%L, %L)', pg_temp.id('c1'), 'LOTEP07')) = '42501');
RESET ROLE;
SELECT pg_temp.como('adm2');
SELECT pg_temp.ok('B8 admin de outra clínica não vê', pg_temp.ve() = 0, pg_temp.ve()::text);
RESET ROLE;

-- Vínculo desligado: perde o acesso, mesmo tendo atendido.
SELECT set_config('request.jwt.claims', '', true);
UPDATE public.profissional_clinicas SET ativo = false WHERE profissional_id = pg_temp.id('atende');
SELECT pg_temp.como('atende');
SELECT pg_temp.ok('C1 quem saiu da clínica não vê mais', pg_temp.ve() = 0, pg_temp.ve()::text);
RESET ROLE;

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO v_total, v_falhas FROM _res;
    SELECT string_agg(format('[%s] %s%s', CASE WHEN ok THEN 'ok' ELSE 'FALHA' END, teste,
                             COALESCE(' (' || detalhe || ')', '')), E'\n' ORDER BY n) INTO v_lista FROM _res;
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s)\n%', v_total, v_falhas, v_lista;
END $$;
