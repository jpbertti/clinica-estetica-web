-- ============================================================================
-- Segurança C11: políticas do storage
-- ----------------------------------------------------------------------------
-- As políticas genéricas "Storage: * autenticado" deixavam qualquer conta
-- logada (até um cliente recém-cadastrado) apagar as imagens públicas de
-- todas as clínicas e gravar no bucket privado antes-depois, inclusive na
-- pasta de outra clínica. O paciente também apagava as próprias fotos
-- clínicas, que só a equipe pode excluir.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c11_storage.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

-- Versões novas do storage barram DELETE direto em SQL; aqui só vale a RLS.
SELECT set_config('storage.allow_delete_query', 'true', true);

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON _ctx TO authenticated;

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
-- Linhas afetadas por um comando (-1 se deu erro).
CREATE FUNCTION pg_temp.linhas(p_sql TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    RETURN -1;
END;
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; a1 UUID; a2 UUID;
    u3 UUID := '00000000-0000-4000-a000-0000000004d1';  -- cliente sem clínica
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO a2 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR a2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u3, 'authenticated', 'authenticated',
            'cliente.c11@seguranca.test', '', now(), now(), now(), '{}', '{}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u3, 'Cliente C11', 'cliente.c11@seguranca.test', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO storage.buckets (id, name, public) VALUES ('antes-depois', 'antes-depois', false)
    ON CONFLICT (id) DO NOTHING;

    -- Logo da renova (enviado pelo admin da renova) e foto clínica do paciente u3.
    INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
    VALUES ('perfis', 'c11_logo_renova.png', a2, a2::text),
           ('antes-depois', c1 || '/' || u3 || '/00000000-0000-4000-a000-0000000004f1/antes-x.jpg', a1, a1::text);

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('a2', a2), ('u3', u3);
END $$;

-- ---------------------------------------------------------------------------
-- Cliente qualquer
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('u3'));
SELECT pg_temp.ok('S1 cliente não apaga o logo de uma clínica',
    pg_temp.linhas($q$DELETE FROM storage.objects WHERE bucket_id = 'perfis' AND name = 'c11_logo_renova.png'$q$) <= 0);
SELECT pg_temp.ok('S2 cliente não grava no antes-depois de outra clínica',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('antes-depois', %L, %L, %L)$q$,
        pg_temp.id('c2') || '/x/y/plantado.jpg', pg_temp.id('u3'), pg_temp.id('u3')::text)) <= 0);
SELECT pg_temp.ok('S3 paciente não apaga a própria foto clínica',
    pg_temp.linhas(format($q$DELETE FROM storage.objects WHERE bucket_id = 'antes-depois' AND name LIKE %L$q$,
        pg_temp.id('c1') || '/' || pg_temp.id('u3') || '/%')) <= 0);
SELECT pg_temp.ok('S4 cliente não altera arquivo de outra pessoa',
    pg_temp.linhas($q$UPDATE storage.objects SET metadata = '{"x":1}' WHERE bucket_id = 'perfis' AND name = 'c11_logo_renova.png'$q$) <= 0);
-- Item 2.7: a foto de perfil vai na pasta da própria pessoa ({user_id}/...).
SELECT pg_temp.ok('S5 cliente ainda envia a própria foto de perfil',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('perfis', %L, %L, %L)$q$,
        pg_temp.id('u3') || '/avatar_c11.png', pg_temp.id('u3'), pg_temp.id('u3')::text)) = 1);
SELECT pg_temp.ok('S6 cliente troca e apaga o próprio arquivo',
    pg_temp.linhas(format($q$UPDATE storage.objects SET metadata = '{"x":1}' WHERE bucket_id = 'perfis' AND name = %L$q$,
        pg_temp.id('u3') || '/avatar_c11.png')) = 1
    AND pg_temp.linhas(format($q$DELETE FROM storage.objects WHERE bucket_id = 'perfis' AND name = %L$q$,
        pg_temp.id('u3') || '/avatar_c11.png')) = 1);
SELECT pg_temp.ok('S12 sem pasta, o envio é recusado (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('perfis', %L, %L, %L)$q$,
        'solto.png', pg_temp.id('u3'), pg_temp.id('u3')::text)) <= 0);
SELECT pg_temp.ok('S13 cliente não envia na pasta de outra pessoa (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('avaliacoes', %L, %L, %L)$q$,
        pg_temp.id('a1') || '/foto.jpg', pg_temp.id('u3'), pg_temp.id('u3')::text)) <= 0);
SELECT pg_temp.ok('S14 cliente envia foto de avaliação na própria pasta (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('avaliacoes', %L, %L, %L)$q$,
        pg_temp.id('u3') || '/foto.jpg', pg_temp.id('u3'), pg_temp.id('u3')::text)) = 1);
SELECT pg_temp.ok('S15 cliente não envia imagem de serviço de uma clínica (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('servicos', %L, %L, %L)$q$,
        pg_temp.id('c1') || '/procedimento.jpg', pg_temp.id('u3'), pg_temp.id('u3')::text)) <= 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Admin de outra clínica
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('S7 admin da bella não apaga o logo da renova',
    pg_temp.linhas($q$DELETE FROM storage.objects WHERE bucket_id = 'perfis' AND name = 'c11_logo_renova.png'$q$) <= 0);
SELECT pg_temp.ok('S8 equipe ainda grava no antes-depois da própria clínica',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('antes-depois', %L, %L, %L)$q$,
        pg_temp.id('c1') || '/' || pg_temp.id('u3') || '/s/depois.jpg', pg_temp.id('a1'), pg_temp.id('a1')::text)) = 1);
SELECT pg_temp.ok('S16 admin envia imagem de serviço na pasta da própria clínica (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('servicos', %L, %L, %L)$q$,
        pg_temp.id('c1') || '/procedimento.jpg', pg_temp.id('a1'), pg_temp.id('a1')::text)) = 1);
SELECT pg_temp.ok('S17 admin não envia na pasta de outra clínica (2.7)',
    pg_temp.linhas(format($q$INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES ('promocoes', %L, %L, %L)$q$,
        pg_temp.id('c2') || '/promo.jpg', pg_temp.id('a1'), pg_temp.id('a1')::text)) <= 0);
SELECT pg_temp.ok('S18 admin não move o próprio arquivo para a pasta de outra clínica (2.7)',
    pg_temp.linhas(format($q$UPDATE storage.objects SET name = %L WHERE bucket_id = 'servicos' AND name = %L$q$,
        pg_temp.id('c2') || '/procedimento.jpg', pg_temp.id('c1') || '/procedimento.jpg')) <= 0);
SELECT pg_temp.ok('S9 equipe ainda apaga foto do antes-depois da própria clínica',
    pg_temp.linhas(format($q$DELETE FROM storage.objects WHERE bucket_id = 'antes-depois' AND name = %L$q$,
        pg_temp.id('c1') || '/' || pg_temp.id('u3') || '/s/depois.jpg')) = 1);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);

SELECT pg_temp.ok('S10 logo da renova segue no lugar',
    EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'perfis' AND name = 'c11_logo_renova.png'));
SELECT pg_temp.ok('S19 buckets públicos só com imagem de até 5 MB (2.7)',
    count(*) = 6 AND bool_and(file_size_limit = 5242880
                              AND allowed_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
                              AND cardinality(allowed_mime_types) = 4),
    string_agg(id || ':' || COALESCE(file_size_limit::text, '-'), ', '))
  FROM storage.buckets WHERE id IN ('perfis', 'servicos', 'produtos', 'promocoes', 'avaliacoes', 'clinicas');
SELECT pg_temp.ok('S11 nada foi plantado na pasta da renova',
    NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'antes-depois' AND name LIKE pg_temp.id('c2') || '/%'));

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
