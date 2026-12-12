-- ============================================================================
-- Segurança C29, C04, C08 e C02: identidade da conta
-- ----------------------------------------------------------------------------
-- C29: cliente trocava o próprio perfis.email ou telefone pelo de outra
--      pessoa (variação de maiúsculas passava pelo UNIQUE) e aparecia no
--      lugar dela na busca da equipe.
-- C04: atualizar_ultimo_login(id) reativava qualquer conta (ativo=true),
--      chamada até sem login.
-- C08: os cadastros por SQL comparavam e-mail com maiúsculas e minúsculas
--      diferentes, criando uma segunda conta para o mesmo e-mail.
-- C02: profissional inativado (perfis.ativo=false) seguia membro da clínica
--      no banco e lia os agendamentos dela pela API.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c29_c04_c08_c02_identidade.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.como_anon() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda um comando e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
CREATE FUNCTION pg_temp.perfil(p_id UUID) RETURNS public.perfis LANGUAGE sql STABLE AS $$
    SELECT * FROM public.perfis WHERE id = p_id;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; plano UUID;
    cli UUID := '00000000-0000-4000-a000-0000000029a1';
    vit UUID := '00000000-0000-4000-a000-0000000029a2';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.c29@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente C29"}'),
           ('00000000-0000-0000-0000-000000000000', vit, 'authenticated', 'authenticated',
            'vitima.c29@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Vitima C29"}');
    UPDATE public.perfis SET telefone = '(11) 95555-0291' WHERE id = cli;
    UPDATE public.perfis SET telefone = '11955550292' WHERE id = vit;

    INSERT INTO public.planos_assinatura (nome, preco_mensal, ativo, ordem)
    VALUES ('Plano C08', 1, true, 99) RETURNING id INTO plano;

    -- Agendamento de outro profissional, para ver o que o inativado enxerga.
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    SELECT c1, vit, pc.profissional_id, s.id, timestamptz '2033-05-02 09:00:00-03', 100, 'confirmado'
      FROM public.profissional_clinicas pc
      CROSS JOIN LATERAL (SELECT id FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1) s
     WHERE pc.clinica_id = c1 AND pc.ativo AND pc.profissional_id <> p1
     ORDER BY pc.papel = 'admin' LIMIT 1;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('cli', cli), ('vit', vit), ('plano', plano);
END $$;

-- ---------------------------------------------------------------------------
-- C29: e-mail e telefone de outra pessoa
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.chamar(format(
    'UPDATE public.perfis SET email = %L WHERE id = %L', 'VITIMA.C29@seguranca.test', pg_temp.id('cli')));
SELECT pg_temp.chamar(format(
    'UPDATE public.perfis SET telefone = %L WHERE id = %L', '(11) 95555-0292', pg_temp.id('cli')));
RESET ROLE;
SELECT pg_temp.ok('I1 cliente não troca o próprio e-mail direto no perfil (vai pelo login)',
                  (pg_temp.perfil(pg_temp.id('cli'))).email = 'cliente.c29@seguranca.test',
                  (pg_temp.perfil(pg_temp.id('cli'))).email);
SELECT pg_temp.ok('I2 cliente não usa o telefone de outra conta',
                  (pg_temp.perfil(pg_temp.id('cli'))).telefone = '(11) 95555-0291',
                  (pg_temp.perfil(pg_temp.id('cli'))).telefone);
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('I3 cliente troca para um telefone livre',
                  pg_temp.chamar(format('UPDATE public.perfis SET telefone = %L, nome_completo = %L WHERE id = %L',
                                        '11955550299', 'Cliente C29 Novo', pg_temp.id('cli'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('I4 telefone livre e nome gravados',
                  (pg_temp.perfil(pg_temp.id('cli'))).telefone = '11955550299'
                  AND (pg_temp.perfil(pg_temp.id('cli'))).nome_completo = 'Cliente C29 Novo');

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('I5 busca da equipe pelo e-mail da vítima acha a vítima',
                  (SELECT bool_and(b.id = pg_temp.id('vit')) AND count(*) = 1
                     FROM public.buscar_clientes(pg_temp.id('c1'), 'vitima.c29@seguranca.test') b));
RESET ROLE;

-- Troca de e-mail confirmada no login acompanha o perfil.
UPDATE auth.users SET email = 'novo.c29@seguranca.test' WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('I6 e-mail confirmado no login atualiza o perfil',
                  (pg_temp.perfil(pg_temp.id('cli'))).email = 'novo.c29@seguranca.test',
                  (pg_temp.perfil(pg_temp.id('cli'))).email);
SELECT pg_temp.ok('I7 dois perfis com o mesmo e-mail (maiúsculas diferentes) são recusados',
                  pg_temp.chamar(format('UPDATE public.perfis SET email = %L WHERE id = %L',
                                        'Vitima.C29@Seguranca.Test', pg_temp.id('cli'))) IS NOT NULL);

-- ---------------------------------------------------------------------------
-- C04: atualizar_ultimo_login
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('L1 anônimo não executa atualizar_ultimo_login',
                  NOT has_function_privilege('anon', 'public.atualizar_ultimo_login(uuid)', 'EXECUTE'));
UPDATE public.perfis SET ativo = false WHERE id = pg_temp.id('vit');
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.chamar(format('SELECT public.atualizar_ultimo_login(%L)', pg_temp.id('vit')));
RESET ROLE;
SELECT pg_temp.ok('L2 outra pessoa não reativa conta bloqueada', NOT (pg_temp.perfil(pg_temp.id('vit'))).ativo);
SELECT pg_temp.como(pg_temp.id('vit'));
SELECT pg_temp.chamar(format('SELECT public.atualizar_ultimo_login(%L)', pg_temp.id('vit')));
RESET ROLE;
SELECT pg_temp.ok('L3 a própria conta bloqueada não se reativa', NOT (pg_temp.perfil(pg_temp.id('vit'))).ativo);
UPDATE public.perfis SET ativo = true WHERE id = pg_temp.id('vit');

-- ---------------------------------------------------------------------------
-- C08: e-mail com maiúsculas diferentes nos cadastros por SQL
-- ---------------------------------------------------------------------------
-- Desde 04/12 (fase 1, item 1.2) só o servidor cadastra clínica, pela Edge
-- Function cadastrar-clinica. O teste chama como o servidor.
RESET ROLE;
SELECT pg_temp.ok('R1 cadastro de clínica com o e-mail de outra conta em maiúsculas é recusado',
                  pg_temp.chamar(format(
                    'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L, 14)',
                    'VITIMA.C29@SEGURANCA.TEST', 'Senha#C08x', 'Dono C08', 'Clinica C08', 'c08-caso',
                    pg_temp.id('plano'))) IS NOT NULL);
SELECT pg_temp.ok('R2 cadastro de clínica com e-mail novo passa',
                  pg_temp.chamar(format(
                    'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L, 14)',
                    '  Dono.C08@Seguranca.Test ', 'Senha#C08x', 'Dono C08', 'Clinica C08', 'c08-novo',
                    pg_temp.id('plano'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('R3 e-mail gravado em minúsculas e sem espaços (login e perfil)',
                  EXISTS (SELECT 1 FROM auth.users WHERE email = 'dono.c08@seguranca.test')
                  AND EXISTS (SELECT 1 FROM public.perfis WHERE email = 'dono.c08@seguranca.test'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('R4 equipe não cria cliente com o e-mail de outra conta em maiúsculas',
                  pg_temp.chamar(format(
                    'SELECT public.register_user_as_admin(%L, %L, %L, %L, %L)',
                    'Vitima.C29@Seguranca.TEST', 'Senha#C08x', 'Copia', 'cliente', pg_temp.id('c1'))) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.ok('R5 continua uma conta só para o e-mail da vítima',
                  (SELECT count(*) FROM auth.users WHERE lower(email) = 'vitima.c29@seguranca.test') = 1);

-- ---------------------------------------------------------------------------
-- C02: profissional inativado
-- ---------------------------------------------------------------------------
-- Desde a auditoria de 12/12 (V1), inativar é desligar o vínculo com a clínica.
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.profissional_clinicas SET ativo = false
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.ok('M0 admin inativou o profissional',
    NOT (SELECT ativo FROM public.profissional_clinicas
          WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1')));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M1 inativado não é mais membro da clínica', NOT public.is_clinic_member(pg_temp.id('c1')));
SELECT pg_temp.ok('M2 inativado não lê agendamentos de outros profissionais',
                  (SELECT count(*) FROM public.agendamentos
                    WHERE clinica_id = pg_temp.id('c1') AND profissional_id IS DISTINCT FROM pg_temp.id('p1')) = 0,
                  (SELECT count(*) FROM public.agendamentos
                    WHERE clinica_id = pg_temp.id('c1') AND profissional_id IS DISTINCT FROM pg_temp.id('p1'))::text);
SELECT pg_temp.ok('M3 inativado perde as permissões', NOT public.has_permissao(pg_temp.id('c1'), 'agenda'));
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('M4 admin ativo segue admin e vê a agenda',
                  public.is_clinic_admin(pg_temp.id('c1'))
                  AND (SELECT count(*) FROM public.agendamentos WHERE clinica_id = pg_temp.id('c1')) > 0);
RESET ROLE;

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
