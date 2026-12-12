-- ============================================================================
-- Auditoria 12/12, V1 e V3: comissão, observações e "ativo" são do vínculo
-- ----------------------------------------------------------------------------
-- A Ana atende na Bella e na Renova. O admin da Renova não pode desligar a Ana
-- da Bella, mudar a comissão que a Bella paga nem ler o que a Bella anotou.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_v1_dados_do_vinculo.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica, renova).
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
CREATE FUNCTION pg_temp.vinculo(p_prof TEXT, p_clinica TEXT) RETURNS public.profissional_clinicas
LANGUAGE sql AS $$
    SELECT * FROM public.profissional_clinicas
     WHERE profissional_id = pg_temp.id(p_prof) AND clinica_id = pg_temp.id(p_clinica);
$$;

DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; a2 UUID; ana UUID; so1 UUID; s1 UUID; s2 UUID; cli UUID; ag UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO ana FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO so1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo AND pc.profissional_id <> ana
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 ORDER BY 1 LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 ORDER BY 1 LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR a2 IS NULL OR ana IS NULL OR so1 IS NULL
       OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    -- A Ana passa a atender também na Renova. Cada clínica com a sua comissão
    -- e a sua observação.
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
    VALUES (ana, c2, 'profissional', true)
    ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET ativo = true, papel = 'profissional';
    UPDATE public.profissional_clinicas
       SET comissao_agendamentos_percentual = 40, comissao_produtos_percentual = 8,
           observacoes_internas = '[Bella] nota sigilosa'
     WHERE profissional_id = ana AND clinica_id = c1;
    UPDATE public.profissional_clinicas
       SET comissao_agendamentos_percentual = 10, comissao_produtos_percentual = 2,
           observacoes_internas = '[Renova] nota da Renova'
     WHERE profissional_id = ana AND clinica_id = c2;
    UPDATE public.perfis SET ativo = true, nome_completo = 'Ana Compartilhada' WHERE id = ana;

    -- Cliente das duas clínicas, para os atendimentos.
    cli := '00000000-0000-4000-a000-0000000000e1';
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.v1@auditoria.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Cliente V1', 'cliente.v1@auditoria.test', 'cliente') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'servidor'), (c2, cli, 'servidor') ON CONFLICT DO NOTHING;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('a2', a2), ('ana', ana), ('so1', so1),
                            ('s1', s1), ('s2', s2), ('cli', cli);
END $$;

-- ── V1: a Renova tenta mexer no perfil global da Ana ───────────────────────
SELECT pg_temp.como(pg_temp.id('a2'));
UPDATE public.perfis SET ativo = false, nome_completo = 'Invadida pela Renova'
 WHERE id = pg_temp.id('ana');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V1.1 admin da Renova não desativa a conta da Ana', ativo, ativo::text)
  FROM public.perfis WHERE id = pg_temp.id('ana');
SELECT pg_temp.ok('V1.2 nem muda o nome dela (vale nas duas clínicas)',
    nome_completo = 'Ana Compartilhada', nome_completo)
  FROM public.perfis WHERE id = pg_temp.id('ana');

SELECT pg_temp.como(pg_temp.id('ana'));
SELECT pg_temp.ok('V1.3 a Ana continua com acesso à Bella', public.is_clinic_member(pg_temp.id('c1')));
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- A Renova tenta mudar a comissão que a Bella paga (linha da Bella no vínculo).
SELECT pg_temp.como(pg_temp.id('a2'));
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 0, ativo = false
 WHERE profissional_id = pg_temp.id('ana') AND clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V1.4 Renova não mexe no vínculo da Ana com a Bella',
    (pg_temp.vinculo('ana', 'c1')).comissao_agendamentos_percentual = 40 AND (pg_temp.vinculo('ana', 'c1')).ativo,
    (pg_temp.vinculo('ana', 'c1')).comissao_agendamentos_percentual::text);

-- O que a Renova pode: desativar a Ana e mudar a comissão só na Renova.
SELECT pg_temp.como(pg_temp.id('a2'));
UPDATE public.profissional_clinicas SET comissao_agendamentos_percentual = 15, ativo = false
 WHERE profissional_id = pg_temp.id('ana') AND clinica_id = pg_temp.id('c2');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V1.5 Renova ajusta comissão e desativa a Ana só na Renova',
    (pg_temp.vinculo('ana', 'c2')).comissao_agendamentos_percentual = 15 AND NOT (pg_temp.vinculo('ana', 'c2')).ativo);
SELECT pg_temp.como(pg_temp.id('ana'));
SELECT pg_temp.ok('V1.6 desativada na Renova, a Ana segue com acesso à Bella',
    public.is_clinic_member(pg_temp.id('c1')) AND NOT public.is_clinic_member(pg_temp.id('c2')));
RESET ROLE;
SELECT pg_temp.sem_jwt();
UPDATE public.profissional_clinicas SET ativo = true
 WHERE profissional_id = pg_temp.id('ana') AND clinica_id = pg_temp.id('c2');

-- Profissional só da Bella: o admin da Bella continua editando o perfil dela.
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.perfis SET cargo = 'Cargo V1' WHERE id = pg_temp.id('so1');
UPDATE public.perfis SET cargo = 'Cargo invadido' WHERE id = pg_temp.id('ana');
RESET ROLE;
SELECT pg_temp.sem_jwt();
SELECT pg_temp.ok('V1.7 admin edita o perfil de quem é só da clínica dele',
    cargo = 'Cargo V1', cargo) FROM public.perfis WHERE id = pg_temp.id('so1');
SELECT pg_temp.ok('V1.8 nem a Bella edita o perfil de quem também é da Renova',
    cargo IS DISTINCT FROM 'Cargo invadido', cargo) FROM public.perfis WHERE id = pg_temp.id('ana');

-- ── comissão calculada pelo vínculo de cada clínica ────────────────────────
DO $$
DECLARE ag1 UUID; ag2 UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('ana'), pg_temp.id('s1'),
            date_trunc('day', now()) + interval '61 days 3 hours 7 minutes', 100, 'confirmado')
    RETURNING id INTO ag1;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (pg_temp.id('c2'), pg_temp.id('cli'), pg_temp.id('ana'), pg_temp.id('s2'),
            date_trunc('day', now()) + interval '62 days 3 hours 7 minutes', 100, 'confirmado')
    RETURNING id INTO ag2;
    INSERT INTO _ctx VALUES ('ag1', ag1), ('ag2', ag2);
END $$;
SELECT pg_temp.ok('V1.9 atendimento na Bella usa a comissão da Bella (40%)',
    valor_comissao = 40, valor_comissao::text) FROM public.agendamentos WHERE id = pg_temp.id('ag1');
SELECT pg_temp.ok('V1.10 atendimento na Renova usa a comissão da Renova (15%)',
    valor_comissao = 15, valor_comissao::text) FROM public.agendamentos WHERE id = pg_temp.id('ag2');

-- ── V3: dados internos só da clínica de quem pergunta ──────────────────────
SELECT pg_temp.como(pg_temp.id('a2'));
SELECT pg_temp.ok('V3.1 Renova não lê os dados da Ana na Bella',
    NOT EXISTS (SELECT 1 FROM public.perfis_dados_internos(ARRAY[pg_temp.id('ana')], pg_temp.id('c1'))));
SELECT pg_temp.ok('V3.2 Renova lê só a própria observação e comissão',
    observacoes_internas = '[Renova] nota da Renova' AND comissao_agendamentos_percentual = 15,
    observacoes_internas)
  FROM public.perfis_dados_internos(ARRAY[pg_temp.id('ana')], pg_temp.id('c2'));
SELECT pg_temp.ok('V3.3 sem clínica, não vem dado interno de ninguém',
    NOT EXISTS (SELECT 1 FROM public.perfis_dados_internos(ARRAY[pg_temp.id('ana')])
                 WHERE comissao_agendamentos_percentual IS NOT NULL OR observacoes_internas IS NOT NULL));
DO $$ BEGIN
    PERFORM observacoes_internas FROM public.profissional_clinicas WHERE profissional_id = pg_temp.id('ana');
    PERFORM pg_temp.ok('V3.4 observação não se lê direto na tabela', false);
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('V3.4 observação não se lê direto na tabela', true);
END $$;
SELECT pg_temp.ok('V3.5 colunas do vínculo que o app usa seguem legíveis',
    EXISTS (SELECT papel, ativo, permissoes FROM public.profissional_clinicas
             WHERE clinica_id = pg_temp.id('c2')));
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- A própria Ana vê a comissão dela, mas não a observação da clínica.
SELECT pg_temp.como(pg_temp.id('ana'));
SELECT pg_temp.ok('V3.6 a profissional vê a própria comissão na clínica, sem a observação',
    comissao_agendamentos_percentual = 40 AND observacoes_internas IS NULL,
    COALESCE(observacoes_internas, 'sem observação'))
  FROM public.perfis_dados_internos(ARRAY[pg_temp.id('ana')], pg_temp.id('c1'));
RESET ROLE;
SELECT pg_temp.sem_jwt();

-- ── relatório de comissão ──────────────────────────────────────────────────
UPDATE public.agendamentos SET pago = true, valor_pago = 100, data_pagamento = now(), status = 'concluido'
 WHERE id IN (pg_temp.id('ag1'), pg_temp.id('ag2'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('V1.11 relatório da Bella usa a comissão da Bella',
    (r->>'pct_atendimentos')::NUMERIC = 40 AND (r->>'atendimentos')::NUMERIC = 40, r::text)
  FROM public.relatorio_comissao_profissional(pg_temp.id('c1'), pg_temp.id('ana'),
                                              now() - interval '1 year', now() + interval '1 year') r;
RESET ROLE;
SELECT pg_temp.sem_jwt();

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
