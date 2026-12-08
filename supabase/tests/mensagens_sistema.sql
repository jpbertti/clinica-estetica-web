-- ============================================================================
-- Item 7.7: mensagens das funções numa tabela e funções quebradas em partes
-- ----------------------------------------------------------------------------
-- public.msg() devolve o texto do código com os '%' preenchidos; os textos que
-- o app e a Edge Function comparam continuam iguais; as funções auxiliares
-- fazem o mesmo que o trecho que substituíram e ficam fechadas para o app.
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/mensagens_sistema.sql
--
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."), o que desfaz os dados de teste. Passou quando a
-- mensagem diz "0 falha(s)".
--
-- Pré-requisito: seed demo (clínica bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);

CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
-- Mensagem do erro que o SQL lança (NULL se não lançar).
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END;
$$;

-- ---------------------------------------------------------------- msg()
SELECT pg_temp.ok('M1 texto do código', public.msg('fidelidade.pontos_insuficientes') = 'Pontos insuficientes.');
SELECT pg_temp.ok('M2 preenche o %', m = 'Slug minha-clinica já está em uso. Escolha outro.', m)
  FROM (SELECT public.msg('cadastro.slug_em_uso', 'minha-clinica') AS m) x;
SELECT pg_temp.ok('M3 argumento nulo vira <NULL>, como no RAISE', m = 'Tipo de usuário não permitido: <NULL>', m)
  FROM (SELECT public.msg('cadastro.tipo_nao_permitido', NULL) AS m) x;
SELECT pg_temp.ok('M4 % no argumento não é preenchido de novo', m = 'Slug 50% já está em uso. Escolha outro.', m)
  FROM (SELECT public.msg('cadastro.slug_em_uso', '50%') AS m) x;
SELECT pg_temp.ok('M5 código sem texto volta o código', public.msg('nao.existe') = 'nao.existe');
UPDATE public.mensagens_sistema SET texto = 'Faltam pontos.' WHERE codigo = 'fidelidade.pontos_insuficientes';
SELECT pg_temp.ok('M6 trocar o texto é um UPDATE, sem mexer na função',
                  public.msg('fidelidade.pontos_insuficientes') = 'Faltam pontos.');
UPDATE public.mensagens_sistema SET texto = 'Pontos insuficientes.' WHERE codigo = 'fidelidade.pontos_insuficientes';

-- ---------------------------------------------------------------- privilégios
SELECT pg_temp.ok('P1 ' || r || ' não lê a tabela de mensagens direto',
                  NOT has_table_privilege(r, 'public.mensagens_sistema', 'SELECT'))
  FROM unnest(ARRAY['anon', 'authenticated']) r;
SELECT pg_temp.ok('P2 ' || r || ' não executa ' || f, NOT has_function_privilege(r, f, 'EXECUTE'))
  FROM unnest(ARRAY['anon', 'authenticated']) r,
       unnest(ARRAY['public.fn_criar_usuario_auth(text, text, jsonb)',
                    'public.fn_exigir_email_livre(text)']) f;
SELECT pg_temp.ok('P3 ' || r || ' executa o msg() (gatilhos rodam como o app)',
                  has_function_privilege(r, 'public.msg(text, text[])', 'EXECUTE'))
  FROM unnest(ARRAY['anon', 'authenticated']) r;

-- ---------------------------------------------------------------- cadastros
SELECT pg_temp.ok('C1 e-mail já usado: mesmo texto de antes', e = 'E-mail já cadastrado.', e)
  FROM (SELECT pg_temp.erro(format(
      'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L)',
      upper((SELECT email FROM public.perfis WHERE email IS NOT NULL LIMIT 1)), 'segredo123', 'Dona',
      'Nova', 'nova-clinica-7-7', (SELECT id FROM public.planos_assinatura WHERE ativo LIMIT 1))) AS e) x;
SELECT pg_temp.ok('C2 slug em uso: mesmo texto de antes', e = 'Slug bella-estetica já está em uso. Escolha outro.', e)
  FROM (SELECT pg_temp.erro(format(
      'SELECT public.register_clinic_owner(%L, %L, %L, NULL, %L, %L, NULL, NULL, NULL, %L)',
      'nova-7-7@teste.local', 'segredo123', 'Dona', 'Nova', 'bella-estetica',
      (SELECT id FROM public.planos_assinatura WHERE ativo LIMIT 1))) AS e) x;

DO $$
DECLARE
    r JSONB;
BEGIN
    r := public.register_clinic_owner('  Nova-7-7@Teste.Local ', 'segredo123', 'Dona Nova', NULL, 'Nova 7.7',
                                      'nova-clinica-7-7', NULL, NULL, NULL,
                                      (SELECT id FROM public.planos_assinatura WHERE ativo LIMIT 1));
    PERFORM pg_temp.ok('C3 cadastro da clínica cria o usuário no auth, com o e-mail normalizado',
        EXISTS (SELECT 1 FROM auth.users u WHERE u.id = (r->>'user_id')::uuid AND u.email = 'nova-7-7@teste.local'
                  AND u.raw_user_meta_data->>'tipo' = 'admin'));
    PERFORM pg_temp.ok('C4 e a identidade de e-mail',
        EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = (r->>'user_id')::uuid AND i.provider = 'email'));
    PERFORM pg_temp.ok('C5 a senha confere',
        EXISTS (SELECT 1 FROM auth.users u WHERE u.id = (r->>'user_id')::uuid
                  AND u.encrypted_password = extensions.crypt('segredo123', u.encrypted_password)));
    PERFORM pg_temp.ok('C6 dono vira admin da clínica nova',
        EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                 WHERE pc.profissional_id = (r->>'user_id')::uuid AND pc.clinica_id = (r->>'clinica_id')::uuid
                   AND pc.papel = 'admin'));
END $$;

SELECT pg_temp.ok('C7 sem login e sem clínica: sem permissão, com o código de antes', e = 'Sem permissão para cadastrar usuário nesta clínica.', e)
  FROM (SELECT pg_temp.erro($q$SELECT public.register_user_as_admin('x-7-7@teste.local', 'segredo123', 'X', 'cliente')$q$) AS e) x;

-- ---------------------------------------------------------------- agendamento
DO $$
DECLARE
    a public.agendamentos;
    novo public.agendamentos;
    r public.agendamentos;
BEGIN
    -- Linha em memória: o seed não tem agendamentos.
    a.id := gen_random_uuid();
    a.status := 'confirmado';
    a.valor_total := 150;
    a.pago := true;
    a.valor_pago := 150;
    a.forma_pagamento := 'pix';
    a.parcelas := 3;
    a.desconto_valor := 10;
    a.desconto_motivo := 'antes';
    a.reembolso_pendente := true;
    a.observacoes := 'obs';

    r := public.fn_agendamento_sem_pagamento(a);
    PERFORM pg_temp.ok('A1 sem pagamento: zera pagamento, desconto e reembolso',
        NOT r.pago AND r.valor_pago = 0 AND r.forma_pagamento IS NULL AND r.parcelas = 1
        AND r.desconto_valor = 0 AND r.desconto_motivo IS NULL AND NOT r.reembolso_pendente);
    PERFORM pg_temp.ok('A2 sem pagamento: o resto fica',
        r.id = a.id AND r.status = 'confirmado' AND r.valor_total = 150 AND r.observacoes = 'obs');

    novo := a;
    novo.pago := false;
    novo.valor_total := 999;
    novo.desconto_motivo := 'mudou';
    novo.observacoes := 'obs nova';
    r := public.fn_agendamento_mantem_pagamento(novo, a);
    PERFORM pg_temp.ok('A3 mantém pagamento: pagamento, valor e desconto voltam ao de antes',
        r.pago AND r.valor_total = 150 AND r.desconto_motivo = 'antes');
    PERFORM pg_temp.ok('A4 mantém pagamento: o resto da mudança fica', r.observacoes = 'obs nova');
END $$;

-- ---------------------------------------------------------------- fidelidade
SELECT pg_temp.ok('F1 desconto percentual', public.fn_desconto_recompensa('desconto_percentual', 10, 200) = 20);
SELECT pg_temp.ok('F2 percentual acima de 100 vale 100', public.fn_desconto_recompensa('desconto_percentual', 150, 80) = 80);
SELECT pg_temp.ok('F3 crédito limitado ao valor', public.fn_desconto_recompensa('credito_reais', 50, 30) = 30);
SELECT pg_temp.ok('F4 serviço grátis zera', public.fn_desconto_recompensa('servico_gratis', NULL, 120) = 120);
SELECT pg_temp.ok('F5 brinde e produto não mexem no valor',
                  public.fn_desconto_recompensa('brinde', 10, 120) = 0
                  AND public.fn_desconto_recompensa('produto_gratis', 10, 120) = 0);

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
