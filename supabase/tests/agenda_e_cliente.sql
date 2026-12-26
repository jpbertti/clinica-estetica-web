-- ============================================================================
-- Testes: T-26 (motivo do cancelamento), T-27 (dia que ainda não chegou) e
-- T-30 (a clínica corrige os dados da cliente).
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/agenda_e_cliente.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON _ctx TO PUBLIC;

CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda como a pessoa logada no app e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.como(p_quem TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v_erro TEXT;
BEGIN
    PERFORM set_config('request.jwt.claims',
        jsonb_build_object('sub', pg_temp.id(p_quem), 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_erro := SQLERRM;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v_erro;
END;
$$;
CREATE FUNCTION pg_temp.agendar(p_k TEXT, p_cli TEXT, p_quando TIMESTAMPTZ) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
    VALUES (pg_temp.id('c1'), pg_temp.id(p_cli), pg_temp.id('p1'), pg_temp.id('s1'), p_quando,
            LEAST(now(), p_quando), 100, 'confirmado')
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_k, v);
END;
$$;
CREATE FUNCTION pg_temp.pessoa(p_k TEXT, p_email TEXT, p_tel TEXT, p_entrou BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v UUID := gen_random_uuid();
BEGIN
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            created_at, updated_at, raw_app_meta_data, raw_user_meta_data, last_sign_in_at, recovery_token)
    VALUES ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', p_email, '', now(),
            now(), now(), '{}', jsonb_build_object('full_name', p_k), CASE WHEN p_entrou THEN now() END, 'link-antigo-' || p_k);
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo) VALUES (v, p_k, p_email, p_tel, 'cliente')
    ON CONFLICT (id) DO UPDATE SET nome_completo = EXCLUDED.nome_completo, telefone = EXCLUDED.telefone;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (pg_temp.id('c1'), v, 'cadastro_clinica') ON CONFLICT DO NOTHING;
    INSERT INTO _ctx VALUES (p_k, v);
END;
$$;

DO $$
DECLARE v_meio TIMESTAMPTZ := (public.fn_hoje_sp() + time '12:00') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
    INSERT INTO _ctx SELECT 'c1', id FROM public.clinicas WHERE slug = 'bella-estetica';
    INSERT INTO _ctx SELECT 'c2', id FROM public.clinicas WHERE slug <> 'bella-estetica' ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 'adm', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c1') AND papel = 'admin' AND ativo LIMIT 1;
    INSERT INTO _ctx SELECT 'adm2', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c2') AND papel = 'admin' AND ativo LIMIT 1;
    INSERT INTO _ctx SELECT 'p1', profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = pg_temp.id('c1') AND papel = 'profissional' AND ativo ORDER BY 2 LIMIT 1;
    INSERT INTO _ctx SELECT 's1', id FROM public.servicos WHERE clinica_id = pg_temp.id('c1') AND ativo ORDER BY nome LIMIT 1;
    IF (SELECT count(*) FROM _ctx) <> 6 THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;

    PERFORM pg_temp.pessoa('nunca_entrou', 'errado@agenda.test', '11955550061', false);
    PERFORM pg_temp.pessoa('usa_o_app', 'usa@agenda.test', '11955550062', true);
    PERFORM pg_temp.pessoa('duas_clinicas', 'duas@agenda.test', '11955550063', false);
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (pg_temp.id('c2'), pg_temp.id('duas_clinicas'), 'cadastro_clinica');

    DELETE FROM public.agendamentos WHERE profissional_id = pg_temp.id('p1')
        AND data_hora > v_meio - interval '1 day' AND pacote_contratado_id IS NULL;
    PERFORM pg_temp.agendar('ag_futuro', 'usa_o_app', v_meio + interval '10 days');
    PERFORM pg_temp.agendar('ag_futuro2', 'usa_o_app', v_meio + interval '11 days');
    -- Hoje, ainda por vir ou já passado: nos dois casos o dia chegou.
    PERFORM pg_temp.agendar('ag_hoje', 'usa_o_app', (public.fn_hoje_sp() + time '23:59') AT TIME ZONE 'America/Sao_Paulo');
END $$;

-- T-27 -----------------------------------------------------------------------
SELECT pg_temp.ok('concluir atendimento futuro: recusa',
    pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L WHERE id = %L', 'concluido', pg_temp.id('ag_futuro')))
        = public.msg('agendamento.dia_nao_chegou'));
SELECT pg_temp.ok('falta em atendimento futuro: recusa',
    pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L WHERE id = %L', 'no_show', pg_temp.id('ag_futuro')))
        = public.msg('agendamento.dia_nao_chegou'));
SELECT pg_temp.ok('o atendimento futuro segue confirmado',
    (SELECT status = 'confirmado' FROM public.agendamentos WHERE id = pg_temp.id('ag_futuro')));
SELECT pg_temp.ok('concluir o de hoje: aceita', pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L WHERE id = %L', 'concluido', pg_temp.id('ag_hoje'))) IS NULL);
SELECT pg_temp.ok('concluir o de hoje: aceita (gravado)',
    (SELECT status = 'concluido' FROM public.agendamentos WHERE id = pg_temp.id('ag_hoje')));
SELECT pg_temp.ok('concluído não vai para um dia que não chegou',
    pg_temp.como('adm', format('UPDATE public.agendamentos SET data_hora = data_hora + interval %L WHERE id = %L', '3 days', pg_temp.id('ag_hoje')))
        = public.msg('agendamento.dia_nao_chegou'));

-- T-26 -----------------------------------------------------------------------
SELECT pg_temp.ok('a equipe não escreve o motivo da cliente', pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L, motivo_cancelamento = %L WHERE id = %L', 'cancelado', 'inventado', pg_temp.id('ag_futuro2'))) IS NULL);
SELECT pg_temp.ok('a equipe não escreve o motivo da cliente (gravado)',
    (SELECT status = 'cancelado' AND motivo_cancelamento IS NULL FROM public.agendamentos WHERE id = pg_temp.id('ag_futuro2')));
SELECT pg_temp.ok('a cliente cancela com motivo', pg_temp.como('usa_o_app', format('SELECT public.cliente_cancelar_agendamento(%L, %L)', pg_temp.id('ag_futuro'), '  Problema de saúde  ')) IS NULL);
SELECT pg_temp.ok('a cliente cancela com motivo (gravado)',
    (SELECT status = 'cancelado' AND motivo_cancelamento = 'Problema de saúde' FROM public.agendamentos WHERE id = pg_temp.id('ag_futuro')));
SELECT pg_temp.ok('o aviso da clínica diz que há motivo, sem o texto dele',
    EXISTS (SELECT 1 FROM public.notificacoes WHERE metadata ->> 'agendamentoId' = pg_temp.id('ag_futuro')::text
             AND mensagem LIKE '%O motivo está no agendamento.%' AND mensagem NOT LIKE '%saúde%'));
SELECT pg_temp.ok('reaberto, o motivo sai', pg_temp.como('adm', format('UPDATE public.agendamentos SET status = %L WHERE id = %L', 'confirmado', pg_temp.id('ag_futuro'))) IS NULL);
SELECT pg_temp.ok('reaberto, o motivo sai (gravado)',
    (SELECT motivo_cancelamento IS NULL FROM public.agendamentos WHERE id = pg_temp.id('ag_futuro')));
SELECT pg_temp.ok('o app antigo, sem o motivo, continua cancelando',
    pg_temp.como('usa_o_app', format('SELECT public.cliente_cancelar_agendamento(p_agendamento => %L)', pg_temp.id('ag_futuro'))) IS NULL);

-- T-30 -----------------------------------------------------------------------
CREATE FUNCTION pg_temp.editar(p_quem TEXT, p_cli TEXT, p_nome TEXT, p_tel TEXT, p_email TEXT DEFAULT NULL, p_clinica TEXT DEFAULT 'c1')
RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_quem, format('SELECT public.editar_cliente(%L, %L, %L, %L, %L)',
        pg_temp.id(p_clinica), pg_temp.id(p_cli), p_nome, p_tel, p_email));
$$;
SELECT pg_temp.ok('nunca entrou: a clínica corrige nome, telefone e e-mail', pg_temp.editar('adm', 'nunca_entrou', '  Ana   Certa ', '11955550071', 'Certo@Agenda.test') IS NULL);
SELECT pg_temp.ok('nunca entrou: a clínica corrige nome, telefone e e-mail (gravado)',
    (SELECT nome_completo = 'Ana Certa' AND telefone = '11955550071' AND email = 'certo@agenda.test'
           FROM public.perfis WHERE id = pg_temp.id('nunca_entrou')));
SELECT pg_temp.ok('o login acompanha o e-mail, e o link mandado para o errado deixa de valer',
    (SELECT email = 'certo@agenda.test' AND recovery_token = '' FROM auth.users WHERE id = pg_temp.id('nunca_entrou')));
SELECT pg_temp.ok('a profissional da clínica também corrige',
    pg_temp.editar('p1', 'nunca_entrou', 'Ana Certa', '11955550072') IS NULL);
SELECT pg_temp.ok('já usa o app: corrige o telefone e ela é avisada', pg_temp.editar('adm', 'usa_o_app', 'usa_o_app', '11955550073') IS NULL);
SELECT pg_temp.ok('já usa o app: corrige o telefone e ela é avisada (gravado)',
    EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('usa_o_app') AND titulo = 'Seus dados foram corrigidos'));
SELECT pg_temp.ok('já usa o app: o e-mail é o login dela, a clínica não troca', pg_temp.editar('adm', 'usa_o_app', 'usa_o_app', '11955550073', 'golpe@agenda.test') = public.msg('editar_cliente.email_so_ela'));
SELECT pg_temp.ok('já usa o app: o e-mail é o login dela, a clínica não troca (gravado)',
    (SELECT email = 'usa@agenda.test' FROM auth.users WHERE id = pg_temp.id('usa_o_app')));
SELECT pg_temp.ok('cliente de duas clínicas: nenhuma das duas troca os dados',
    pg_temp.editar('adm', 'duas_clinicas', 'Outra', '11955550074') = public.msg('editar_cliente.so_ela'));
SELECT pg_temp.ok('admin de outra clínica não edita',
    pg_temp.editar('adm2', 'nunca_entrou', 'Outra', '11955550075') = public.msg('editar_cliente.sem_permissao')
    AND pg_temp.editar('adm2', 'nunca_entrou', 'Outra', '11955550075', NULL, 'c2') = public.msg('editar_cliente.sem_permissao'));
SELECT pg_temp.ok('a cliente não edita outra cliente',
    pg_temp.editar('usa_o_app', 'nunca_entrou', 'Outra', '11955550075') = public.msg('editar_cliente.sem_permissao'));
SELECT pg_temp.ok('telefone de outra pessoa, curto ou apagado: recusa',
    pg_temp.editar('adm', 'nunca_entrou', 'Ana Certa', '11955550073') = public.msg('perfil.telefone_em_uso')
    AND pg_temp.editar('adm', 'nunca_entrou', 'Ana Certa', '1195') = public.msg('editar_cliente.telefone_invalido')
    AND pg_temp.editar('adm', 'nunca_entrou', 'Ana Certa', '') = public.msg('editar_cliente.telefone_invalido'));
SELECT pg_temp.ok('e-mail de outra pessoa e nome vazio: recusa',
    pg_temp.editar('adm', 'nunca_entrou', 'Ana Certa', '11955550072', 'usa@agenda.test') = public.msg('editar_cliente.email_em_uso')
    AND pg_temp.editar('adm', 'nunca_entrou', '  ', '11955550072') = public.msg('editar_cliente.nome_invalido'));

-- Resultado (o erro desfaz tudo)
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
