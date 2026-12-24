-- ============================================================================
-- CPF e data de nascimento entram uma vez só (24/12)
-- ----------------------------------------------------------------------------
-- A própria pessoa preenche o CPF e a data de nascimento quando estão vazios;
-- depois, pelo app, não muda mais. O resto do perfil segue editável, e os
-- caminhos do servidor (SECURITY DEFINER) continuam gravando.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/perfil_cpf_nascimento_fixos.sql
--
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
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
CREATE FUNCTION pg_temp.perfil(p_id UUID) RETURNS public.perfis LANGUAGE sql STABLE AS $$
    SELECT * FROM public.perfis WHERE id = p_id;
$$;

-- Duas clientes de teste: u1 começa vazia, u2 já com CPF e data.
DO $$
DECLARE
    u1 UUID := '00000000-0000-4000-a000-0000000c1f01';
    u2 UUID := '00000000-0000-4000-a000-0000000c1f02';
BEGIN
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', u1, 'authenticated', 'authenticated',
            'cpf.fixo1@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cpf Fixo Um"}'),
           ('00000000-0000-0000-0000-000000000000', u2, 'authenticated', 'authenticated',
            'cpf.fixo2@exemplo.com', '', now(), now(), now(), '{}', '{"full_name":"Cpf Fixo Dois"}');
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (u1, 'Cpf Fixo Um', 'cpf.fixo1@exemplo.com', 'cliente'),
           (u2, 'Cpf Fixo Dois', 'cpf.fixo2@exemplo.com', 'cliente')
    ON CONFLICT (id) DO NOTHING;
    UPDATE public.perfis SET cpf = NULL, data_nascimento = NULL WHERE id = u1;
    UPDATE public.perfis SET cpf = '52998224725', data_nascimento = DATE '1990-05-10' WHERE id = u2;
END $$;

-- ---------------------------------------------------------------------------
-- A. Quem está vazio preenche uma vez
-- ---------------------------------------------------------------------------
SELECT pg_temp.como('00000000-0000-4000-a000-0000000c1f01');
UPDATE public.perfis SET cpf = '11144477735', data_nascimento = DATE '1991-03-04'
 WHERE id = auth.uid();
RESET ROLE;
SELECT pg_temp.ok('A1 a própria pessoa preenche CPF e data vazios',
    p.cpf = '11144477735' AND p.data_nascimento = DATE '1991-03-04',
    format('cpf=%s nasc=%s', p.cpf, p.data_nascimento))
  FROM pg_temp.perfil('00000000-0000-4000-a000-0000000c1f01') p;

-- ---------------------------------------------------------------------------
-- B. Depois de preenchidos, não mudam pelo app
-- ---------------------------------------------------------------------------
SELECT pg_temp.como('00000000-0000-4000-a000-0000000c1f01');
SELECT pg_temp.ok('B1 trocar CPF e data já preenchidos não dá erro',
    pg_temp.erro($q$UPDATE public.perfis SET cpf = '52998224725', data_nascimento = '1980-01-01',
                    nome_completo = 'Cpf Fixo Um Novo' WHERE id = auth.uid()$q$) IS NULL);
SELECT pg_temp.como('00000000-0000-4000-a000-0000000c1f02');
UPDATE public.perfis SET cpf = '11144477735' WHERE id = auth.uid();
UPDATE public.perfis SET data_nascimento = DATE '1985-12-31' WHERE id = auth.uid();
UPDATE public.perfis SET cpf = NULL, data_nascimento = NULL WHERE id = auth.uid();
RESET ROLE;
SELECT pg_temp.ok('B2 ... e os dois continuam como estavam',
    p.cpf = '11144477735' AND p.data_nascimento = DATE '1991-03-04',
    format('cpf=%s nasc=%s', p.cpf, p.data_nascimento))
  FROM pg_temp.perfil('00000000-0000-4000-a000-0000000c1f01') p;
SELECT pg_temp.ok('B3 o resto do perfil segue editável',
    p.nome_completo = 'Cpf Fixo Um Novo', p.nome_completo)
  FROM pg_temp.perfil('00000000-0000-4000-a000-0000000c1f01') p;
SELECT pg_temp.ok('B4 nem apagar nem trocar um por vez muda o que já tinha',
    p.cpf = '52998224725' AND p.data_nascimento = DATE '1990-05-10',
    format('cpf=%s nasc=%s', p.cpf, p.data_nascimento))
  FROM pg_temp.perfil('00000000-0000-4000-a000-0000000c1f02') p;

-- ---------------------------------------------------------------------------
-- C. Fora do app (servidor, suporte) continua gravando
-- ---------------------------------------------------------------------------
UPDATE public.perfis SET cpf = '39053344705', data_nascimento = DATE '1970-01-01'
 WHERE id = '00000000-0000-4000-a000-0000000c1f02';
SELECT pg_temp.ok('C1 o servidor ainda corrige CPF e data',
    p.cpf = '39053344705' AND p.data_nascimento = DATE '1970-01-01',
    format('cpf=%s nasc=%s', p.cpf, p.data_nascimento))
  FROM pg_temp.perfil('00000000-0000-4000-a000-0000000c1f02') p;

-- Resultado (o erro desfaz tudo). As falhas vêm primeiro.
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
