-- ============================================================================
-- Fase 4, item 4.3 (LGPD): log de acesso ao prontuário e retenção
-- ----------------------------------------------------------------------------
-- Toda leitura e toda mudança em ficha de anamnese, termo assinado e fotos
-- antes/depois feita pela equipe fica em auditoria_acesso: quem, quando, o quê.
-- O log só é gravado pelo banco (trigger e RPC), ninguém apaga nem altera, e
-- só o admin da clínica, o super admin e o próprio cliente leem.
-- limpar_dados_vencidos() apaga o que já passou do prazo de retenção.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/lgpd_log_prontuario.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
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
-- Linhas do log de um recurso (lido como postgres).
CREATE FUNCTION pg_temp.log(p_recurso_id UUID, p_acao TEXT, p_usuario UUID DEFAULT NULL) RETURNS INT
LANGUAGE sql AS $$
    SELECT count(*)::int FROM public.auditoria_acesso
     WHERE recurso_id = p_recurso_id AND acao = p_acao
       AND (p_usuario IS NULL OR usuario_id = p_usuario);
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; a1 UUID; v1 UUID; s1 UUID;
    cli1 UUID := '00000000-0000-4000-a000-0000000043a1';
    ag UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR a1 IS NULL OR v1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'cliente1.log@lgpd.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Log"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli1, 'Cliente Log', 'cliente1.log@lgpd.test', '11955554301', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli1, p1, s1, timestamptz '2032-06-03 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('a1', a1), ('v1', v1),
                            ('cli1', cli1), ('ag', ag);
END $$;

-- ---------------------------------------------------------------------------
-- E. Mudanças feitas pela equipe entram no log sozinhas
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_id UUID;
BEGIN
    INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, profissional_id, agendamento_id, tipo)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('ag'), 'facial')
    RETURNING id INTO v_id;
    INSERT INTO _ctx VALUES ('ficha', v_id);

    UPDATE public.fichas_anamnese SET respostas_profissional = '{"pele":"mista"}' WHERE id = v_id;
    UPDATE public.fichas_anamnese SET respostas_profissional = '{"pele":"oleosa"}' WHERE id = v_id;

    INSERT INTO public.termos_assinados (clinica_id, cliente_id, profissional_id, agendamento_id, titulo,
                                         conteudo_snapshot, assinante_nome, assinatura_imagem)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('ag'), 'Termo', 'x',
            'Cliente Log', 'data:image/png;base64,AA==')
    RETURNING id INTO v_id;
    INSERT INTO _ctx VALUES ('termo', v_id);

    INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, agendamento_id, titulo)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('ag'), 'Álbum')
    RETURNING id INTO v_id;
    INSERT INTO _ctx VALUES ('album', v_id);
    INSERT INTO public.fotos_arquivos (sessao_id, momento, storage_path)
    VALUES (v_id, 'antes', pg_temp.id('c1') || '/' || pg_temp.id('cli1') || '/' || v_id || '/1.jpg');
END $$;
RESET ROLE;

SELECT pg_temp.ok('E1 criar ficha fica no log, com quem criou',
                  pg_temp.log(pg_temp.id('ficha'), 'criar', pg_temp.id('p1')) = 1,
                  pg_temp.log(pg_temp.id('ficha'), 'criar')::text);
SELECT pg_temp.ok('E2 editar fica no log uma vez a cada 10 minutos (o salvar automático não lota)',
                  pg_temp.log(pg_temp.id('ficha'), 'editar', pg_temp.id('p1')) = 1,
                  pg_temp.log(pg_temp.id('ficha'), 'editar')::text);
SELECT pg_temp.ok('E3 termo assinado fica no log',
                  pg_temp.log(pg_temp.id('termo'), 'criar', pg_temp.id('p1')) = 1);
SELECT pg_temp.ok('E4 álbum e foto ficam no log (a foto conta como edição do álbum)',
                  pg_temp.log(pg_temp.id('album'), 'criar', pg_temp.id('p1')) = 1
                  AND pg_temp.log(pg_temp.id('album'), 'editar', pg_temp.id('p1')) = 1,
                  format('criar=%s editar=%s', pg_temp.log(pg_temp.id('album'), 'criar'),
                         pg_temp.log(pg_temp.id('album'), 'editar')));
SELECT pg_temp.ok('E5 o log guarda a clínica e o cliente certos',
                  bool_and(clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli1')), count(*)::text)
  FROM public.auditoria_acesso WHERE recurso_id = pg_temp.id('ficha');

-- O cliente preenchendo a própria ficha não é acesso de terceiro.
SELECT pg_temp.como(pg_temp.id('cli1'));
UPDATE public.fichas_anamnese SET respostas_cliente = '{"alergias":"dipirona"}' WHERE id = pg_temp.id('ficha');
RESET ROLE;
SELECT pg_temp.ok('E6 cliente editando a própria ficha não entra no log',
                  pg_temp.log(pg_temp.id('ficha'), 'editar', pg_temp.id('cli1')) = 0);

-- ---------------------------------------------------------------------------
-- V. Leitura: a tela avisa pelo RPC, o banco confere quem leu
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT public.registrar_acesso_prontuario('ficha', ARRAY[pg_temp.id('ficha')]);
SELECT public.registrar_acesso_prontuario('ficha', ARRAY[pg_temp.id('ficha')]);
SELECT public.registrar_acesso_prontuario('fotos', ARRAY[pg_temp.id('album')]);
RESET ROLE;
SELECT pg_temp.ok('V1 abrir a ficha fica no log, uma vez a cada 10 minutos',
                  pg_temp.log(pg_temp.id('ficha'), 'ver', pg_temp.id('p1')) = 1,
                  pg_temp.log(pg_temp.id('ficha'), 'ver')::text);
SELECT pg_temp.ok('V2 abrir as fotos fica no log',
                  pg_temp.log(pg_temp.id('album'), 'ver', pg_temp.id('p1')) = 1);

SELECT pg_temp.como(pg_temp.id('v1'));
SELECT public.registrar_acesso_prontuario('ficha', ARRAY[pg_temp.id('ficha')]);
RESET ROLE;
SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT public.registrar_acesso_prontuario('termo', ARRAY[pg_temp.id('termo')]);
RESET ROLE;
SELECT pg_temp.ok('V3 quem é de outra clínica não grava acesso em nome dela',
                  pg_temp.log(pg_temp.id('ficha'), 'ver', pg_temp.id('v1')) = 0);
SELECT pg_temp.ok('V4 o cliente lendo o próprio termo não entra no log',
                  pg_temp.log(pg_temp.id('termo'), 'ver') = 0);

SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT;
BEGIN
    BEGIN
        PERFORM public.registrar_acesso_prontuario('agenda', ARRAY[pg_temp.id('ficha')]);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('V5 recurso desconhecido é recusado', v_err IS NOT NULL);
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- P. O log é só do banco: ninguém grava, muda ou apaga por fora
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE v_err TEXT; v_n INT;
BEGIN
    BEGIN
        INSERT INTO public.auditoria_acesso (clinica_id, cliente_id, usuario_id, recurso, recurso_id, acao)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), 'ficha', pg_temp.id('ficha'), 'ver');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('P1 nem o admin grava no log direto', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        DELETE FROM public.auditoria_acesso WHERE recurso_id = pg_temp.id('ficha');
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN v_err := 'nada apagado'; END IF;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('P2 nem o admin apaga o log', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        UPDATE public.auditoria_acesso SET usuario_id = NULL WHERE recurso_id = pg_temp.id('ficha');
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN v_err := 'nada alterado'; END IF;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('P3 nem o admin altera o log', v_err IS NOT NULL);

    SELECT count(*) INTO v_n FROM public.auditoria_acesso WHERE cliente_id = pg_temp.id('cli1');
    PERFORM pg_temp.ok('P4 o admin da clínica lê o log', v_n > 0, v_n::text);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_n INT; v_err TEXT;
BEGIN
    SELECT count(*) INTO v_n FROM public.auditoria_acesso;
    PERFORM pg_temp.ok('P5 profissional comum não lê o log', v_n = 0, v_n::text);
    BEGIN
        PERFORM * FROM public.listar_acessos_prontuario(pg_temp.id('c1'), pg_temp.id('cli1'));
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('P6 profissional comum não lista os acessos', v_err IS NOT NULL);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('cli1'));
SELECT pg_temp.ok('P7 o cliente vê quem acessou o prontuário dele', count(*) > 0, count(*)::text)
  FROM public.auditoria_acesso;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P8 a lista do admin traz o nome de quem acessou',
                  bool_or(usuario_nome IS NOT NULL AND recurso = 'ficha' AND acao = 'ver'), count(*)::text)
  FROM public.listar_acessos_prontuario(pg_temp.id('c1'), pg_temp.id('cli1'));
RESET ROLE;

-- Excluir também entra (o admin pode excluir ficha).
SELECT pg_temp.como(pg_temp.id('a1'));
DELETE FROM public.fichas_anamnese WHERE id = pg_temp.id('ficha');
RESET ROLE;
SELECT pg_temp.ok('P9 excluir a ficha fica no log e o histórico dela continua',
                  pg_temp.log(pg_temp.id('ficha'), 'excluir', pg_temp.id('a1')) = 1
                  AND pg_temp.log(pg_temp.id('ficha'), 'criar') = 1);

-- ---------------------------------------------------------------------------
-- R. Retenção
-- ---------------------------------------------------------------------------
INSERT INTO public.notificacoes (user_id, titulo, mensagem, is_lida, data_criacao)
VALUES (pg_temp.id('cli1'), 'lgpd-velha-lida', 'x', true, now() - interval '13 months'),
       (pg_temp.id('cli1'), 'lgpd-velha-nao-lida', 'x', false, now() - interval '13 months'),
       (pg_temp.id('cli1'), 'lgpd-nova-lida', 'x', true, now() - interval '1 month');
INSERT INTO public.lembretes_log (clinica_id, agendamento_id, telefone, mensagem, criado_em)
VALUES (pg_temp.id('c1'), pg_temp.id('ag'), '11955554301', 'Lembrete', now() - interval '13 months');
INSERT INTO public.asaas_webhook_eventos (evento_id, origem, evento, recebido_em)
VALUES ('lgpd-evt-velho', 'plataforma', 'PAYMENT_RECEIVED', now() - interval '13 months'),
       ('lgpd-evt-novo', 'plataforma', 'PAYMENT_RECEIVED', now() - interval '1 month');
INSERT INTO public.auditoria_acesso (clinica_id, cliente_id, usuario_id, recurso, recurso_id, acao, criado_em)
VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), 'ficha', pg_temp.id('ag'), 'ver',
        now() - interval '6 years');
SELECT public.limpar_dados_vencidos();
SELECT pg_temp.ok('R1 notificação lida há mais de 1 ano some; a não lida e a recente ficam',
                  string_agg(titulo, ',' ORDER BY titulo) = 'lgpd-nova-lida,lgpd-velha-nao-lida',
                  string_agg(titulo, ',' ORDER BY titulo))
  FROM public.notificacoes WHERE titulo LIKE 'lgpd-%';
SELECT pg_temp.ok('R1b lembrete de WhatsApp (telefone e texto) com mais de 1 ano some',
                  NOT EXISTS (SELECT 1 FROM public.lembretes_log WHERE agendamento_id = pg_temp.id('ag')));
SELECT pg_temp.ok('R1c evento de webhook com mais de 1 ano some, o recente fica',
                  NOT EXISTS (SELECT 1 FROM public.asaas_webhook_eventos WHERE evento_id = 'lgpd-evt-velho')
                  AND EXISTS (SELECT 1 FROM public.asaas_webhook_eventos WHERE evento_id = 'lgpd-evt-novo'));
SELECT pg_temp.ok('R2 log com mais de 5 anos some, o recente fica',
                  pg_temp.log(pg_temp.id('ag'), 'ver') = 0 AND pg_temp.log(pg_temp.id('termo'), 'criar') = 1);
SELECT pg_temp.ok('R3 o app não roda a limpeza',
                  NOT has_function_privilege('authenticated', 'public.limpar_dados_vencidos()', 'EXECUTE')
                  AND NOT has_function_privilege('anon', 'public.limpar_dados_vencidos()', 'EXECUTE'));
SELECT pg_temp.ok('R4 a limpeza está agendada todo dia',
                  EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'limpar_dados_vencidos'));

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
