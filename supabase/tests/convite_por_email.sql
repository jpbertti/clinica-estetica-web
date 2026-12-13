-- ============================================================================
-- Auditoria 12/12, V6 (decisão D3): convite por e-mail
-- ----------------------------------------------------------------------------
-- Conta criada no banco (pela clínica, no cadastro de clínica ou na
-- importação) nasce SEM o e-mail confirmado: o Auth não deixa entrar com senha
-- até a pessoa abrir o link do e-mail (teste com o Auth de verdade em
-- scripts/ci/testes-auth.mjs).
--   - A senha que a clínica digitaria não vale: a conta nasce com uma aleatória.
--   - Profissional ou admin adicionado pela clínica recebe o convite da equipe.
--   - A cliente cadastrada pela equipe recebe as boas-vindas da clínica (com o
--     link de criar a senha); a importação continua sem e-mail.
--   - O dono da clínica mantém a senha que escolheu.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/convite_por_email.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.sem_jwt() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.como_anon() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
-- Roda um comando e devolve o erro (NULL se passou).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;
-- Linhas que um SELECT count(*) devolve (-1 se deu erro).
CREATE FUNCTION pg_temp.contar(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
    EXECUTE p_sql INTO n;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END $$;
-- Linhas afetadas por um comando (-1 se deu erro).
CREATE FUNCTION pg_temp.linhas(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END $$;
GRANT ALL ON _res TO anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO anon;
GRANT SELECT ON _ctx TO anon;

-- Os e-mails saem por invoke_edge_function: aqui ela só anota o pedido.
CREATE TEMP TABLE _chamadas (n SERIAL, funcao TEXT, corpo JSONB);
GRANT ALL ON _chamadas TO authenticated, anon;
GRANT USAGE ON SEQUENCE _chamadas_n_seq TO authenticated, anon;
CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    INSERT INTO pg_temp._chamadas (funcao, corpo) VALUES (p_name, p_body) RETURNING n::bigint;
$$;
CREATE FUNCTION pg_temp.tarefas(p_usuario UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT COALESCE(string_agg(corpo->>'tarefa', ',' ORDER BY n), '')
      FROM _chamadas
     WHERE corpo->>'usuarioId' = p_usuario::text OR corpo->>'clienteId' = p_usuario::text;
$$;
CREATE FUNCTION pg_temp.confirmado(p_usuario UUID) RETURNS BOOLEAN LANGUAGE sql AS $$
    SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE id = p_usuario;
$$;
CREATE FUNCTION pg_temp.senha_vale(p_usuario UUID, p_senha TEXT) RETURNS BOOLEAN LANGUAGE sql AS $$
    SELECT encrypted_password = extensions.crypt(p_senha, encrypted_password) FROM auth.users WHERE id = p_usuario;
$$;

DO $$
DECLARE c1 UUID; a1 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;
    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1);
END $$;

-- ── Profissional adicionado pelo admin ─────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'prof', public.register_user_as_admin(
    'nova.prof@convite.test', 'SenhaQueAClinicaSabe1', 'Nova Profissional', 'profissional', pg_temp.id('c1'), 'profissional');
INSERT INTO _ctx SELECT 'cli', public.cadastrar_cliente_clinica(
    pg_temp.id('c1'), 'nova.cliente@convite.test', 'SenhaQueAClinicaSabe1', 'Nova Cliente', '11955550101');
INSERT INTO _ctx SELECT 'semEmail', public.cadastrar_cliente_clinica(
    pg_temp.id('c1'), '', 'SenhaQueAClinicaSabe1', 'Cliente Sem Email', '11955550102');
RESET ROLE;
SELECT pg_temp.sem_jwt();

SELECT pg_temp.ok('D1 profissional criado pela clínica nasce sem o e-mail confirmado',
    NOT pg_temp.confirmado(pg_temp.id('prof')));
SELECT pg_temp.ok('D2 a senha que a clínica digitou não vale',
    NOT pg_temp.senha_vale(pg_temp.id('prof'), 'SenhaQueAClinicaSabe1'));
SELECT pg_temp.ok('D3 sai o convite da equipe, com a clínica e a pessoa',
    EXISTS (SELECT 1 FROM _chamadas WHERE funcao = 'send-email' AND corpo->>'tarefa' = 'convite_equipe'
              AND corpo->>'clinicaId' = pg_temp.id('c1')::text AND corpo->>'usuarioId' = pg_temp.id('prof')::text),
    pg_temp.tarefas(pg_temp.id('prof')));
SELECT pg_temp.ok('D4 a conta fica marcada como criada pelo servidor (sem boas-vindas do Lembrê ao confirmar)',
    (SELECT raw_app_meta_data->>'origem' FROM auth.users WHERE id = pg_temp.id('prof')) = 'servidor');

-- ── Cliente cadastrada pela equipe ─────────────────────────────────────────
SELECT pg_temp.ok('D5 cliente cadastrada pela equipe nasce sem o e-mail confirmado e sem a senha da equipe',
    NOT pg_temp.confirmado(pg_temp.id('cli')) AND NOT pg_temp.senha_vale(pg_temp.id('cli'), 'SenhaQueAClinicaSabe1'));
SELECT pg_temp.ok('D6 a cliente recebe as boas-vindas da clínica, não o convite da equipe',
    pg_temp.tarefas(pg_temp.id('cli')) = 'boas_vindas_cliente', pg_temp.tarefas(pg_temp.id('cli')));
SELECT pg_temp.ok('D7 cliente sem e-mail: nasce sem confirmação e sem convite da equipe (o envio pula o @importado.invalid)',
    NOT pg_temp.confirmado(pg_temp.id('semEmail')) AND position('convite_equipe' IN pg_temp.tarefas(pg_temp.id('semEmail'))) = 0,
    pg_temp.tarefas(pg_temp.id('semEmail')));

-- ── Importação ─────────────────────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT count(*) FROM public.importar_clientes(pg_temp.id('c1'),
    '[{"linha": 2, "nome": "Importada Convite", "email": "importada@convite.test", "telefone": "11955550103"}]');
RESET ROLE;
SELECT pg_temp.sem_jwt();
INSERT INTO _ctx SELECT 'imp', id FROM auth.users WHERE email = 'importada@convite.test';
SELECT pg_temp.ok('D8 importada nasce sem o e-mail confirmado e sem e-mail enviado',
    pg_temp.id('imp') IS NOT NULL AND NOT pg_temp.confirmado(pg_temp.id('imp')) AND pg_temp.tarefas(pg_temp.id('imp')) = '',
    pg_temp.tarefas(pg_temp.id('imp')));

-- ── Dono da clínica (cadastro de clínica) ──────────────────────────────────
INSERT INTO _ctx SELECT 'dono', (public.register_clinic_owner(
    'dono@convite.test', 'SenhaDoDono123', 'Dono Convite', NULL, 'Clínica Convite', 'clinica-convite',
    NULL, NULL, NULL, (SELECT id FROM public.planos_assinatura WHERE ativo LIMIT 1)) ->> 'user_id')::uuid;
SELECT pg_temp.ok('D9 dono da clínica nasce sem o e-mail confirmado',
    NOT pg_temp.confirmado(pg_temp.id('dono')));
SELECT pg_temp.ok('D10 o dono mantém a senha que escolheu',
    pg_temp.senha_vale(pg_temp.id('dono'), 'SenhaDoDono123'));
SELECT pg_temp.ok('D11 o banco não manda convite ao dono (a confirmação sai pela cadastrar-clinica)',
    pg_temp.tarefas(pg_temp.id('dono')) = '', pg_temp.tarefas(pg_temp.id('dono')));

-- ── Boas-vindas do Lembrê ──────────────────────────────────────────────────
SELECT pg_temp.ok('D12 boas-vindas do Lembrê conferem a origem da conta (as criadas pelo servidor ficam de fora)',
    position('''origem''' IN pg_get_functiondef('public.fn_email_boas_vindas_conta()'::regprocedure)) > 0
    AND position('''servidor''' IN pg_get_functiondef('public.fn_email_boas_vindas_conta()'::regprocedure)) > 0);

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
