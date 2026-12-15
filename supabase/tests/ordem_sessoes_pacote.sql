-- ============================================================================
-- Testes: ordem das sessões do pacote. A sessão N fica num dia DEPOIS da
-- sessão N-1 (nem antes, nem no mesmo dia) e antes da N+1, do mesmo serviço
-- do mesmo contrato. Sessão cancelada não conta.
-- ----------------------------------------------------------------------------
-- Rodar (banco local com o seed demo):
--   psql "$DB_URL" -X -q -f supabase/tests/ordem_sessoes_pacote.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)".
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);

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
-- Agenda uma sessão do contrato (como a equipe, direto na tabela).
CREATE FUNCTION pg_temp.sessao(p_servico TEXT, p_n INT, p_quando TEXT, p_pacote TEXT DEFAULT 'k') RETURNS TEXT
LANGUAGE sql AS $$
    SELECT pg_temp.erro(format(
        $q$INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                            valor_total, status, pacote_contratado_id, sessao_numero)
           VALUES (%L, %L, %L, %L, %L, 0, 'confirmado', %L, %s)$q$,
        pg_temp.id('c1'), pg_temp.id('cli'), pg_temp.id('p1'), pg_temp.id(p_servico),
        p_quando::timestamptz, pg_temp.id(p_pacote), p_n));
$$;

DO $$
DECLARE
    c1 UUID; p1 UUID; s1 UUID; s2 UUID; k UUID; k2 UUID;
    cli UUID := '00000000-0000-4000-a000-0000000005e1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c1 AND ativo AND id <> s1 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR s1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes.';
    END IF;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', cli, 'authenticated', 'authenticated',
            'cliente.sessoes@ordem.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Sessões"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (cli, 'Cliente Sessões', 'cliente.sessoes@ordem.test', '11955550051', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (c1, cli, 'servidor')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli, 900, 6, 'ativo', true) RETURNING id INTO k;
    INSERT INTO public.pacotes_contratados (clinica_id, cliente_id, valor_pago, sessoes_totais, status, pago)
    VALUES (c1, cli, 300, 3, 'ativo', true) RETURNING id INTO k2;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('s1', s1), ('s2', s2), ('cli', cli), ('k', k), ('k2', k2);
END $$;

-- Sessão 1: quarta, 03/03/2032, 16h.
SELECT pg_temp.ok('O0 sessão 1 agendada', pg_temp.sessao('s1', 1, '2032-03-03 16:00:00-03') IS NULL);

SELECT pg_temp.ok('O1 sessão 2 no mesmo dia da sessão 1 é recusada (com o dia liberado na mensagem)',
    pg_temp.sessao('s1', 2, '2032-03-03 18:00:00-03') LIKE 'A sessão 2 precisa ser depois da sessão 1 (03/03/2032)%04/03/2032%',
    pg_temp.sessao('s1', 2, '2032-03-03 18:00:00-03'));
SELECT pg_temp.ok('O2 sessão 2 antes da sessão 1 é recusada',
    pg_temp.sessao('s1', 2, '2032-03-02 10:00:00-03') LIKE 'A sessão 2 precisa ser depois da sessão 1%');
SELECT pg_temp.ok('O3 sessão 2 no dia seguinte é aceita',
    pg_temp.sessao('s1', 2, '2032-03-04 10:00:00-03') IS NULL);

-- Remarcar a sessão 1 para o dia da sessão 2 (ou depois) não pode.
INSERT INTO _ctx SELECT 'ses1', id FROM public.agendamentos
 WHERE pacote_contratado_id = pg_temp.id('k') AND sessao_numero = 1;
INSERT INTO _ctx SELECT 'ses2', id FROM public.agendamentos
 WHERE pacote_contratado_id = pg_temp.id('k') AND sessao_numero = 2;
SELECT pg_temp.ok('O4 remarcar a sessão 1 para o dia da sessão 2 é recusado',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET data_hora = '2032-03-04 15:00:00-03' WHERE id = %L$q$, pg_temp.id('ses1')))
        LIKE 'A sessão 1 precisa ser antes da sessão 2 (04/03/2032)%');
SELECT pg_temp.ok('O5 remarcar a sessão 1 para outro dia antes da sessão 2 é aceito',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET data_hora = '2032-03-02 15:00:00-03' WHERE id = %L$q$, pg_temp.id('ses1'))) IS NULL);

-- Outro serviço do mesmo pacote tem a própria sequência.
SELECT pg_temp.ok('O6 sessão 1 de outro serviço do pacote no mesmo dia é aceita',
    pg_temp.sessao('s2', 1, '2032-03-04 14:00:00-03') IS NULL);
-- Outro contrato não interfere.
SELECT pg_temp.ok('O7 sessão de outro pacote no mesmo dia é aceita',
    pg_temp.sessao('s1', 1, '2032-03-04 16:00:00-03', 'k2') IS NULL);

-- Sessão cancelada não conta.
UPDATE public.agendamentos SET status = 'cancelado' WHERE id = pg_temp.id('ses2');
SELECT pg_temp.ok('O8 com a sessão 2 cancelada, a sessão 3 segue só a sessão 1',
    pg_temp.sessao('s1', 3, '2032-03-03 09:00:00-03') IS NULL);
SELECT pg_temp.ok('O9 reativar a sessão 2 fora de ordem é recusado',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'confirmado' WHERE id = %L$q$, pg_temp.id('ses2')))
        LIKE 'A sessão 2 precisa ser antes da sessão 3%');

-- Mudança que não mexe em data, status ou sessão passa mesmo com dado antigo fora de ordem.
ALTER TABLE public.agendamentos DISABLE TRIGGER trg_ac_ordem_sessao_pacote;
UPDATE public.agendamentos SET data_hora = '2032-03-10 10:00:00-03' WHERE id = pg_temp.id('ses1');
ALTER TABLE public.agendamentos ENABLE TRIGGER trg_ac_ordem_sessao_pacote;
SELECT pg_temp.ok('O10 atendimento antigo fora de ordem ainda aceita mudar a observação',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET observacoes = 'ok' WHERE id = %L$q$, pg_temp.id('ses1'))) IS NULL);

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
