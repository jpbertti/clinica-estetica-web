-- ============================================================================
-- Fase 5, item 5.4: importar clientes por planilha
-- ----------------------------------------------------------------------------
-- importar_clientes(clínica, linhas) recebe até 50 linhas por vez e devolve o
-- resultado de cada uma: criado, ja_cliente, pedido_enviado ou erro (com o
-- motivo). Só o admin da clínica importa. O banco confere nome, e-mail,
-- telefone e CPF de novo (não confia na tela). Sem e-mail, a cliente é
-- criada com um e-mail interno (@importado.invalid) que a clínica troca
-- depois pelo real com definir_email_cliente. Quem já tem conta no app por
-- outra clínica recebe o pedido de vínculo, como no cadastro manual.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/importar_clientes.sql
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

-- Resultado da última importação (lido como postgres).
CREATE TEMP TABLE _imp (linha INT, resultado TEXT, motivo TEXT, cliente_id UUID);
GRANT ALL ON _imp TO authenticated;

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
-- Roda o SQL e devolve a mensagem do erro (NULL quando deu certo).
CREATE FUNCTION pg_temp.chamar(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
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
CREATE FUNCTION pg_temp.res(p_linha INT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT resultado FROM _imp WHERE linha = p_linha;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; a1 UUID; v1 UUID;
    cli  UUID := '00000000-0000-4000-a000-0000000054a1';  -- já é cliente da bella
    clir UUID := '00000000-0000-4000-a000-0000000054a2';  -- só da renova
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR a1 IS NULL OR v1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'ja.cliente@importa.test', '', now(), now(), now(), '{}', '{"full_name":"Ja Cliente"}'),
           ('00000000-0000-0000-0000-000000000000', clir, 'authenticated', 'authenticated',
            'renova.imp@importa.test', '', now(), now(), now(), '{}', '{"full_name":"Renova Imp"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli,  'Ja Cliente', 'ja.cliente@importa.test', '11955555401', 'cliente'),
           (clir, 'Renova Imp', 'renova.imp@importa.test', '11955555402', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', telefone = EXCLUDED.telefone;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'cadastro_clinica'), (c2, clir, 'cadastro_clinica');

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('a1', a1), ('v1', v1),
                            ('cli', cli), ('clir', clir);
END $$;

-- ---------------------------------------------------------------------------
-- P. Quem pode importar
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('P1 profissional (não admin) não importa',
    pg_temp.importar('[{"linha":2,"nome":"Teste Prof","telefone":"11955555499"}]') IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('v1'));
SELECT pg_temp.ok('P2 admin de outra clínica não importa nesta',
    pg_temp.importar('[{"linha":2,"nome":"Teste Fora","telefone":"11955555498"}]') IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P3 mais de 50 linhas por vez é recusado',
    pg_temp.importar((SELECT jsonb_agg(jsonb_build_object('linha', g, 'nome', 'Pessoa ' || g,
                                                         'telefone', '119555' || lpad(g::text, 5, '0')))
                        FROM generate_series(1, 51) g)) IS NOT NULL);

-- ---------------------------------------------------------------------------
-- I. Importação
-- ---------------------------------------------------------------------------
SELECT pg_temp.ok('I0 importação roda', pg_temp.importar($j$[
    {"linha": 2, "nome": "  Ana   Lima ", "email": "Ana.Lima@Importa.test", "telefone": "+55 (11) 95555-5410", "cpf": "529.982.247-25", "observacoes": "Pele sensível"},
    {"linha": 3, "nome": "Bia Sem Email", "telefone": "(11) 95555-5411"},
    {"linha": 4, "nome": "Cpf Errado", "telefone": "11955555412", "cpf": "111.111.111-11"},
    {"linha": 5, "nome": "Tel Curto", "telefone": "5555"},
    {"linha": 6, "nome": "", "telefone": "11955555413"},
    {"linha": 7, "nome": "Sem Contato"},
    {"linha": 8, "nome": "Email Ruim", "email": "nao-e-email"},
    {"linha": 9, "nome": "Ja Cliente de Novo", "telefone": "11 95555-5401"},
    {"linha": 10, "nome": "Bia Repetida", "telefone": "11955555411"},
    {"linha": 11, "nome": "Renova Imp", "email": "renova.imp@importa.test"}
]$j$) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('I1 uma resposta por linha', (SELECT count(*) FROM _imp) = 10);
SELECT pg_temp.ok('I2 linha completa: criada e já cliente da clínica',
    pg_temp.res(2) = 'criado'
    AND EXISTS (SELECT 1 FROM public.clinica_clientes cc JOIN _imp i ON i.cliente_id = cc.cliente_id
                 WHERE i.linha = 2 AND cc.clinica_id = pg_temp.id('c1') AND cc.origem = 'cadastro_clinica'));
SELECT pg_temp.ok('I3 nome limpo, e-mail minúsculo, telefone só números sem 55, CPF e observação da clínica',
    EXISTS (SELECT 1 FROM public.perfis p JOIN _imp i ON i.cliente_id = p.id
             WHERE i.linha = 2 AND p.nome_completo = 'Ana Lima' AND p.email = 'ana.lima@importa.test'
               AND p.telefone = '11955555410' AND p.cpf = '52998224725'
               AND p.observacoes_internas IS NULL AND p.tipo = 'cliente')
    AND EXISTS (SELECT 1 FROM public.clinica_cliente_notas n JOIN _imp i ON i.cliente_id = n.cliente_id
                 WHERE i.linha = 2 AND n.clinica_id = pg_temp.id('c1') AND n.observacoes = 'Pele sensível'));
SELECT pg_temp.ok('I4 conta de login criada para a cliente',
    EXISTS (SELECT 1 FROM auth.users u JOIN _imp i ON i.cliente_id = u.id WHERE i.linha = 2));
SELECT pg_temp.ok('I5 sem e-mail: criada com e-mail interno',
    pg_temp.res(3) = 'criado'
    AND EXISTS (SELECT 1 FROM public.perfis p JOIN _imp i ON i.cliente_id = p.id
                 WHERE i.linha = 3 AND p.email LIKE '%@importado.invalid'
                   AND public.fn_email_importado(p.email)));
SELECT pg_temp.ok('I6 CPF inválido: erro', pg_temp.res(4) = 'erro'
    AND (SELECT motivo FROM _imp WHERE linha = 4) ILIKE '%CPF%');
SELECT pg_temp.ok('I7 telefone curto: erro', pg_temp.res(5) = 'erro'
    AND (SELECT motivo FROM _imp WHERE linha = 5) ILIKE '%telefone%');
SELECT pg_temp.ok('I8 sem nome: erro', pg_temp.res(6) = 'erro');
SELECT pg_temp.ok('I9 sem telefone nem e-mail: erro', pg_temp.res(7) = 'erro');
SELECT pg_temp.ok('I10 e-mail inválido: erro', pg_temp.res(8) = 'erro');
SELECT pg_temp.ok('I11 telefone de quem já é cliente: não duplica',
    pg_temp.res(9) = 'ja_cliente' AND (SELECT cliente_id FROM _imp WHERE linha = 9) = pg_temp.id('cli'));
SELECT pg_temp.ok('I12 repetida na própria planilha: não duplica',
    pg_temp.res(10) = 'ja_cliente'
    AND (SELECT count(*) FROM public.perfis WHERE telefone = '11955555411') = 1);
SELECT pg_temp.ok('I13 já tem conta por outra clínica: pedido de vínculo, sem vincular',
    pg_temp.res(11) = 'pedido_enviado'
    AND EXISTS (SELECT 1 FROM public.clinica_cliente_pedidos
                 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('clir') AND status = 'pendente')
    AND NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                     WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('clir')));
SELECT pg_temp.ok('I14 a clínica não recebe o id de quem é de outra clínica',
    (SELECT cliente_id FROM _imp WHERE linha = 11) IS NULL);
SELECT pg_temp.ok('I15 linhas com erro não criam nada',
    NOT EXISTS (SELECT 1 FROM public.perfis WHERE nome_completo IN ('Cpf Errado', 'Tel Curto', 'Sem Contato', 'Email Ruim')));

INSERT INTO _ctx SELECT 'semEmail', cliente_id FROM _imp WHERE linha = 3;
INSERT INTO _ctx SELECT 'ana', cliente_id FROM _imp WHERE linha = 2;

-- ---------------------------------------------------------------------------
-- E. E-mail real no lugar do interno
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('v1'));
SELECT pg_temp.ok('E1 equipe de outra clínica não troca o e-mail',
    pg_temp.chamar(format('SELECT public.definir_email_cliente(%L, %L, %L)',
        pg_temp.id('c2'), pg_temp.id('semEmail'), 'bia@importa.test')) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('E2 e-mail já usado por outra conta é recusado',
    pg_temp.chamar(format('SELECT public.definir_email_cliente(%L, %L, %L)',
        pg_temp.id('c1'), pg_temp.id('semEmail'), 'ja.cliente@importa.test')) IS NOT NULL);
SELECT pg_temp.ok('E3 equipe da clínica põe o e-mail real',
    pg_temp.chamar(format('SELECT public.definir_email_cliente(%L, %L, %L)',
        pg_temp.id('c1'), pg_temp.id('semEmail'), ' Bia@Importa.test ')) IS NULL);
SELECT pg_temp.ok('E4 quem já tem e-mail real não é trocado pela clínica',
    pg_temp.chamar(format('SELECT public.definir_email_cliente(%L, %L, %L)',
        pg_temp.id('c1'), pg_temp.id('ana'), 'outro@importa.test')) IS NOT NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('E5 o e-mail novo vale no perfil e no login',
    (SELECT email FROM public.perfis WHERE id = pg_temp.id('semEmail')) = 'bia@importa.test'
    AND (SELECT email FROM auth.users WHERE id = pg_temp.id('semEmail')) = 'bia@importa.test');
SELECT pg_temp.ok('E6 o app não chama as funções sem login',
    NOT has_function_privilege('anon', 'public.importar_clientes(uuid, jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.definir_email_cliente(uuid, uuid, text)', 'EXECUTE'));

-- ---------------------------------------------------------------------------
-- M. Cadastro manual sem e-mail (mesmo e-mail interno da importação)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('M1 equipe cadastra cliente sem e-mail',
    pg_temp.chamar(format('INSERT INTO _ctx SELECT %L, public.cadastrar_cliente_clinica(%L, %L, %L, %L, %L)',
        'manual', pg_temp.id('c1'), '', 'Senha-Forte-123', 'Manual Sem Email', '11955555430')) IS NULL);
SELECT pg_temp.ok('M2 e-mail só com espaços também vira o interno',
    pg_temp.chamar(format('INSERT INTO _ctx SELECT %L, public.cadastrar_cliente_clinica(%L, %L, %L, %L, %L)',
        'manual2', pg_temp.id('c1'), '   ', 'Senha-Forte-123', 'Manual Dois', '11955555431')) IS NULL);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.ok('M3 cliente criada com e-mail interno e vinculada à clínica',
    public.fn_email_importado((SELECT email FROM public.perfis WHERE id = pg_temp.id('manual')))
    AND public.fn_email_importado((SELECT email FROM public.perfis WHERE id = pg_temp.id('manual2')))
    AND pg_temp.id('manual') <> pg_temp.id('manual2')
    AND EXISTS (SELECT 1 FROM public.clinica_clientes
                 WHERE clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('manual')));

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
