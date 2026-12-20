-- ============================================================================
-- Item 12.3, PR A: aniversariantes
-- ----------------------------------------------------------------------------
-- As datas (29/02, virada do ano, texto da data), quem muda a data de
-- nascimento (a própria pessoa, a equipe só quando vazia), a anamnese, o
-- cadastro e a importação, a lista, os parabéns (cupom uma vez por ano, só
-- da cliente; WhatsApp repete, app uma vez; quem não recebe; sem presente;
-- presente em reais), quem lê a configuração e o limite diário de e-mails.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/aniversariantes.sql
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

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, t TEXT, j JSONB, i INT);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

CREATE TEMP TABLE _imp (linha INT, resultado TEXT, motivo TEXT, cliente_id UUID);
GRANT ALL ON _imp TO authenticated, anon;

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
-- As mensagens esperadas, lidas pelo dono (o papel authenticated não lê a tabela).
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema WHERE codigo LIKE 'aniver.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
-- Manda os parabéns na clínica c1 e guarda o retorno (ou o erro) em _ret.
CREATE FUNCTION pg_temp.enviar(p_k TEXT, p_cli TEXT, p_canal TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO _ret (k, j) VALUES (p_k, public.enviar_parabens(pg_temp.id('c1'), pg_temp.id(p_cli), p_canal));
EXCEPTION WHEN OTHERS THEN
    INSERT INTO _ret (k, t) VALUES (p_k, SQLERRM);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.enviar(TEXT, TEXT, TEXT) TO authenticated, anon;
-- Importa as linhas na clínica c1 e guarda o resultado em _imp.
CREATE FUNCTION pg_temp.importar(p_linhas JSONB) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM _imp;
    INSERT INTO _imp SELECT * FROM public.importar_clientes(pg_temp.id('c1'), p_linhas);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.importar(JSONB) TO authenticated, anon;
-- Quem nasceu há p_anos anos, com aniversário daqui a p_dias dias.
CREATE FUNCTION pg_temp.nasc(p_anos INT, p_dias INT) RETURNS DATE LANGUAGE sql STABLE AS $$
    SELECT ((public.fn_hoje_sp() + p_dias) - make_interval(years => p_anos))::date;
$$;
CREATE FUNCTION pg_temp.data(p_cli TEXT) RETURNS DATE LANGUAGE sql STABLE AS $$
    SELECT data_nascimento FROM public.perfis WHERE id = pg_temp.id(p_cli);
$$;
CREATE FUNCTION pg_temp.emails(p_envio TEXT) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    SELECT count(*) FROM _chamadas
     WHERE funcao = 'send-email' AND corpo->>'tarefa' = 'parabens_cliente' AND corpo->>'envioId' = p_envio;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; outra UUID; p1 UUID; a1 UUID;
    r RECORD;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO outra FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR outra IS NULL OR p1 IS NULL OR a1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);
    -- p1 começa sem nenhuma permissão (nem clientes).
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb
     WHERE clinica_id = c1 AND profissional_id = p1;
    UPDATE public.perfis SET data_nascimento = NULL WHERE id = p1;
    INSERT INTO _ctx VALUES ('c1', c1), ('outra', outra), ('p1', p1), ('a1', a1);

    -- k, nome, e-mail, nascimento, clínica, recebe
    FOR r IN SELECT * FROM (VALUES
        ('cliA', 'Ângela Aniversário Teste', 'angela.aniver@exemplo.com',   pg_temp.nasc(30, 0),   'c1', true),
        ('cliB', 'Bruna Semana Teste',       'bruna.aniver@exemplo.com',    pg_temp.nasc(41, 5),   'c1', true),
        ('cliC', 'Carla Sem Data Teste',     'carla.aniver@exemplo.com',    NULL::date,            'c1', true),
        ('cliE', 'Elisa Importada Teste',    'sem-email.aniver12345@importado.invalid', pg_temp.nasc(25, 3), 'c1', true),
        ('cliF', 'Fabiana Nao Recebe Teste', 'fabiana.aniver@exemplo.com',  pg_temp.nasc(50, 1),   'c1', false),
        ('cliG', 'Gisele Longe Teste',       'gisele.aniver@exemplo.com',   pg_temp.nasc(33, 100), 'c1', true),
        ('cliH', 'Helena Anamnese Teste',    'helena.aniver@exemplo.com',   NULL::date,            'c1', true),
        ('cliJ', 'Joana Planilha Teste',     'joana.aniver@exemplo.com',    NULL::date,            'c1', true),
        ('cliK', 'Karen Sem Data Teste',     'karen.aniver@exemplo.com',    NULL::date,            'c1', true),
        ('cliL', 'Luana Reais Teste',        'luana.aniver@exemplo.com',    pg_temp.nasc(28, 2),   'c1', true),
        ('cliM', 'Marta Limite Teste',       'marta.aniver@exemplo.com',    pg_temp.nasc(36, 4),   'c1', true),
        ('cliN', 'Nina Limite Teste',        'nina.aniver@exemplo.com',     pg_temp.nasc(37, 6),   'c1', true),
        ('cliP', 'Paula Passou Teste',       'paula.aniver@exemplo.com',    pg_temp.nasc(45, -20), 'c1', true),
        ('cliO', 'Olga Outra Clinica Teste', 'olga.aniver@exemplo.com',     pg_temp.nasc(40, 0),   'outra', true)
    ) v(k, nome, email, nasc, clin, recebe) LOOP
        INSERT INTO _ctx VALUES (r.k, gen_random_uuid());
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                                email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
        VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.id(r.k), 'authenticated', 'authenticated',
                r.email, '', now(), now(), now(), '{}', json_build_object('full_name', r.nome)::jsonb);
        INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, data_nascimento)
        VALUES (pg_temp.id(r.k), r.nome, r.email, NULL, 'cliente', r.nasc)
        ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', nome_completo = EXCLUDED.nome_completo,
                                       email = EXCLUDED.email, data_nascimento = EXCLUDED.data_nascimento;
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem, recebe_retorno)
        VALUES (CASE WHEN r.clin = 'c1' THEN c1 ELSE outra END, pg_temp.id(r.k), 'proprio', r.recebe)
        ON CONFLICT DO NOTHING;
    END LOOP;
    UPDATE public.perfis SET telefone = '11955551230' WHERE id = pg_temp.id('cliJ');
END $$;

-- ---------------------------------------------------------------------------
-- N. As datas
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('N1 29/02 vira 28/02 em ano que não é bissexto',
    public.fn_aniversario_em(DATE '2000-02-29', 2027) = DATE '2027-02-28'
    AND public.fn_aniversario_em(DATE '2000-02-29', 2028) = DATE '2028-02-29');
SELECT pg_temp.ok('N2 na virada do ano, o próximo aniversário é no ano seguinte',
    public.fn_proximo_aniversario(DATE '1990-01-02', DATE '2026-12-28') = DATE '2027-01-02'
    AND public.fn_proximo_aniversario(DATE '1990-12-28', DATE '2026-12-28') = DATE '2026-12-28');
SELECT pg_temp.ok('N3 texto da data: AAAA-MM-DD e DD/MM/AAAA valem',
    public.fn_nascimento_de_texto('1990-05-10') = DATE '1990-05-10'
    AND public.fn_nascimento_de_texto(' 10/05/1990 ') = DATE '1990-05-10');
SELECT pg_temp.ok('N4 texto da data: dia que não existe, antes de 1900, futuro e lixo não valem',
    public.fn_nascimento_de_texto('31/02/1990') IS NULL
    AND public.fn_nascimento_de_texto('1899-12-31') IS NULL
    AND public.fn_nascimento_de_texto(to_char(public.fn_hoje_sp() + 1, 'YYYY-MM-DD')) IS NULL
    AND public.fn_nascimento_de_texto('ontem') IS NULL
    AND public.fn_nascimento_de_texto(NULL) IS NULL);
SELECT pg_temp.ok('N5 data no futuro é recusada no perfil',
    pg_temp.erro(format('UPDATE public.perfis SET data_nascimento = public.fn_hoje_sp() + 1 WHERE id = %L',
                        pg_temp.id('cliK'))) = pg_temp.texto('aniver.data_invalida'));
SELECT pg_temp.ok('N6 data antes de 1900 é recusada no perfil',
    pg_temp.erro(format($q$UPDATE public.perfis SET data_nascimento = '1899-12-31' WHERE id = %L$q$,
                        pg_temp.id('cliK'))) LIKE '%chk_perfis_data_nascimento%');

-- ---------------------------------------------------------------------------
-- G. Quem muda a data
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cliK'));
SELECT pg_temp.ok('G1 a própria cliente muda a data',
    pg_temp.erro(format($q$UPDATE public.perfis SET data_nascimento = '1991-03-04' WHERE id = %L$q$,
                        pg_temp.id('cliK'))) IS NULL);
SELECT pg_temp.ok('G2 a cliente lê a própria data',
    (SELECT data_nascimento FROM public.perfis WHERE id = pg_temp.id('cliK')) = DATE '1991-03-04');
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('G3 o admin edita o perfil da profissional sem erro',
    pg_temp.erro(format($q$UPDATE public.perfis SET data_nascimento = '1980-01-01' WHERE id = %L$q$,
                        pg_temp.id('p1'))) IS NULL);
RESET ROLE;
SELECT pg_temp.ok('G4 ... mas a data de outra pessoa não muda pelo app', pg_temp.data('p1') IS NULL);
UPDATE public.perfis SET data_nascimento = NULL WHERE id = pg_temp.id('cliK');

-- ---------------------------------------------------------------------------
-- P. A equipe preenche quando está vazia
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ret (k, i) VALUES ('sem_data_antes', public.aniversariantes_sem_data(pg_temp.id('c1')));
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('P1 profissional da clínica (sem permissão nenhuma) preenche a data vazia',
    pg_temp.erro(format('SELECT public.preencher_nascimento_cliente(%L, %L, %L)',
                        pg_temp.id('c1'), pg_temp.id('cliC'), pg_temp.nasc(29, -150))) IS NULL);
SELECT pg_temp.ok('P2 a mesma data de novo não dá erro',
    pg_temp.erro(format('SELECT public.preencher_nascimento_cliente(%L, %L, %L)',
                        pg_temp.id('c1'), pg_temp.id('cliC'), pg_temp.nasc(29, -150))) IS NULL);
SELECT pg_temp.ok('P3 outra data, com a data já salva, é recusada',
    pg_temp.erro(format($q$SELECT public.preencher_nascimento_cliente(%L, %L, '1970-01-01')$q$,
                        pg_temp.id('c1'), pg_temp.id('cliC'))) = pg_temp.texto('aniver.ja_tem_data'));
SELECT pg_temp.ok('P4 data no futuro é recusada',
    pg_temp.erro(format('SELECT public.preencher_nascimento_cliente(%L, %L, public.fn_hoje_sp() + 1)',
                        pg_temp.id('c1'), pg_temp.id('cliK'))) = pg_temp.texto('aniver.data_invalida'));
SELECT pg_temp.ok('P5 cliente de outra clínica é recusada',
    pg_temp.erro(format($q$SELECT public.preencher_nascimento_cliente(%L, %L, '1970-01-01')$q$,
                        pg_temp.id('c1'), pg_temp.id('cliO'))) = pg_temp.texto('aniver.cliente_invalida'));
SELECT pg_temp.como(pg_temp.id('cliA'));
SELECT pg_temp.ok('P6 quem não é da equipe não preenche',
    pg_temp.erro(format($q$SELECT public.preencher_nascimento_cliente(%L, %L, '1970-01-01')$q$,
                        pg_temp.id('c1'), pg_temp.id('cliK'))) = pg_temp.texto('aniver.sem_permissao'));
RESET ROLE;
SELECT pg_temp.ok('P7 a data preenchida ficou no perfil', pg_temp.data('cliC') = pg_temp.nasc(29, -150));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P8 a conta de quem está sem data caiu um',
    public.aniversariantes_sem_data(pg_temp.id('c1')) = (SELECT i FROM _ret WHERE k = 'sem_data_antes') - 1);

-- ---------------------------------------------------------------------------
-- A. Anamnese, cadastro e importação
-- ---------------------------------------------------------------------------
RESET ROLE;
INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, respostas_cliente)
VALUES (pg_temp.id('c1'), pg_temp.id('cliH'), 'facial', '{"data_nascimento":"1985-03-04"}');
SELECT pg_temp.ok('A1 a anamnese com a data preenche o perfil vazio', pg_temp.data('cliH') = DATE '1985-03-04');
UPDATE public.fichas_anamnese SET respostas_cliente = '{"data_nascimento":"1986-07-08"}'
 WHERE cliente_id = pg_temp.id('cliH');
SELECT pg_temp.ok('A2 ... e não troca a data que já existe', pg_temp.data('cliH') = DATE '1985-03-04');
INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, respostas_cliente)
VALUES (pg_temp.id('c1'), pg_temp.id('cliK'), 'facial', '{"data_nascimento":"31/02/1990"}');
SELECT pg_temp.ok('A3 data inválida na anamnese não grava nada', pg_temp.data('cliK') IS NULL);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                        email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
VALUES ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000123a1', 'authenticated',
        'authenticated', 'signup.aniver@exemplo.com', '', now(), now(), now(), '{}',
        '{"full_name":"Sara Signup Teste","data_nascimento":"1992-07-08"}'),
       ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000123a2', 'authenticated',
        'authenticated', 'signup2.aniver@exemplo.com', '', now(), now(), now(), '{}',
        '{"full_name":"Tais Signup Teste","data_nascimento":"2999-01-01"}');
SELECT pg_temp.ok('A4 o cadastro guarda a data informada',
    (SELECT data_nascimento FROM public.perfis WHERE id = '00000000-0000-4000-a000-0000000123a1') = DATE '1992-07-08');
SELECT pg_temp.ok('A5 data inválida no cadastro: a conta nasce, sem a data',
    EXISTS (SELECT 1 FROM public.perfis WHERE id = '00000000-0000-4000-a000-0000000123a2' AND data_nascimento IS NULL));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('A6 importação roda',
    pg_temp.importar('[{"linha":2,"nome":"Vera Planilha Teste","email":"vera.aniver@exemplo.com","nascimento":"10/05/1990"},
                       {"linha":3,"nome":"Wanda Planilha Teste","email":"wanda.aniver@exemplo.com","nascimento":"31/02/1990"},
                       {"linha":4,"nome":"Joana Planilha Teste","telefone":"11955551230","nascimento":"1993-09-10"}]') IS NULL);
RESET ROLE;
SELECT pg_temp.ok('A7 cliente nova da planilha nasce com a data',
    (SELECT p.data_nascimento FROM _imp i JOIN public.perfis p ON p.id = i.cliente_id
      WHERE i.linha = 2 AND i.resultado = 'criado') = DATE '1990-05-10');
SELECT pg_temp.ok('A8 data que não existe na planilha é recusada com o motivo',
    (SELECT resultado = 'erro' AND motivo = 'Data de nascimento inválida: use DD/MM/AAAA.' FROM _imp WHERE linha = 3),
    (SELECT resultado || ' / ' || COALESCE(motivo, '') FROM _imp WHERE linha = 3));
SELECT pg_temp.ok('A9 quem já é cliente ganha a data, se não tinha',
    (SELECT resultado FROM _imp WHERE linha = 4) = 'ja_cliente' AND pg_temp.data('cliJ') = DATE '1993-09-10');

-- ---------------------------------------------------------------------------
-- L. A lista
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('L1 sem a permissão clientes, não vê a lista',
    pg_temp.erro(format('SELECT * FROM public.aniversariantes(%L, public.fn_hoje_sp(), public.fn_hoje_sp() + 7)',
                        pg_temp.id('c1'))) = pg_temp.texto('aniver.sem_permissao'));
SELECT pg_temp.ok('L2 ... nem a conta de quem está sem data',
    pg_temp.erro(format('SELECT public.aniversariantes_sem_data(%L)', pg_temp.id('c1'))) = pg_temp.texto('aniver.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('L3 período acima de 62 dias é recusado',
    pg_temp.erro(format('SELECT * FROM public.aniversariantes(%L, public.fn_hoje_sp(), public.fn_hoje_sp() + 63)',
                        pg_temp.id('c1'))) = pg_temp.texto('aniver.periodo_invalido'));
SELECT pg_temp.ok('L4 fim antes do início é recusado',
    pg_temp.erro(format('SELECT * FROM public.aniversariantes(%L, public.fn_hoje_sp(), public.fn_hoje_sp() - 1)',
                        pg_temp.id('c1'))) = pg_temp.texto('aniver.periodo_invalido'));
CREATE TEMP TABLE _lista AS
SELECT * FROM public.aniversariantes(pg_temp.id('c1'), public.fn_hoje_sp(), public.fn_hoje_sp() + 30);
SELECT pg_temp.ok('L5 hoje: Ângela, com a idade que completa',
    (SELECT aniversario = public.fn_hoje_sp() AND idade = 30 AND tem_email AND recebe_app
       FROM _lista WHERE cliente_id = pg_temp.id('cliA')));
SELECT pg_temp.ok('L6 em 5 dias: Bruna, 41 anos',
    (SELECT aniversario = public.fn_hoje_sp() + 5 AND idade = 41 FROM _lista WHERE cliente_id = pg_temp.id('cliB')));
SELECT pg_temp.ok('L7 a conta da importação aparece sem e-mail; quem não recebe aparece sem o app',
    (SELECT NOT tem_email FROM _lista WHERE cliente_id = pg_temp.id('cliE'))
    AND (SELECT NOT recebe_app FROM _lista WHERE cliente_id = pg_temp.id('cliF')));
SELECT pg_temp.ok('L8 fora do período, sem data e de outra clínica não aparecem',
    NOT EXISTS (SELECT 1 FROM _lista WHERE cliente_id IN (pg_temp.id('cliG'), pg_temp.id('cliK'), pg_temp.id('cliO'),
                                                          pg_temp.id('cliP'))));

-- ---------------------------------------------------------------------------
-- E. Os parabéns
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.enviar('e1', 'cliA', 'whatsapp');
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('e2', 'cliA', 'sms');
SELECT pg_temp.enviar('e3', 'cliK', 'whatsapp');
SELECT pg_temp.enviar('e4', 'cliG', 'whatsapp');
SELECT pg_temp.enviar('e5', 'cliO', 'whatsapp');
SELECT pg_temp.ok('E1 sem a permissão clientes não envia', (SELECT t FROM _ret WHERE k = 'e1') = pg_temp.texto('aniver.sem_permissao'));
SELECT pg_temp.ok('E2 canal desconhecido', (SELECT t FROM _ret WHERE k = 'e2') = pg_temp.texto('aniver.canal_invalido'));
SELECT pg_temp.ok('E3 cliente sem data', (SELECT t FROM _ret WHERE k = 'e3') = pg_temp.texto('aniver.sem_data'));
SELECT pg_temp.ok('E4 aniversário daqui a 100 dias', (SELECT t FROM _ret WHERE k = 'e4') = pg_temp.texto('aniver.fora_da_data'));
SELECT pg_temp.ok('E5 cliente de outra clínica', (SELECT t FROM _ret WHERE k = 'e5') = pg_temp.texto('aniver.cliente_invalida'));

SELECT pg_temp.enviar('w1', 'cliA', 'whatsapp');
RESET ROLE;
SELECT pg_temp.ok('W1 WhatsApp: código ANIVER + nome sem acento + 3 letras',
    (SELECT j->>'codigo' ~ '^ANIVERANGELA[A-HJ-NP-Z2-9]{3}$' FROM _ret WHERE k = 'w1'),
    (SELECT COALESCE(t, j::text) FROM _ret WHERE k = 'w1'));
SELECT pg_temp.ok('W2 o cupom é só dela, um uso, 10% e vale 30 dias a partir do aniversário',
    (SELECT c.cliente_id = pg_temp.id('cliA') AND c.max_usos = 1 AND c.max_por_cliente = 1
            AND c.tipo = 'percentual' AND c.valor = 10 AND c.inicio = public.fn_hoje_sp()
            AND c.fim = public.fn_hoje_sp() + 30 AND c.ativo
       FROM public.cupons_clinica c WHERE c.id = (SELECT (j->>'cupom_id')::uuid FROM _ret WHERE k = 'w1')));
SELECT pg_temp.ok('W3 o texto vem pronto, com o primeiro nome, o presente e o lugar do link',
    (SELECT j->>'texto' LIKE 'Feliz aniversário, Ângela! A % preparou um presente para você: 10% de desconto em qualquer serviço até '
                             || to_char(public.fn_hoje_sp() + 30, 'DD/MM') || '. Use o código ' || (j->>'codigo')
                             || ' ou agende por aqui: {{link}}'
       FROM _ret WHERE k = 'w1'),
    (SELECT j->>'texto' FROM _ret WHERE k = 'w1'));
SELECT pg_temp.ok('W4 o link leva o cupom',
    (SELECT j->>'link' = '/c/bella-estetica?cupom=' || (j->>'codigo') FROM _ret WHERE k = 'w1'));
SELECT pg_temp.ok('W5 WhatsApp não manda notificação nem e-mail',
    NOT EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliA') AND tipo = 'aniversario')
    AND NOT EXISTS (SELECT 1 FROM _chamadas WHERE corpo->>'tarefa' = 'parabens_cliente'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('w2', 'cliA', 'whatsapp');
RESET ROLE;
SELECT pg_temp.ok('W6 o segundo toque no WhatsApp mostra o mesmo cupom, sem criar outro',
    (SELECT (SELECT j->>'codigo' FROM _ret WHERE k = 'w2') = (SELECT j->>'codigo' FROM _ret WHERE k = 'w1'))
    AND (SELECT count(*) FROM public.cupons_clinica WHERE cliente_id = pg_temp.id('cliA')) = 1
    AND (SELECT count(*) FROM public.aniversarios_envios WHERE cliente_id = pg_temp.id('cliA')) = 1);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('a1', 'cliA', 'app');
RESET ROLE;
SELECT pg_temp.ok('W7 pelo app: o mesmo cupom e a notificação com o link',
    (SELECT (j->>'codigo') = (SELECT j->>'codigo' FROM _ret WHERE k = 'w1') FROM _ret WHERE k = 'a1')
    AND (SELECT n.metadata->>'url' = (SELECT j->>'link' FROM _ret WHERE k = 'w1')
                AND n.titulo = 'Feliz aniversário!' AND n.mensagem NOT LIKE '%{{link}}%'
           FROM public.notificacoes n WHERE n.user_id = pg_temp.id('cliA') AND n.tipo = 'aniversario'),
    (SELECT COALESCE(t, j::text) FROM _ret WHERE k = 'a1'));
SELECT pg_temp.ok('W8 ... e o e-mail pedido à send-email',
    pg_temp.emails((SELECT j->>'envio_id' FROM _ret WHERE k = 'a1')) = 1
    AND (SELECT email FROM public.aniversarios_envios WHERE id = (SELECT (j->>'envio_id')::uuid FROM _ret WHERE k = 'a1')));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('a2', 'cliA', 'app');
SELECT pg_temp.enviar('a3', 'cliF', 'app');
SELECT pg_temp.enviar('a4', 'cliF', 'whatsapp');
SELECT pg_temp.enviar('a5', 'cliE', 'app');
SELECT pg_temp.enviar('a6', 'cliP', 'whatsapp');
SELECT pg_temp.ok('W9 pelo app, uma vez por ano', (SELECT t FROM _ret WHERE k = 'a2') = pg_temp.texto('aniver.ja_enviado'));
SELECT pg_temp.ok('W10 quem não recebe não ganha pelo app...', (SELECT t FROM _ret WHERE k = 'a3') = pg_temp.texto('aniver.cliente_nao_recebe'));
SELECT pg_temp.ok('W11 ... mas a clínica manda pelo WhatsApp', (SELECT j->>'codigo' IS NOT NULL FROM _ret WHERE k = 'a4'));
RESET ROLE;
SELECT pg_temp.ok('W12 a conta sem e-mail ganha a notificação, sem e-mail',
    EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliE') AND tipo = 'aniversario')
    AND pg_temp.emails((SELECT j->>'envio_id' FROM _ret WHERE k = 'a5')) = 0
    AND NOT (SELECT email FROM public.aniversarios_envios WHERE id = (SELECT (j->>'envio_id')::uuid FROM _ret WHERE k = 'a5')));
SELECT pg_temp.ok('W13 aniversário de 20 dias atrás ainda é deste ano, e o cupom vale 30 dias a partir de hoje',
    (SELECT (j->>'aniversario')::date = public.fn_hoje_sp() - 20 AND (j->>'validade')::date = public.fn_hoje_sp() + 30
       FROM _ret WHERE k = 'a6'),
    (SELECT COALESCE(t, j::text) FROM _ret WHERE k = 'a6'));

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('W14 a lista mostra o que já foi enviado e o cupom',
    (SELECT whatsapp_em IS NOT NULL AND app_em IS NOT NULL AND cupom_codigo = (SELECT j->>'codigo' FROM _ret WHERE k = 'w1')
       FROM public.aniversariantes(pg_temp.id('c1'), public.fn_hoje_sp(), public.fn_hoje_sp())
      WHERE cliente_id = pg_temp.id('cliA')));

-- ---------------------------------------------------------------------------
-- C. A configuração
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('C1 a profissional não grava a configuração',
    pg_temp.erro(format('INSERT INTO public.aniversarios_config (clinica_id, presente_ativo) VALUES (%L, false)',
                        pg_temp.id('c1'))) IS NOT NULL);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C2 o admin desliga o presente',
    pg_temp.erro(format('INSERT INTO public.aniversarios_config (clinica_id, presente_ativo) VALUES (%L, false)',
                        pg_temp.id('c1'))) IS NULL);
SELECT pg_temp.enviar('c3', 'cliB', 'whatsapp');
SELECT pg_temp.ok('C3 sem presente: sem cupom, com o outro texto e o link da clínica',
    (SELECT j->>'codigo' IS NULL AND j->>'link' = '/c/bella-estetica'
            AND j->>'texto' LIKE 'Feliz aniversário, Bruna! Toda a equipe da % deseja um dia lindo para você. {{link}}'
       FROM _ret WHERE k = 'c3'),
    (SELECT COALESCE(t, j::text) FROM _ret WHERE k = 'c3'));
SELECT pg_temp.ok('C4 percentual acima de 100 é recusado',
    pg_temp.erro(format($q$UPDATE public.aniversarios_config SET presente_ativo = true, presente_valor = 120 WHERE clinica_id = %L$q$,
                        pg_temp.id('c1'))) IS NOT NULL);
SELECT pg_temp.ok('C5 o admin muda para R$ 25,50 em 15 dias',
    pg_temp.erro(format($q$UPDATE public.aniversarios_config
                              SET presente_ativo = true, presente_tipo = 'reais', presente_valor = 25.5, presente_dias = 15
                            WHERE clinica_id = %L$q$, pg_temp.id('c1'))) IS NULL);
SELECT pg_temp.enviar('c6', 'cliL', 'whatsapp');
SELECT pg_temp.ok('C6 presente em reais no texto e no cupom',
    (SELECT j->>'texto' LIKE '%R$ 25,50 de desconto em qualquer serviço até '
                             || to_char(public.fn_hoje_sp() + 2 + 15, 'DD/MM') || '%'
            AND j->>'tipo' = 'reais' AND (j->>'valor')::numeric = 25.5
       FROM _ret WHERE k = 'c6'),
    (SELECT COALESCE(t, j->>'texto') FROM _ret WHERE k = 'c6'));

-- ---------------------------------------------------------------------------
-- M. Limite diário de e-mails (80, somando os avisos)
-- ---------------------------------------------------------------------------
RESET ROLE;
INSERT INTO public.aniversarios_envios (clinica_id, cliente_id, ano, aniversario, canal, email)
SELECT pg_temp.id('c1'), pg_temp.id('cliM'), 2100 + g, public.fn_hoje_sp(), 'app', true
  FROM generate_series(0, 79) g;
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.enviar('m1', 'cliN', 'app');
RESET ROLE;
SELECT pg_temp.ok('M1 com 80 e-mails no dia, sai só a notificação',
    (SELECT j->>'envio_id' IS NOT NULL AND NOT (j->>'email')::boolean FROM _ret WHERE k = 'm1')
    AND pg_temp.emails((SELECT j->>'envio_id' FROM _ret WHERE k = 'm1')) = 0
    AND EXISTS (SELECT 1 FROM public.notificacoes WHERE user_id = pg_temp.id('cliN') AND tipo = 'aniversario'),
    (SELECT COALESCE(t, j::text) FROM _ret WHERE k = 'm1'));

-- ---------------------------------------------------------------------------
-- S. Privilégios
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('S1 anon não chama as funções novas',
    NOT has_function_privilege('anon', 'public.aniversariantes(uuid, date, date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.enviar_parabens(uuid, uuid, text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.preencher_nascimento_cliente(uuid, uuid, date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.aniversariantes_sem_data(uuid)', 'EXECUTE'));
SELECT pg_temp.ok('S2 o app não chama as funções internas',
    NOT has_function_privilege('authenticated', 'public.fn_emails_avisos_hoje()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.fn_anamnese_nascimento()', 'EXECUTE'));
SELECT pg_temp.ok('S3 o app não grava os envios',
    NOT has_table_privilege('authenticated', 'public.aniversarios_envios', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.aniversarios_envios', 'UPDATE'));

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
