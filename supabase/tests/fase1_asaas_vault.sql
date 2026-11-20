-- ============================================================================
-- Testes da Fase 1 — chave Asaas no Vault e eventos de webhook
-- ----------------------------------------------------------------------------
-- Rodar:  npx supabase db query --linked -f supabase/tests/fase1_asaas_vault.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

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

-- Dados (como postgres = mesmo caminho do service_role nas Edge Functions)
DO $$
DECLARE c1 UUID; a1 UUID;
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    IF c1 IS NULL OR a1 IS NULL THEN RAISE EXCEPTION 'Rode o seed demo antes.'; END IF;
    INSERT INTO _ctx VALUES ('clinica', c1), ('admin', a1);

    PERFORM public.pagamento_salvar_segredos(c1, 'sandbox', 'chave_de_teste_abcdefghij_9876', 'token_de_teste_0123456789abcdef0123', 'wh_teste');
END $$;

-- V1: service_role lê a chave e o token de volta do Vault
SELECT pg_temp.ok('V1 segredos legíveis pelo servidor',
    (SELECT chave_api = 'chave_de_teste_abcdefghij_9876' AND webhook_token = 'token_de_teste_0123456789abcdef0123'
       FROM public.pagamento_segredos(pg_temp.id('clinica'))));

-- V2: tabela guarda só os 4 últimos dígitos
SELECT pg_temp.ok('V2 tabela sem chave em texto',
    (SELECT chave_api_final = '9876' FROM public.pagamentos_config WHERE clinica_id = pg_temp.id('clinica'))
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'pagamentos_config' AND column_name = 'chave_api'));

-- V3: admin não chama pagamento_segredos
SELECT pg_temp.como(pg_temp.id('admin'));
DO $$
BEGIN
    PERFORM public.pagamento_segredos(pg_temp.id('clinica'));
    PERFORM pg_temp.ok('V3 admin não lê segredos', false, 'chamada permitida');
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('V3 admin não lê segredos', true);
END $$;

-- V4: admin não lê o Vault direto
DO $$
BEGIN
    PERFORM 1 FROM vault.decrypted_secrets LIMIT 1;
    PERFORM pg_temp.ok('V4 admin não lê o Vault', false, 'leitura permitida');
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('V4 admin não lê o Vault', true);
END $$;

-- V5: admin edita a config, mas as colunas de segredo/webhook não mudam
UPDATE public.pagamentos_config
   SET aceita_pix = false, chave_api_secret_id = NULL, chave_api_final = '0000', webhook_id = 'outro'
 WHERE clinica_id = pg_temp.id('clinica');
RESET ROLE;
SELECT pg_temp.ok('V5 guarda das colunas de segredo',
    (SELECT aceita_pix = false AND chave_api_secret_id IS NOT NULL AND chave_api_final = '9876' AND webhook_id = 'wh_teste'
       FROM public.pagamentos_config WHERE clinica_id = pg_temp.id('clinica')));

-- V6: usuário logado não lê nem grava eventos de webhook
SELECT pg_temp.como(pg_temp.id('admin'));
DO $$
BEGIN
    PERFORM 1 FROM public.asaas_webhook_eventos LIMIT 1;
    PERFORM pg_temp.ok('V6 eventos de webhook fechados', false, 'leitura permitida');
EXCEPTION WHEN insufficient_privilege THEN
    PERFORM pg_temp.ok('V6 eventos de webhook fechados', true);
END $$;
RESET ROLE;

-- V7: idempotência — o mesmo evento não entra duas vezes
INSERT INTO public.asaas_webhook_eventos (evento_id, origem) VALUES ('c:evt_teste', 'clinica');
DO $$
BEGIN
    INSERT INTO public.asaas_webhook_eventos (evento_id, origem) VALUES ('c:evt_teste', 'clinica');
    PERFORM pg_temp.ok('V7 evento repetido recusado', false);
EXCEPTION WHEN unique_violation THEN
    PERFORM pg_temp.ok('V7 evento repetido recusado', true);
END $$;

-- V8: remover apaga os segredos do Vault e desativa
SELECT public.pagamento_remover_segredos(pg_temp.id('clinica'));
SELECT pg_temp.ok('V8 remover chave',
    (SELECT NOT ativo AND chave_api_secret_id IS NULL AND chave_api_final IS NULL
       FROM public.pagamentos_config WHERE clinica_id = pg_temp.id('clinica'))
    AND NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'asaas_api:' || pg_temp.id('clinica')));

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
