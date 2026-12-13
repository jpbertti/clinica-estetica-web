-- ============================================================================
-- Auditoria 12/12, V7, V8, V9 e V13: reforços no banco
-- ----------------------------------------------------------------------------
-- V7: registrar_consentimento só com login (teste em seguranca_c07_..._dados).
-- V8: termo assinado não é apagado; o admin invalida, com motivo.
-- V9: buckets públicos não deixam listar arquivos de outra pessoa.
-- V13: sem TRUNCATE para anon e authenticated; link do lembrete vale até o
--      horário do atendimento.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_v7_v13_reforcos.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated, anon;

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

DO $$
DECLARE
    c1 UUID; a1 UUID; p1 UUID; s1 UUID; termo UUID; ag_passado UUID; ag_futuro UUID;
    cli UUID := '00000000-0000-4000-a000-0000000000f8';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'reforcos.v7@auditoria.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente Reforços', 'reforcos.v7@auditoria.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO public.termos_assinados (clinica_id, cliente_id, profissional_id, titulo, conteudo_snapshot,
                                         assinante_nome, assinatura_imagem)
    VALUES (c1, cli, p1, 'Termo de peeling', 'Texto do termo', 'Cliente Reforços', 'data:image/png;base64,AAAA')
    RETURNING id INTO termo;

    INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
    VALUES ('perfis', cli || '/avatar_reforcos.webp', cli, cli::text);

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, criado_em)
    VALUES (c1, cli, p1, s1, timestamptz '2020-01-06 10:00-03', 'confirmado', timestamptz '2020-01-02 10:00-03')
    RETURNING id INTO ag_passado;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
    VALUES (c1, cli, p1, s1, timestamptz '2034-06-05 10:00-03', 'pendente')
    RETURNING id INTO ag_futuro;

    INSERT INTO _ctx VALUES ('c1', c1), ('a1', a1), ('p1', p1), ('cli', cli), ('termo', termo),
                            ('ag_passado', ag_passado), ('ag_futuro', ag_futuro),
                            ('tk_passado', (SELECT acao_token FROM public.agendamentos WHERE id = ag_passado)),
                            ('tk_futuro', (SELECT acao_token FROM public.agendamentos WHERE id = ag_futuro));
END $$;

-- ── V7: consentimento só com login ─────────────────────────────────────────
SELECT pg_temp.ok('V7.1 anônimo não chama registrar_consentimento',
    NOT has_function_privilege('anon', 'public.registrar_consentimento(text, text, text, text, text)', 'EXECUTE'));

-- ── V8: termo assinado não some ────────────────────────────────────────────
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V8.1 o admin não apaga o termo assinado',
    pg_temp.linhas(format('DELETE FROM public.termos_assinados WHERE id = %L', pg_temp.id('termo'))) <= 0);
SELECT pg_temp.ok('V8.2 nem esvazia a tabela',
    pg_temp.chamar('TRUNCATE public.termos_assinados') IS NOT NULL);
SELECT pg_temp.ok('V8.3 invalidar exige motivo',
    pg_temp.chamar(format('SELECT public.invalidar_termo_assinado(%L, %L)', pg_temp.id('termo'), ' ')) =
    public.msg('termo.motivo_obrigatorio'));
SELECT pg_temp.ok('V8.4 o admin invalida com motivo',
    pg_temp.chamar(format('SELECT public.invalidar_termo_assinado(%L, %L)', pg_temp.id('termo'),
                          'Assinado na ficha da cliente errada')) IS NULL);
SELECT pg_temp.ok('V8.5 invalidar de novo é recusado',
    pg_temp.chamar(format('SELECT public.invalidar_termo_assinado(%L, %L)', pg_temp.id('termo'), 'De novo')) =
    public.msg('termo.ja_invalidado'));
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V8.6 o termo continua lá, com data, autor e motivo da invalidação',
    invalidado_em IS NOT NULL AND invalidado_por = pg_temp.id('a1')
    AND motivo_invalidacao = 'Assinado na ficha da cliente errada' AND conteudo_snapshot = 'Texto do termo',
    format('em=%s por=%s motivo=%s', invalidado_em, invalidado_por, motivo_invalidacao))
  FROM public.termos_assinados WHERE id = pg_temp.id('termo');

UPDATE public.termos_assinados SET invalidado_em = NULL, invalidado_por = NULL, motivo_invalidacao = NULL
 WHERE id = pg_temp.id('termo');
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('V8.7 profissional (não admin) não invalida',
    pg_temp.chamar(format('SELECT public.invalidar_termo_assinado(%L, %L)', pg_temp.id('termo'), 'Tentativa')) =
    public.msg('termo.sem_permissao'));
SELECT pg_temp.ok('V8.8 nem marca como invalidado direto na tabela',
    pg_temp.linhas(format('UPDATE public.termos_assinados SET invalidado_em = now() WHERE id = %L',
                          pg_temp.id('termo'))) <= 0);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── V9: buckets públicos sem listagem ──────────────────────────────────────
SELECT pg_temp.como_anon();
SELECT pg_temp.ok('V9.1 visitante não lista os arquivos do bucket perfis',
    pg_temp.contar($q$SELECT count(*) FROM storage.objects WHERE bucket_id = 'perfis'$q$) <= 0);
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V9.2 outra conta logada não lista a foto da cliente',
    pg_temp.contar(format($q$SELECT count(*) FROM storage.objects WHERE bucket_id = 'perfis' AND name LIKE %L$q$,
                          pg_temp.id('cli') || '/%')) <= 0);
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('V9.3 a dona lista os próprios arquivos (para apagar ao excluir a conta)',
    pg_temp.contar(format($q$SELECT count(*) FROM storage.objects WHERE bucket_id = 'perfis' AND name LIKE %L$q$,
                          pg_temp.id('cli') || '/%')) = 1);
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── V13: TRUNCATE ──────────────────────────────────────────────────────────
SELECT pg_temp.ok('V13.1 nenhuma tabela do app aceita TRUNCATE de anon ou authenticated',
    NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
                   AND (has_table_privilege('anon', c.oid, 'TRUNCATE')
                        OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'))),
    (SELECT string_agg(c.relname, ', ') FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND (has_table_privilege('anon', c.oid, 'TRUNCATE') OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'))));
CREATE TABLE public._v13_tabela_nova (id INT);
SELECT pg_temp.ok('V13.2 tabela criada depois também nasce sem TRUNCATE',
    NOT has_table_privilege('anon', 'public._v13_tabela_nova', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public._v13_tabela_nova', 'TRUNCATE'));

-- ── V13: link do lembrete ──────────────────────────────────────────────────
SELECT pg_temp.como_anon();
SELECT pg_temp.ok('V13.3 link de atendimento futuro abre',
    NOT (public.agendamento_por_token(pg_temp.id('tk_futuro')) ? 'erro')
    AND (public.agendamento_por_token(pg_temp.id('tk_futuro')) ->> 'data_hora') IS NOT NULL,
    public.agendamento_por_token(pg_temp.id('tk_futuro'))::text);
SELECT pg_temp.ok('V13.4 link de atendimento que já passou não abre',
    (public.agendamento_por_token(pg_temp.id('tk_passado')) ->> 'erro') = 'expirado',
    public.agendamento_por_token(pg_temp.id('tk_passado'))::text);
SELECT pg_temp.ok('V13.5 nem confirma nem cancela',
    (public.agendamento_acao_token(pg_temp.id('tk_passado'), 'confirmar') ->> 'erro') = 'expirado'
    AND (public.agendamento_acao_token(pg_temp.id('tk_passado'), 'cancelar') ->> 'erro') = 'expirado');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V13.6 o atendimento passado continua como estava',
    status = 'confirmado', status) FROM public.agendamentos WHERE id = pg_temp.id('ag_passado');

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
