-- ============================================================================
-- Etapa 6, item 11.3, PR A: evolução por sessão, com produto e lote
-- ----------------------------------------------------------------------------
-- Quem escreve (profissional do atendimento e admin), a trava de 24 h, o
-- adendo, a leitura da cliente sem os parâmetros, a busca por lote só do
-- admin, o log de acesso e a exclusão em cascata da conta da cliente.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/evolucoes.sql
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
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
-- Depois do RESET ROLE: limpa o JWT.
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Roda o SQL e devolve a mensagem de erro (NULL se não deu erro).
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.erro(TEXT) TO authenticated, anon;
-- Conta linhas de uma consulta (como o papel atual).
CREATE FUNCTION pg_temp.contar(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v INT;
BEGIN
    EXECUTE p_sql INTO v;
    RETURN v;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.contar(TEXT) TO authenticated, anon;
-- Linhas do log de um recurso (lido como postgres).
CREATE FUNCTION pg_temp.log(p_recurso_id UUID, p_acao TEXT, p_usuario UUID DEFAULT NULL) RETURNS INT
LANGUAGE sql AS $$
    SELECT count(*)::int FROM public.auditoria_acesso
     WHERE recurso = 'evolucao' AND recurso_id = p_recurso_id AND acao = p_acao
       AND (p_usuario IS NULL OR usuario_id = p_usuario);
$$;
-- Fecha a evolução agora (simula as 24 h passadas), sem a trava no caminho.
CREATE FUNCTION pg_temp.fechar(p_evolucao UUID) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    ALTER TABLE public.evolucoes DISABLE TRIGGER trg_evolucoes_trava;
    UPDATE public.evolucoes SET fecha_em = now() - interval '1 second' WHERE id = p_evolucao;
    ALTER TABLE public.evolucoes ENABLE TRIGGER trg_evolucoes_trava;
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; p2 UUID; a1 UUID; a2 UUID; s1 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000113a1';
    ag UUID; ag_futuro UUID; ag_cancelado UUID; ag_admin UUID;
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
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR p2 IS NULL OR a1 IS NULL OR a2 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, p2, a1, a2);

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.evolucao@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cliente Evolução"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Evolução', 'cliente.evolucao@exemplo.com', '11955551130', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    -- Atendimentos no passado (criado_em antes, pela regra da data futura).
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, criado_em)
    VALUES (c1, cli, p1, s1, timestamptz '2020-03-02 09:00:00-03', 100, 'concluido', timestamptz '2020-03-01 09:00:00-03')
    RETURNING id INTO ag;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, criado_em)
    VALUES (c1, cli, p1, s1, timestamptz '2020-03-03 09:00:00-03', 100, 'cancelado', timestamptz '2020-03-01 09:00:00-03')
    RETURNING id INTO ag_cancelado;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status, criado_em)
    VALUES (c1, cli, p2, s1, timestamptz '2020-03-04 09:00:00-03', 100, 'concluido', timestamptz '2020-03-01 09:00:00-03')
    RETURNING id INTO ag_admin;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     valor_total, status)
    VALUES (c1, cli, p1, s1, timestamptz '2032-06-03 09:00:00-03', 100, 'confirmado')
    RETURNING id INTO ag_futuro;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('p2', p2), ('a1', a1), ('a2', a2),
                            ('cli', cli), ('ag', ag), ('ag_cancelado', ag_cancelado),
                            ('ag_admin', ag_admin), ('ag_futuro', ag_futuro);
END $$;

-- ---------------------------------------------------------------------------
-- S. Salvar: quem pode e o que fica gravado
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
INSERT INTO _ctx
SELECT 'ev', public.salvar_evolucao(
    pg_temp.id('ag'),
    'Aplicação de toxina no terço superior.',
    ARRAY[' Testa ', 'Glabela', 'Testa', ''],
    '[{"nome": "Diluição", "valor": "2,5 ml"}, {"nome": "  ", "valor": "sem nome sai"}]'::jsonb,
    NULL,
    'Não deitar por 4 horas.',
    '[{"produto": "Toxina botulínica 100U", "lote": "C3456A", "validade": "2027-08-31", "quantidade": 24, "unidade": "U"},
      {"produto": "Anestésico tópico", "lote": "", "validade": null, "quantidade": null, "unidade": null}]'::jsonb);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('S1 a profissional do atendimento registra a evolução, com cliente, clínica e serviço do agendamento',
    (SELECT count(*) = 1 AND bool_and(clinica_id = pg_temp.id('c1') AND cliente_id = pg_temp.id('cli')
                                      AND profissional_id = pg_temp.id('p1') AND criado_por = pg_temp.id('p1')
                                      AND servico_nome IS NOT NULL
                                      AND data_atendimento = timestamptz '2020-03-02 09:00:00-03')
       FROM public.evolucoes WHERE id = pg_temp.id('ev')));
SELECT pg_temp.ok('S2 fecha_em = criado_em + 24 h',
    (SELECT fecha_em = criado_em + interval '24 hours' FROM public.evolucoes WHERE id = pg_temp.id('ev')));
SELECT pg_temp.ok('S3 áreas sem espaço, vazias e repetidas; parâmetro sem nome sai; texto vazio vira nulo',
    (SELECT areas = ARRAY['Testa', 'Glabela'] AND jsonb_array_length(parametros) = 1
            AND parametros->0->>'nome' = 'Diluição' AND intercorrencias IS NULL
       FROM public.evolucoes WHERE id = pg_temp.id('ev')),
    (SELECT format('%s %s', areas, parametros) FROM public.evolucoes WHERE id = pg_temp.id('ev')));
SELECT pg_temp.ok('S4 produtos gravados em ordem; lote vazio vira nulo',
    (SELECT count(*) = 2 AND bool_and((ordem = 0 AND lote = 'C3456A' AND validade = DATE '2027-08-31'
                                       AND quantidade = 24 AND unidade = 'U')
                                      OR (ordem = 1 AND lote IS NULL AND quantidade IS NULL))
       FROM public.evolucao_produtos WHERE evolucao_id = pg_temp.id('ev')));
SELECT pg_temp.ok('S5 criar entra no log, com quem criou',
    pg_temp.log(pg_temp.id('ev'), 'criar', pg_temp.id('p1')) = 1);

-- Salvar de novo atualiza a mesma evolução e troca a lista de produtos.
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('S6 salvar de novo devolve a mesma evolução',
    public.salvar_evolucao(pg_temp.id('ag'), 'Toxina no terço superior.', ARRAY['Testa'], '[]'::jsonb,
                           'Leve hematoma na glabela.', NULL,
                           '[{"produto": "Toxina botulínica 100U", "lote": "C3456A", "validade": "2027-08-31", "quantidade": 20, "unidade": "U"}]'::jsonb)
    = pg_temp.id('ev'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('S7 a lista nova de produtos substitui a anterior',
    (SELECT count(*) = 1 AND bool_and(quantidade = 20) FROM public.evolucao_produtos WHERE evolucao_id = pg_temp.id('ev')));
SELECT pg_temp.ok('S8 editar entra no log',
    pg_temp.log(pg_temp.id('ev'), 'editar', pg_temp.id('p1')) = 1);

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('S9 outra profissional da clínica não registra a evolução de um atendimento que não é dela',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'x')$q$, pg_temp.id('ag'))) LIKE 'Só a profissional do atendimento%');
SELECT pg_temp.ok('S10 a outra profissional lê a evolução (como a ficha)',
    pg_temp.contar(format($q$SELECT count(*) FROM public.evolucoes WHERE id = %L$q$, pg_temp.id('ev'))) = 1);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('S11 admin de outra clínica não registra nem lê',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'x')$q$, pg_temp.id('ag'))) LIKE 'Só a profissional do atendimento%'
    AND pg_temp.contar(format($q$SELECT count(*) FROM public.evolucoes WHERE id = %L$q$, pg_temp.id('ev'))) = 0
    AND pg_temp.contar(format($q$SELECT count(*) FROM public.evolucao_produtos WHERE evolucao_id = %L$q$, pg_temp.id('ev'))) = 0);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'ev_admin', public.salvar_evolucao(pg_temp.id('ag_admin'), 'Limpeza de pele.');
SELECT pg_temp.ok('S12 o admin registra a evolução do atendimento de qualquer profissional',
    pg_temp.id('ev_admin') IS NOT NULL);
SELECT pg_temp.ok('S13 atendimento futuro não recebe evolução',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'x')$q$, pg_temp.id('ag_futuro'))) LIKE 'A evolução só é registrada%');
SELECT pg_temp.ok('S14 atendimento cancelado não recebe evolução',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'x')$q$, pg_temp.id('ag_cancelado'))) LIKE 'A evolução só é registrada%');
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- V. Validação
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('V1 unidade fora da lista',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        '[{"produto": "X", "unidade": "litro"}]')$q$, pg_temp.id('ag'))) LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V2 validade que não é data',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        '[{"produto": "X", "validade": "2027-02-30"}]')$q$, pg_temp.id('ag'))) LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V3 quantidade zero',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        '[{"produto": "X", "quantidade": 0}]')$q$, pg_temp.id('ag'))) LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V4 produto sem nome',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL,
        '[{"lote": "ABC"}]')$q$, pg_temp.id('ag'))) LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V5 mais de 20 produtos',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '[]', NULL, NULL, %L)$q$, pg_temp.id('ag'),
        (SELECT jsonb_agg(jsonb_build_object('produto', 'P' || i)) FROM generate_series(1, 21) i)))
    LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V6 parâmetro que não é objeto',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, NULL, '{}', '["fluência 18"]')$q$, pg_temp.id('ag')))
    LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V7 texto com mais de 2.000 letras',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, %L)$q$, pg_temp.id('ag'), repeat('a', 2001)))
    LIKE 'Confira a evolução%');
SELECT pg_temp.ok('V8 o erro de validação não muda a evolução',
    pg_temp.contar(format($q$SELECT count(*) FROM public.evolucao_produtos WHERE evolucao_id = %L AND quantidade = 20$q$,
                          pg_temp.id('ev'))) = 1);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- D. O app não escreve direto nas tabelas
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('D1 nem o admin insere evolução direto',
    pg_temp.erro(format($q$INSERT INTO public.evolucoes (clinica_id, cliente_id, data_atendimento)
                           VALUES (%L, %L, now())$q$, pg_temp.id('c1'), pg_temp.id('cli'))) LIKE '%permission denied%');
SELECT pg_temp.ok('D2 nem o admin altera ou apaga evolução direto',
    pg_temp.erro(format($q$UPDATE public.evolucoes SET procedimento = 'x' WHERE id = %L$q$, pg_temp.id('ev'))) LIKE '%permission denied%'
    AND pg_temp.erro(format($q$DELETE FROM public.evolucoes WHERE id = %L$q$, pg_temp.id('ev'))) LIKE '%permission denied%');
SELECT pg_temp.ok('D3 nem o admin mexe direto em produto ou adendo',
    pg_temp.erro(format($q$DELETE FROM public.evolucao_produtos WHERE evolucao_id = %L$q$, pg_temp.id('ev'))) LIKE '%permission denied%'
    AND pg_temp.erro(format($q$INSERT INTO public.evolucao_adendos (evolucao_id, clinica_id, texto) VALUES (%L, %L, 'x')$q$,
                            pg_temp.id('ev'), pg_temp.id('c1'))) LIKE '%permission denied%');
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- C. A cliente
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('C1 a cliente não registra evolução',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'x')$q$, pg_temp.id('ag'))) LIKE 'Só a profissional do atendimento%');
SELECT pg_temp.ok('C2 a cliente não lê as tabelas direto (onde estão os parâmetros)',
    pg_temp.contar('SELECT count(*) FROM public.evolucoes') = 0
    AND pg_temp.contar('SELECT count(*) FROM public.evolucao_produtos') = 0);
SELECT pg_temp.ok('C3 minhas_evolucoes traz as duas evoluções, com produto e lote',
    (SELECT count(*) = 2
            AND bool_or(id = pg_temp.id('ev') AND produtos->0->>'lote' = 'C3456A'
                        AND intercorrencias = 'Leve hematoma na glabela.')
       FROM public.minhas_evolucoes()));
SELECT pg_temp.ok('C4 minhas_evolucoes não tem os parâmetros do aparelho',
    NOT EXISTS (SELECT 1 FROM pg_proc p
                 WHERE p.proname = 'minhas_evolucoes'
                   AND 'parametros' = ANY (p.proargnames)));
SELECT pg_temp.ok('C5 a cliente lendo a própria evolução não entra no log',
    (SELECT count(*) FROM public.auditoria_acesso WHERE usuario_id = pg_temp.id('cli')) = 0);
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('C6 minhas_evolucoes de outra pessoa vem vazia',
    (SELECT count(*) FROM public.minhas_evolucoes()) = 0);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- T. Trava de 24 h e adendo
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('T1 adendo antes de fechar: ainda dá para editar',
    pg_temp.erro(format($q$SELECT public.adicionar_adendo_evolucao(%L, 'x')$q$, pg_temp.id('ev'))) LIKE 'A evolução ainda pode ser editada%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.fechar(pg_temp.id('ev'));

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('T2 depois de 24 h, salvar é recusado',
    pg_temp.erro(format($q$SELECT public.salvar_evolucao(%L, 'mudou')$q$, pg_temp.id('ag'))) LIKE '%evolução já fechou%');
INSERT INTO _ctx SELECT 'adendo', public.adicionar_adendo_evolucao(pg_temp.id('ev'), '  Correção: foram 22 U, não 20.  ');
SELECT pg_temp.ok('T3 a profissional do atendimento adiciona o adendo',
    pg_temp.id('adendo') IS NOT NULL);
SELECT pg_temp.ok('T4 adendo vazio é recusado',
    pg_temp.erro(format($q$SELECT public.adicionar_adendo_evolucao(%L, '   ')$q$, pg_temp.id('ev'))) LIKE 'Escreva o adendo%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.ok('T5 o adendo guarda o texto sem espaços nas pontas e o autor',
    (SELECT texto = 'Correção: foram 22 U, não 20.' AND autor_id = pg_temp.id('p1')
       FROM public.evolucao_adendos WHERE id = pg_temp.id('adendo')));
SELECT pg_temp.ok('T6 o adendo entra no log',
    pg_temp.log(pg_temp.id('ev'), 'adendo', pg_temp.id('p1')) = 1);

SELECT pg_temp.como(pg_temp.id('p2'));
SELECT pg_temp.ok('T7 outra profissional não adiciona adendo',
    pg_temp.erro(format($q$SELECT public.adicionar_adendo_evolucao(%L, 'x')$q$, pg_temp.id('ev'))) LIKE 'Só a profissional do atendimento%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('T8 a cliente não adiciona adendo, mas lê o adendo em minhas_evolucoes',
    pg_temp.erro(format($q$SELECT public.adicionar_adendo_evolucao(%L, 'x')$q$, pg_temp.id('ev'))) LIKE 'Evolução não encontrada%'
    AND (SELECT adendos->0->>'texto' = 'Correção: foram 22 U, não 20.' FROM public.minhas_evolucoes() WHERE id = pg_temp.id('ev')));
RESET ROLE;
SELECT pg_temp.dono();

-- A trava vale até para quem é dono do banco (funções SECURITY DEFINER).
SELECT pg_temp.ok('T9 evolução fechada não muda nem pelo dono do banco',
    pg_temp.erro(format($q$UPDATE public.evolucoes SET procedimento = 'mudou' WHERE id = %L$q$, pg_temp.id('ev'))) LIKE '%evolução já fechou%');
SELECT pg_temp.ok('T10 produto de evolução fechada não entra, não muda e não sai',
    pg_temp.erro(format($q$DELETE FROM public.evolucao_produtos WHERE evolucao_id = %L$q$, pg_temp.id('ev'))) LIKE '%evolução já fechou%'
    AND pg_temp.erro(format($q$UPDATE public.evolucao_produtos SET lote = 'OUTRO' WHERE evolucao_id = %L$q$, pg_temp.id('ev'))) LIKE '%evolução já fechou%'
    AND pg_temp.erro(format($q$INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, produto) VALUES (%L, %L, 'X')$q$,
                            pg_temp.id('ev'), pg_temp.id('c1'))) LIKE '%evolução já fechou%');
SELECT pg_temp.ok('T11 o adendo não muda',
    pg_temp.erro(format($q$UPDATE public.evolucao_adendos SET texto = 'mudou' WHERE id = %L$q$, pg_temp.id('adendo'))) LIKE '%evolução já fechou%');
SELECT pg_temp.ok('T12 o prazo e a cliente da evolução nunca mudam',
    pg_temp.erro(format($q$UPDATE public.evolucoes SET fecha_em = now() + interval '1 day' WHERE id = %L$q$, pg_temp.id('ev_admin'))) LIKE 'Confira a evolução%'
    AND pg_temp.erro(format($q$UPDATE public.evolucoes SET cliente_id = %L WHERE id = %L$q$, pg_temp.id('p1'), pg_temp.id('ev_admin'))) LIKE 'Confira a evolução%',
    format('prazo: %s | cliente: %s',
           pg_temp.erro(format($q$UPDATE public.evolucoes SET fecha_em = now() + interval '1 day' WHERE id = %L$q$, pg_temp.id('ev_admin'))),
           pg_temp.erro(format($q$UPDATE public.evolucoes SET cliente_id = %L WHERE id = %L$q$, pg_temp.id('p1'), pg_temp.id('ev_admin')))));

-- ---------------------------------------------------------------------------
-- L. Busca por lote
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('L1 o admin acha pelo começo do lote, sem diferença de maiúsculas',
    (SELECT count(*) = 1 AND bool_and(cliente_id = pg_temp.id('cli') AND cliente_nome = 'Cliente Evolução'
                                      AND lote = 'C3456A' AND quantidade = 20)
       FROM public.buscar_lote(pg_temp.id('c1'), ' c34 ')));
SELECT pg_temp.ok('L2 lote com menos de 3 letras é recusado',
    pg_temp.erro(format($q$SELECT * FROM public.buscar_lote(%L, 'c3')$q$, pg_temp.id('c1'))) LIKE 'Digite pelo menos 3%');
SELECT pg_temp.ok('L3 % e _ no lote valem como letras',
    (SELECT count(*) FROM public.buscar_lote(pg_temp.id('c1'), 'C3%')) = 0
    AND (SELECT count(*) FROM public.buscar_lote(pg_temp.id('c1'), 'C3_5')) = 0);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('L4 a busca entra no log como ver, para cada evolução achada',
    pg_temp.log(pg_temp.id('ev'), 'ver', pg_temp.id('a1')) = 1);

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('L5 a profissional não busca por lote',
    pg_temp.erro(format($q$SELECT * FROM public.buscar_lote(%L, 'C34')$q$, pg_temp.id('c1'))) LIKE 'Só o administrador%');
RESET ROLE;
SELECT pg_temp.dono();

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('L6 admin de outra clínica não busca no lote desta',
    pg_temp.erro(format($q$SELECT * FROM public.buscar_lote(%L, 'C34')$q$, pg_temp.id('c1'))) LIKE 'Só o administrador%'
    AND (SELECT count(*) FROM public.buscar_lote(pg_temp.id('c2'), 'C34')) = 0);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- A. Log de leitura e privilégios
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p2'));
SELECT public.registrar_acesso_prontuario('evolucao', ARRAY[pg_temp.id('ev')]);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('A1 a tela registra a leitura da evolução',
    pg_temp.log(pg_temp.id('ev'), 'ver', pg_temp.id('p2')) = 1);

SELECT pg_temp.como(pg_temp.id('a2'));
SELECT public.registrar_acesso_prontuario('evolucao', ARRAY[pg_temp.id('ev')]);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('A2 quem é de fora não grava leitura em nome da clínica',
    pg_temp.log(pg_temp.id('ev'), 'ver', pg_temp.id('a2')) = 0);

SELECT pg_temp.ok('A3 anon não roda nenhuma das funções novas',
    NOT has_function_privilege('anon', 'public.salvar_evolucao(uuid, text, text[], jsonb, text, text, jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.adicionar_adendo_evolucao(uuid, text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.minhas_evolucoes(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.buscar_lote(uuid, text)', 'EXECUTE'));
SELECT pg_temp.ok('A4 anon não lê as tabelas',
    NOT has_table_privilege('anon', 'public.evolucoes', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.evolucao_produtos', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.evolucao_adendos', 'SELECT'));

-- ---------------------------------------------------------------------------
-- X. Exclusões
-- ---------------------------------------------------------------------------
DELETE FROM public.agendamentos WHERE id = pg_temp.id('ag');
SELECT pg_temp.ok('X1 apagar o agendamento não apaga a evolução fechada (fica sem o vínculo)',
    (SELECT agendamento_id IS NULL FROM public.evolucoes WHERE id = pg_temp.id('ev')));

DELETE FROM auth.users WHERE id = pg_temp.id('cli');
DELETE FROM public.perfis WHERE id = pg_temp.id('cli');
SELECT pg_temp.ok('X2 a exclusão da conta da cliente leva a evolução fechada, os produtos e o adendo',
    NOT EXISTS (SELECT 1 FROM public.evolucoes WHERE cliente_id = pg_temp.id('cli'))
    AND NOT EXISTS (SELECT 1 FROM public.evolucao_produtos WHERE evolucao_id = pg_temp.id('ev'))
    AND NOT EXISTS (SELECT 1 FROM public.evolucao_adendos WHERE evolucao_id = pg_temp.id('ev')));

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
    -- As falhas também vão na primeira linha: o log do CI só mostra ela.
    RAISE EXCEPTION E'RESULTADO: % teste(s), % falha(s) %\n%', v_total, v_falhas,
        COALESCE((SELECT string_agg(teste || COALESCE(' (' || detalhe || ')', ''), ' | ' ORDER BY n)
                    FROM _res WHERE NOT ok), ''), v_lista;
END $$;
