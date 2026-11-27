-- ============================================================================
-- Segurança C12 e C32: termo, fotos e ficha só para cliente da clínica
-- ----------------------------------------------------------------------------
-- C32: membro de qualquer clínica gravava um termo "assinado" (com data
--      antiga) para qualquer pessoa, que não conseguia apagar. O mesmo valia
--      para álbuns de fotos.
-- C12: qualquer cliente criava ficha de anamnese em qualquer clínica, ligada
--      ao atendimento de outro paciente.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c12_c32_registros_cliente.sql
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

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; c2 UUID; p1 UUID; v1 UUID; s1 UUID; s2 UUID;
    cli1 UUID := '00000000-0000-4000-a000-0000000012a1';  -- cliente da bella
    cli2 UUID := '00000000-0000-4000-a000-0000000012a2';  -- só da renova
    cli3 UUID := '00000000-0000-4000-a000-0000000012a3';  -- outro cliente da bella
    ag_b UUID; ag_r UUID; ag_c3 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR c2 IS NULL OR p1 IS NULL OR v1 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli1, 'authenticated', 'authenticated',
            'cliente1.c12@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Um"}'),
           ('00000000-0000-0000-0000-000000000000', cli2, 'authenticated', 'authenticated',
            'cliente2.c12@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Dois"}'),
           ('00000000-0000-0000-0000-000000000000', cli3, 'authenticated', 'authenticated',
            'cliente3.c12@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Tres"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli1, 'Cliente Um', 'cliente1.c12@seguranca.test', '11955550121', 'cliente'),
           (cli2, 'Cliente Dois', 'cliente2.c12@seguranca.test', '11955550122', 'cliente'),
           (cli3, 'Cliente Tres', 'cliente3.c12@seguranca.test', '11955550123', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';

    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli1, p1, s1, timestamptz '2032-05-03 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag_b;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, cli2, v1, s2, timestamptz '2032-05-04 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag_r;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c1, cli3, p1, s1, timestamptz '2032-05-05 09:00:00-03', 100, 'confirmado') RETURNING id INTO ag_c3;

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('p1', p1), ('v1', v1),
                            ('cli1', cli1), ('cli2', cli2), ('cli3', cli3),
                            ('ag_b', ag_b), ('ag_r', ag_r), ('ag_c3', ag_c3);
END $$;

-- ---------------------------------------------------------------------------
-- T. C32: termo assinado
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.termos_assinados (clinica_id, cliente_id, titulo, conteudo_snapshot,
                                             assinante_nome, assinatura_imagem)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli2'), 'Termo', 'x', 'Cliente Dois', 'data:image/png;base64,AA==');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('T1 não grava termo para quem não é cliente da clínica', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.termos_assinados (clinica_id, cliente_id, agendamento_id, titulo, conteudo_snapshot,
                                             assinante_nome, assinatura_imagem)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('ag_r'), 'Termo', 'x', 'Cliente Um',
                'data:image/png;base64,AA==');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('T2 não liga o termo a atendimento de outra clínica', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.termos_assinados (clinica_id, cliente_id, agendamento_id, titulo, conteudo_snapshot,
                                             assinante_nome, assinatura_imagem)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('ag_c3'), 'Termo', 'x', 'Cliente Um',
                'data:image/png;base64,AA==');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('T3 não liga o termo ao atendimento de outro paciente', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.termos_assinados (clinica_id, cliente_id, profissional_id, titulo, conteudo_snapshot,
                                             assinante_nome, assinatura_imagem)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('v1'), 'Termo', 'x', 'Cliente Um',
                'data:image/png;base64,AA==');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('T4 profissional do termo precisa ser da clínica', v_err IS NOT NULL);

    -- Termo legítimo, mas com data de assinatura antiga.
    v_err := NULL;
    BEGIN
        INSERT INTO public.termos_assinados (clinica_id, cliente_id, profissional_id, agendamento_id, titulo,
                                             conteudo_snapshot, assinante_nome, assinatura_imagem,
                                             assinado_em, criado_em)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('ag_b'), 'Termo', 'x',
                'Cliente Um', 'data:image/png;base64,AA==', now() - interval '400 days', now() - interval '400 days')
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('termo', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('T5 termo do cliente da clínica continua sendo gravado', v_err IS NULL, v_err);
END $$;
RESET ROLE;
SELECT pg_temp.ok('T6 data de assinatura é a da gravação, não a enviada',
                  count(*) = 1 AND bool_and(assinado_em > now() - interval '1 day'
                                            AND criado_em > now() - interval '1 day'),
                  format('linhas=%s', count(*)))
  FROM public.termos_assinados WHERE id = pg_temp.id('termo');

-- ---------------------------------------------------------------------------
-- F. C32 (variante): álbum de fotos
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, titulo)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli2'), 'Álbum');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('F1 não cria álbum para quem não é cliente da clínica', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, agendamento_id, titulo)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('ag_b'), 'Álbum')
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('album', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('F2 álbum do cliente da clínica continua sendo criado', v_err IS NULL, v_err);

    BEGIN
        UPDATE public.fotos_sessoes SET cliente_id = pg_temp.id('cli2') WHERE id = pg_temp.id('album');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    v_err := NULL;
    BEGIN
        UPDATE public.fotos_sessoes SET agendamento_id = pg_temp.id('ag_c3') WHERE id = pg_temp.id('album');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('F3 não troca o álbum para o atendimento de outro paciente', v_err IS NOT NULL);
END $$;
RESET ROLE;
SELECT pg_temp.ok('F4 álbum não muda de cliente',
                  cliente_id = pg_temp.id('cli1') AND agendamento_id = pg_temp.id('ag_b'))
  FROM public.fotos_sessoes WHERE id = pg_temp.id('album');

-- ---------------------------------------------------------------------------
-- A. C12: ficha de anamnese
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli2'));
DO $$
DECLARE v_err TEXT;
BEGIN
    BEGIN
        INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, tipo, modelo_nome, respostas_cliente)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli2'), 'facial', 'Ficha forjada', '{"alergias":"nenhuma"}');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('A1 cliente não cria ficha em clínica onde não é atendido', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, agendamento_id, tipo, modelo_nome, respostas_cliente)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli2'), pg_temp.id('ag_b'), 'facial', 'Ficha forjada',
                '{"alergias":"nenhuma"}');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('A2 cliente não liga ficha ao atendimento de outro paciente', v_err IS NOT NULL);
END $$;
RESET ROLE;

SELECT pg_temp.como(pg_temp.id('p1'));
DO $$
DECLARE v_err TEXT; v_id UUID;
BEGIN
    BEGIN
        INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, agendamento_id, tipo)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('ag_c3'), 'facial');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('A3 equipe não liga ficha ao atendimento de outro paciente', v_err IS NOT NULL);

    v_err := NULL;
    BEGIN
        INSERT INTO public.fichas_anamnese (clinica_id, cliente_id, profissional_id, agendamento_id, tipo)
        VALUES (pg_temp.id('c1'), pg_temp.id('cli1'), pg_temp.id('p1'), pg_temp.id('ag_b'), 'facial')
        RETURNING id INTO v_id;
        INSERT INTO _ctx VALUES ('ficha', v_id);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    PERFORM pg_temp.ok('A4 equipe cria ficha do cliente normalmente', v_err IS NULL, v_err);

    BEGIN
        UPDATE public.fichas_anamnese SET cliente_id = pg_temp.id('cli3') WHERE id = pg_temp.id('ficha');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
END $$;
RESET ROLE;
SELECT pg_temp.ok('A5 ficha não muda de cliente', cliente_id = pg_temp.id('cli1'))
  FROM public.fichas_anamnese WHERE id = pg_temp.id('ficha');

-- O próprio cliente continua preenchendo a parte dele.
SELECT pg_temp.como(pg_temp.id('cli1'));
UPDATE public.fichas_anamnese SET respostas_cliente = '{"alergias":"dipirona"}'::jsonb
 WHERE id = pg_temp.id('ficha');
RESET ROLE;
SELECT pg_temp.ok('A6 cliente preenche a própria ficha', respostas_cliente ->> 'alergias' = 'dipirona')
  FROM public.fichas_anamnese WHERE id = pg_temp.id('ficha');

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
