-- ============================================================================
-- Item 13.2, PR A: política de faltas
-- ----------------------------------------------------------------------------
-- Política (só o admin grava, todos leem), contador de faltas (12 meses,
-- desconsiderar, liberar), sinal exigido na reserva da cliente e o cron que
-- cancela sem pagamento, bloqueio da reserva e da lista de espera, taxa de
-- cancelamento fora do prazo (app e link do lembrete), taxa na falta, taxa
-- pendente (caixa, link de pagamento, dispensar).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/politica_faltas.sql
-- Termina com erro proposital "RESULTADO: ..." que desfaz tudo. Passou quando
-- a mensagem diz "0 falha(s)". Pré-requisito: seed demo (bella-estetica).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated, anon;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated, anon;

CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated, anon;

CREATE TEMP TABLE _ret (k TEXT PRIMARY KEY, j JSONB);
GRANT SELECT, INSERT ON _ret TO authenticated, anon;

CREATE FUNCTION pg_temp.como(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
                      json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.anonimo() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
    SELECT set_config('role', 'anon', true);
$$;
CREATE FUNCTION pg_temp.dono() RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', '{}', true);
$$;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT v FROM _ctx WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.id(TEXT) TO authenticated, anon;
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
CREATE TEMP TABLE _msg AS SELECT codigo, texto FROM public.mensagens_sistema
 WHERE codigo LIKE 'faltas.%' OR codigo LIKE 'reserva.%';
GRANT SELECT ON _msg TO authenticated, anon;
CREATE FUNCTION pg_temp.texto(p_codigo TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT texto FROM _msg WHERE codigo = p_codigo;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.texto(TEXT) TO authenticated, anon;
CREATE FUNCTION pg_temp.ret(p TEXT) RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT j FROM _ret WHERE k = p;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.ret(TEXT) TO authenticated, anon;
-- Daqui a p_dias dias, às p_hora (Brasília).
CREATE FUNCTION pg_temp.quando(p_dias INT, p_hora INT) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE AS $$
    SELECT ((current_date + p_dias)::timestamp + make_interval(hours => p_hora)) AT TIME ZONE 'America/Sao_Paulo';
$$;
GRANT EXECUTE ON FUNCTION pg_temp.quando(INT, INT) TO authenticated, anon;
-- Reserva como a pessoa logada (cliente ou equipe); guarda o id em _ctx.
CREATE FUNCTION pg_temp.reservar(p_chave TEXT, p_cliente TEXT, p_quando TIMESTAMPTZ)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, status)
    VALUES (pg_temp.id('c1'), pg_temp.id(p_cliente), pg_temp.id('p1'), pg_temp.id('s1'), p_quando, 'pendente')
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_chave, v);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.reservar(TEXT, TEXT, TIMESTAMPTZ) TO authenticated, anon;
-- Atendimento passado (como dono) que vira falta.
CREATE FUNCTION pg_temp.falta(p_chave TEXT, p_cliente TEXT, p_dias_atras INT, p_status TEXT DEFAULT 'no_show')
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                     status, valor_total, criado_em)
    VALUES (pg_temp.id('c1'), pg_temp.id(p_cliente), pg_temp.id('p1'), pg_temp.id('s1'),
            now() - make_interval(days => p_dias_atras), 'confirmado', 150,
            now() - make_interval(days => p_dias_atras + 5))
    RETURNING id INTO v;
    INSERT INTO _ctx VALUES (p_chave, v);
    UPDATE public.agendamentos SET status = p_status WHERE id = v;
END $$;
-- As reservas da cliente saem da conta "por hora" do 10.3.
CREATE FUNCTION pg_temp.envelhecer(p_cliente TEXT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE public.agendamentos SET criado_em = criado_em - interval '2 hours'
     WHERE cliente_id = pg_temp.id(p_cliente) AND criado_em > now() - interval '1 hour';
$$;
CREATE FUNCTION pg_temp.ag(p_id UUID) RETURNS public.agendamentos LANGUAGE sql STABLE AS $$
    SELECT * FROM public.agendamentos WHERE id = p_id;
$$;
CREATE FUNCTION pg_temp.oc(p_ag TEXT) RETURNS public.faltas_ocorrencias LANGUAGE sql STABLE AS $$
    SELECT * FROM public.faltas_ocorrencias WHERE agendamento_id = pg_temp.id(p_ag);
$$;

-- ---------------------------------------------------------------------------
-- Dados de teste (como postgres)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    c1 UUID; p1 UUID; a1 UUID; s1 UUID;
    cli  UUID := '00000000-0000-4000-a000-000000013201';
    cli2 UUID := '00000000-0000-4000-a000-000000013202';
    cli3 UUID := '00000000-0000-4000-a000-000000013203';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos
     WHERE clinica_id = c1 AND ativo AND public.fn_preco_vigente_servico(id) > 0 ORDER BY nome LIMIT 1;
    IF c1 IS NULL OR p1 IS NULL OR a1 IS NULL OR s1 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica completa).';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id IN (p1, a1);
    UPDATE public.profissional_clinicas SET permissoes = '{}'::jsonb WHERE clinica_id = c1 AND profissional_id = p1;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '',
           now(), now(), now(), '{}', '{}'
      FROM (VALUES (cli, 'faltas.um@exemplo.com'), (cli2, 'faltas.dois@exemplo.com'),
                   (cli3, 'faltas.tres@exemplo.com')) u(id, email);
    INSERT INTO public.perfis (id, nome_completo, email, tipo)
    VALUES (cli, 'Ana Faltas Teste', 'faltas.um@exemplo.com', 'cliente'),
           (cli2, 'Bia Prazo Teste', 'faltas.dois@exemplo.com', 'cliente'),
           (cli3, 'Cris Falta Teste', 'faltas.tres@exemplo.com', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente';
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (c1, cli, 'proprio'), (c1, cli2, 'proprio'), (c1, cli3, 'proprio') ON CONFLICT DO NOTHING;

    -- Pagamento online ligado; prazo de 30 dias (assim +10 dias já é "fora do prazo").
    PERFORM public.pagamento_salvar_segredos(c1, 'sandbox', 'chave-asaas-teste', 'token-webhook-teste', 'wh_teste');
    UPDATE public.pagamentos_config SET ativo = true, aceita_pix = true, aceita_cartao = true WHERE clinica_id = c1;
    UPDATE public.configuracoes_clinica SET prazo_cancelamento_horas = 720 WHERE clinica_id = c1;
    IF NOT EXISTS (SELECT 1 FROM public.caixas WHERE clinica_id = c1 AND status = 'aberto') THEN
        INSERT INTO public.caixas (clinica_id, usuario_id, saldo_inicial, status) VALUES (c1, a1, 0, 'aberto');
    END IF;
    DELETE FROM public.politica_faltas WHERE clinica_id = c1;

    INSERT INTO _ctx VALUES ('c1', c1), ('p1', p1), ('a1', a1), ('s1', s1),
                            ('cli', cli), ('cli2', cli2), ('cli3', cli3);
END $$;

-- ---------------------------------------------------------------------------
-- P. Política
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('P1 profissional não grava a política',
    pg_temp.erro($q$SELECT public.salvar_politica_faltas(pg_temp.id('c1'), true, 2, true, 3, true, 'percentual', 30, true)$q$)
      = pg_temp.texto('faltas.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('P2 bloqueio com faltas iguais ao sinal é recusado',
    pg_temp.erro($q$SELECT public.salvar_politica_faltas(pg_temp.id('c1'), true, 3, true, 3, false, 'percentual', 30, false)$q$)
      = pg_temp.texto('faltas.politica_invalida'));
SELECT pg_temp.ok('P3 taxa de 150 por cento é recusada',
    pg_temp.erro($q$SELECT public.salvar_politica_faltas(pg_temp.id('c1'), false, 2, false, 3, true, 'percentual', 150, false)$q$)
      = pg_temp.texto('faltas.politica_invalida'));
SELECT pg_temp.ok('P4 o admin grava: sinal com 2, bloqueio com 3, taxa de 30 por cento também na falta',
    pg_temp.erro($q$SELECT public.salvar_politica_faltas(pg_temp.id('c1'), true, 2, true, 3, true, 'percentual', 30, true)$q$) IS NULL);
SELECT pg_temp.anonimo();
SELECT pg_temp.ok('P5 a política é pública (visitante lê)',
    (SELECT taxa_ativa AND taxa_valor = 30 FROM public.politica_faltas WHERE clinica_id = pg_temp.id('c1')));
SELECT pg_temp.ok('P6 visitante não lê o contador de faltas',
    pg_temp.erro($q$SELECT count(*) FROM public.faltas_ocorrencias$q$) IS NOT NULL);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- F. Contador
-- ---------------------------------------------------------------------------
SELECT pg_temp.falta('f1', 'cli', 20);
SELECT pg_temp.falta('f2', 'cli', 40, 'ausente');
SELECT pg_temp.falta('f_velha', 'cli', 400);
SELECT pg_temp.ok('F1 falta e ausente viram registros de falta',
    (pg_temp.oc('f1')).tipo = 'falta' AND (pg_temp.oc('f2')).tipo = 'falta' AND (pg_temp.oc('f1')).taxa_status IS NULL);

SELECT pg_temp.como(pg_temp.id('cli'));
INSERT INTO _ret SELECT 'sit_cli', public.minha_situacao_faltas(pg_temp.id('c1'));
SELECT pg_temp.ok('F2 a falta de mais de 12 meses não conta: 2 faltas, pede sinal, não bloqueia',
    (pg_temp.ret('sit_cli') ->> 'faltas')::INT = 2
    AND (pg_temp.ret('sit_cli') ->> 'exige_sinal')::BOOLEAN
    AND NOT (pg_temp.ret('sit_cli') ->> 'bloqueada')::BOOLEAN, pg_temp.ret('sit_cli')::TEXT);
SELECT pg_temp.ok('F3 a cliente lê as próprias faltas',
    (SELECT count(*) FROM public.faltas_ocorrencias WHERE cliente_id = pg_temp.id('cli')) = 3);
SELECT pg_temp.ok('F4 a cliente não usa a consulta da equipe',
    pg_temp.erro($q$SELECT public.faltas_da_cliente(pg_temp.id('c1'), pg_temp.id('cli'))$q$)
      = pg_temp.texto('faltas.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('F5 outra cliente não lê as faltas dela',
    (SELECT count(*) FROM public.faltas_ocorrencias WHERE cliente_id = pg_temp.id('cli')) = 0);
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('F6 a equipe vê a situação e o número no selo da agenda',
    (public.faltas_da_cliente(pg_temp.id('c1'), pg_temp.id('cli')) ->> 'faltas')::INT = 2
    AND (SELECT faltas FROM public.faltas_por_cliente(pg_temp.id('c1'), ARRAY[pg_temp.id('cli'), pg_temp.id('cli2')])
          WHERE cliente_id = pg_temp.id('cli')) = 2);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- R. Reserva com sinal exigido
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('R1 a cliente com 2 faltas reserva', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('r1', 'cli', pg_temp.quando(60, 10)) AS r) x;
SELECT pg_temp.ok('R2 reserva extra para o cron: com pagamento', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('r_paga', 'cli', pg_temp.quando(61, 10)) AS r) x;
SELECT pg_temp.ok('R3 reserva extra para o cron: com Pix gerado agora', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('r_pix', 'cli', pg_temp.quando(62, 10)) AS r) x;
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('R4 a reserva nasce pedindo sinal em 30 minutos e com a taxa aceita',
    (pg_temp.ag(pg_temp.id('r1'))).sinal_exigido_ate BETWEEN now() + interval '29 minutes' AND now() + interval '31 minutes'
    AND (pg_temp.ag(pg_temp.id('r1'))).politica_taxa = '{"tipo":"percentual","valor":30.00,"na_falta":true}'::jsonb,
    (pg_temp.ag(pg_temp.id('r1'))).politica_taxa::TEXT);

SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('R5 a equipe marca para a cliente sem sinal e sem taxa', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('r_equipe', 'cli', pg_temp.quando(63, 10)) AS r) x;
UPDATE public.agendamentos SET sinal_exigido_ate = NULL, politica_taxa = NULL WHERE id = pg_temp.id('r1');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('R6 o que a equipe marca não pede sinal nem leva taxa',
    (pg_temp.ag(pg_temp.id('r_equipe'))).sinal_exigido_ate IS NULL
    AND (pg_temp.ag(pg_temp.id('r_equipe'))).politica_taxa IS NULL);
SELECT pg_temp.ok('R7 a equipe não tira o sinal exigido nem a taxa de uma reserva',
    (pg_temp.ag(pg_temp.id('r1'))).sinal_exigido_ate IS NOT NULL
    AND (pg_temp.ag(pg_temp.id('r1'))).politica_taxa IS NOT NULL);

-- O prazo dos três passa; um foi pago, outro tem Pix gerado agora.
UPDATE public.agendamentos SET sinal_exigido_ate = now() - interval '1 minute'
 WHERE id IN (pg_temp.id('r1'), pg_temp.id('r_paga'), pg_temp.id('r_pix'));
UPDATE public.agendamentos SET valor_pago = 30, pagamento_tipo = 'sinal' WHERE id = pg_temp.id('r_paga');
INSERT INTO public.pagamentos_transacoes (clinica_id, agendamento_id, gateway_payment_id, metodo, tipo, valor, status)
VALUES (pg_temp.id('c1'), pg_temp.id('r_pix'), 'pay_faltas_pix', 'pix', 'sinal', 30, 'pendente');
INSERT INTO _ret SELECT 'cron', to_jsonb(public.fn_cancelar_reservas_sem_sinal());
SELECT pg_temp.ok('R8 o cron cancela só a reserva sem pagamento',
    pg_temp.ret('cron') = '1'::jsonb
    AND (pg_temp.ag(pg_temp.id('r1'))).status = 'cancelado'
    AND (pg_temp.ag(pg_temp.id('r_paga'))).status = 'pendente'
    AND (pg_temp.ag(pg_temp.id('r_pix'))).status = 'pendente');
SELECT pg_temp.ok('R9 a cliente recebe o aviso com o link da clínica',
    EXISTS (SELECT 1 FROM public.notificacoes n
             WHERE n.user_id = pg_temp.id('cli') AND n.tipo = 'reserva_sem_sinal'
               AND n.metadata ->> 'agendamentoId' = pg_temp.id('r1')::text
               AND n.metadata ->> 'url' LIKE '/c/%'));
SELECT pg_temp.ok('R10 rodar de novo não cancela mais nada', public.fn_cancelar_reservas_sem_sinal() = 0);
SELECT pg_temp.envelhecer('cli');

-- ---------------------------------------------------------------------------
-- B. Bloqueio, desconsiderar e liberar
-- ---------------------------------------------------------------------------
SELECT pg_temp.falta('f3', 'cli', 10);
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('B1 com 3 faltas a cliente não reserva sozinha',
    r = pg_temp.texto('faltas.reserva_bloqueada'), r)
  FROM (SELECT pg_temp.reservar('b_cli', 'cli', pg_temp.quando(64, 10)) AS r) x;
SELECT pg_temp.ok('B2 nem entra na lista de espera',
    pg_temp.erro($q$INSERT INTO public.lista_espera (clinica_id, cliente_id) VALUES (pg_temp.id('c1'), pg_temp.id('cli'))$q$)
      = pg_temp.texto('faltas.reserva_bloqueada'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B3 a equipe continua agendando para ela', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('b_equipe', 'cli', pg_temp.quando(65, 10)) AS r) x;

SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('B4 profissional sem a permissão caixa não desconsidera',
    pg_temp.erro(format($q$SELECT public.desconsiderar_falta(%L, 'atestado médico')$q$, (pg_temp.oc('f3')).id))
      = pg_temp.texto('faltas.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('B5 motivo curto é recusado',
    pg_temp.erro(format($q$SELECT public.desconsiderar_falta(%L, 'x')$q$, (pg_temp.oc('f3')).id))
      = pg_temp.texto('faltas.motivo_invalido'));
SELECT pg_temp.ok('B6 o admin desconsidera com o motivo',
    pg_temp.erro(format($q$SELECT public.desconsiderar_falta(%L, 'atestado médico')$q$, (pg_temp.oc('f3')).id)) IS NULL);
SELECT pg_temp.ok('B7 não desconsidera duas vezes',
    pg_temp.erro(format($q$SELECT public.desconsiderar_falta(%L, 'de novo')$q$, (pg_temp.oc('f3')).id))
      = pg_temp.texto('faltas.ja_desconsiderada'));
INSERT INTO _ret SELECT 'sit_desc', public.faltas_da_cliente(pg_temp.id('c1'), pg_temp.id('cli'));
SELECT pg_temp.ok('B8 desconsiderada sai da conta: volta a 2, desbloqueia e segue pedindo sinal',
    (pg_temp.ret('sit_desc') ->> 'faltas')::INT = 2
    AND NOT (pg_temp.ret('sit_desc') ->> 'bloqueada')::BOOLEAN
    AND (pg_temp.ret('sit_desc') ->> 'exige_sinal')::BOOLEAN, pg_temp.ret('sit_desc')::TEXT);
SELECT pg_temp.ok('B9 o admin libera a cliente',
    pg_temp.erro($q$SELECT public.liberar_cliente_faltas(pg_temp.id('c1'), pg_temp.id('cli'))$q$) IS NULL);
INSERT INTO _ret SELECT 'sit_lib', public.faltas_da_cliente(pg_temp.id('c1'), pg_temp.id('cli'));
SELECT pg_temp.ok('B10 liberada: não pede sinal',
    (pg_temp.ret('sit_lib') ->> 'liberacao_vigente')::BOOLEAN
    AND NOT (pg_temp.ret('sit_lib') ->> 'exige_sinal')::BOOLEAN, pg_temp.ret('sit_lib')::TEXT);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('B11 liberada, reserva', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('b_lib', 'cli', pg_temp.quando(66, 10)) AS r) x;
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('B11b e a reserva não pede sinal', (pg_temp.ag(pg_temp.id('b_lib'))).sinal_exigido_ate IS NULL);
SELECT pg_temp.falta('f4', 'cli', 5);
SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ret SELECT 'sit_nova', public.faltas_da_cliente(pg_temp.id('c1'), pg_temp.id('cli'));
SELECT pg_temp.ok('B12 a liberação vale até a próxima falta: 3 faltas, bloqueada de novo',
    NOT (pg_temp.ret('sit_nova') ->> 'liberacao_vigente')::BOOLEAN
    AND (pg_temp.ret('sit_nova') ->> 'bloqueada')::BOOLEAN, pg_temp.ret('sit_nova')::TEXT);
RESET ROLE;
SELECT pg_temp.dono();

-- ---------------------------------------------------------------------------
-- C. Cancelar fora do prazo (prazo da clínica: 30 dias)
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C1 a cliente sem faltas reserva daqui a 10 dias', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('c_taxa', 'cli2', pg_temp.quando(10, 9)) AS r) x;
SELECT pg_temp.ok('C1b sem faltas, a reserva não pede sinal',
    (SELECT sinal_exigido_ate IS NULL FROM public.agendamentos WHERE id = pg_temp.id('c_taxa')));
INSERT INTO _ret SELECT 'prev', public.previa_cancelamento(pg_temp.id('c_taxa'));
SELECT pg_temp.ok('C2 a prévia mostra a taxa de 30 por cento',
    NOT (pg_temp.ret('prev') ->> 'dentro_prazo')::BOOLEAN
    AND (pg_temp.ret('prev') ->> 'pode_cancelar')::BOOLEAN
    AND (pg_temp.ret('prev') ->> 'taxa')::NUMERIC
        = round((SELECT valor_total FROM public.agendamentos WHERE id = pg_temp.id('c_taxa')) * 0.30, 2)
    AND (pg_temp.ret('prev') ->> 'a_pagar')::NUMERIC = (pg_temp.ret('prev') ->> 'taxa')::NUMERIC,
    pg_temp.ret('prev')::TEXT);
SELECT pg_temp.ok('C3 o cancelamento de sempre continua barrado fora do prazo',
    pg_temp.erro($q$SELECT public.cliente_cancelar_agendamento(pg_temp.id('c_taxa'))$q$) = 'prazo_expirado');
SELECT pg_temp.como(pg_temp.id('cli'));
SELECT pg_temp.ok('C4 outra cliente não cancela a reserva dela',
    pg_temp.erro($q$SELECT public.cliente_cancelar_com_taxa(pg_temp.id('c_taxa'))$q$)
      = pg_temp.texto('faltas.agendamento_nao_encontrado'));
SELECT pg_temp.como(pg_temp.id('cli2'));
INSERT INTO _ret SELECT 'canc', public.cliente_cancelar_com_taxa(pg_temp.id('c_taxa'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C5 cancelada com taxa pendente, nada a devolver',
    (pg_temp.ag(pg_temp.id('c_taxa'))).status = 'cancelado'
    AND NOT COALESCE((pg_temp.ag(pg_temp.id('c_taxa'))).reembolso_pendente, false)
    AND (pg_temp.oc('c_taxa')).tipo = 'cancelamento_tardio'
    AND (pg_temp.oc('c_taxa')).taxa_status = 'pendente'
    AND (pg_temp.oc('c_taxa')).taxa_valor = (pg_temp.ret('prev') ->> 'taxa')::NUMERIC,
    pg_temp.ret('canc')::TEXT);
SELECT pg_temp.como(pg_temp.id('cli2'));
INSERT INTO _ret SELECT 'sit_cli2', public.minha_situacao_faltas(pg_temp.id('c1'));
SELECT pg_temp.ok('C6 o cancelamento fora do prazo aparece, mas não conta como falta',
    (pg_temp.ret('sit_cli2') ->> 'faltas')::INT = 0
    AND (pg_temp.ret('sit_cli2') ->> 'cancelamentos_tardios')::INT = 1
    AND (pg_temp.ret('sit_cli2') ->> 'taxa_pendente')::NUMERIC = (pg_temp.ret('prev') ->> 'taxa')::NUMERIC,
    pg_temp.ret('sit_cli2')::TEXT);

-- Com sinal pago maior que a taxa: a taxa sai do sinal e o resto volta.
SELECT pg_temp.ok('C7 reserva com sinal pago', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('c_sinal', 'cli2', pg_temp.quando(11, 9)) AS r) x;
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.agendamentos SET valor_pago = round(valor_total * 0.5, 2), pagamento_tipo = 'sinal'
 WHERE id = pg_temp.id('c_sinal');
SELECT pg_temp.como(pg_temp.id('cli2'));
INSERT INTO _ret SELECT 'canc_sinal', public.cliente_cancelar_com_taxa(pg_temp.id('c_sinal'));
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C8 taxa quitada pelo sinal, o resto fica a devolver',
    (pg_temp.oc('c_sinal')).taxa_status = 'quitada'
    AND (pg_temp.oc('c_sinal')).devolver
        = round((pg_temp.ag(pg_temp.id('c_sinal'))).valor_total * 0.5, 2) - (pg_temp.oc('c_sinal')).taxa_valor
    AND (pg_temp.ag(pg_temp.id('c_sinal'))).reembolso_pendente,
    pg_temp.ret('canc_sinal')::TEXT);

-- Dentro do prazo: não é com taxa.
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C9 reserva daqui a 40 dias', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('c_longe', 'cli2', pg_temp.quando(40, 9)) AS r) x;
SELECT pg_temp.ok('C10 dentro do prazo, o cancelamento com taxa é recusado',
    pg_temp.erro($q$SELECT public.cliente_cancelar_com_taxa(pg_temp.id('c_longe'))$q$)
      = pg_temp.texto('faltas.dentro_do_prazo')
    AND (public.previa_cancelamento(pg_temp.id('c_longe')) ->> 'dentro_prazo')::BOOLEAN);
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('C11 a equipe marca para ela daqui a 12 dias', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('c_equipe', 'cli2', pg_temp.quando(12, 9)) AS r) x;
SELECT pg_temp.como(pg_temp.id('cli2'));
SELECT pg_temp.ok('C12 sem taxa na reserva, fora do prazo continua só com a clínica',
    pg_temp.erro($q$SELECT public.cliente_cancelar_com_taxa(pg_temp.id('c_equipe'))$q$)
      = pg_temp.texto('faltas.sem_taxa')
    AND NOT (public.previa_cancelamento(pg_temp.id('c_equipe')) ->> 'pode_cancelar')::BOOLEAN);

-- Pelo link do lembrete.
SELECT pg_temp.ok('C13 reserva para cancelar pelo link', r IS NULL, r)
  FROM (SELECT pg_temp.reservar('c_link', 'cli2', pg_temp.quando(13, 9)) AS r) x;
RESET ROLE;
SELECT pg_temp.dono();
INSERT INTO _ctx SELECT 'tok', acao_token FROM public.agendamentos WHERE id = pg_temp.id('c_link');
SELECT pg_temp.anonimo();
INSERT INTO _ret SELECT 'tok_prev', public.previa_cancelamento_token(pg_temp.id('tok'));
INSERT INTO _ret SELECT 'tok_canc', public.agendamento_acao_token(pg_temp.id('tok'), 'cancelar');
SELECT pg_temp.ok('C14 pelo link: a prévia mostra a taxa, e "cancelar" volta o prazo com a prévia',
    (pg_temp.ret('tok_prev') ->> 'taxa')::NUMERIC > 0
    AND NOT (pg_temp.ret('tok_canc') ->> 'ok')::BOOLEAN
    AND pg_temp.ret('tok_canc') ->> 'erro' = 'prazo_expirado'
    AND (pg_temp.ret('tok_canc') -> 'previa' ->> 'taxa')::NUMERIC = (pg_temp.ret('tok_prev') ->> 'taxa')::NUMERIC,
    pg_temp.ret('tok_canc')::TEXT);
INSERT INTO _ret SELECT 'tok_taxa', public.agendamento_acao_token(pg_temp.id('tok'), 'cancelar_com_taxa');
SELECT pg_temp.ok('C15 "cancelar_com_taxa" pelo link cancela',
    (pg_temp.ret('tok_taxa') ->> 'ok')::BOOLEAN AND pg_temp.ret('tok_taxa') ->> 'status' = 'cancelado',
    pg_temp.ret('tok_taxa')::TEXT);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('C16 o cancelamento pelo link também fica registrado',
    (pg_temp.oc('c_link')).tipo = 'cancelamento_tardio' AND (pg_temp.oc('c_link')).taxa_status = 'pendente');

-- ---------------------------------------------------------------------------
-- T. Taxa pendente: link, caixa e dispensa
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('p1'));
SELECT pg_temp.ok('T1 profissional sem caixa não recebe a taxa',
    pg_temp.erro(format($q$SELECT public.receber_taxa_falta(%L, 'dinheiro')$q$, (pg_temp.oc('c_taxa')).id))
      = pg_temp.texto('faltas.sem_permissao'));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('T2 sem forma de pagamento válida, não recebe',
    pg_temp.erro(format($q$SELECT public.receber_taxa_falta(%L, 'cheque')$q$, (pg_temp.oc('c_taxa')).id))
      = pg_temp.texto('faltas.forma_invalida'));
INSERT INTO _ctx SELECT 'link', (public.criar_cobranca_avulsa(
    pg_temp.id('c1'), pg_temp.id('cli2'), 'Bia Prazo Teste', NULL, NULL,
    jsonb_build_array(jsonb_build_object('tipo', 'livre', 'nome', 'Taxa de cancelamento',
                                         'valor_unitario', (pg_temp.oc('c_taxa')).taxa_valor)),
    true, true, 1, NULL, NULL) ->> 'id')::UUID;
INSERT INTO _ctx SELECT 'link_outra', (public.criar_cobranca_avulsa(
    pg_temp.id('c1'), pg_temp.id('cli'), 'Ana Faltas Teste', NULL, NULL,
    '[{"tipo":"livre","nome":"Outra","valor_unitario":20}]'::jsonb, true, true, 1, NULL, NULL) ->> 'id')::UUID;
SELECT pg_temp.ok('T3 link de outra cliente não serve',
    pg_temp.erro(format($q$SELECT public.taxa_no_link(%L, %L)$q$, (pg_temp.oc('c_taxa')).id, pg_temp.id('link_outra')))
      = pg_temp.texto('faltas.link_invalido'));
SELECT pg_temp.ok('T4 a taxa vai para o link dela',
    pg_temp.erro(format($q$SELECT public.taxa_no_link(%L, %L)$q$, (pg_temp.oc('c_taxa')).id, pg_temp.id('link'))) IS NULL);
SELECT pg_temp.ok('T5 com link aberto, nem caixa nem dispensa',
    pg_temp.erro(format($q$SELECT public.receber_taxa_falta(%L, 'dinheiro')$q$, (pg_temp.oc('c_taxa')).id))
      = pg_temp.texto('faltas.taxa_em_link')
    AND pg_temp.erro(format($q$SELECT public.dispensar_taxa_falta(%L, NULL)$q$, (pg_temp.oc('c_taxa')).id))
      = pg_temp.texto('faltas.taxa_em_link'));
RESET ROLE;
SELECT pg_temp.dono();
UPDATE public.cobrancas_avulsas SET status = 'paga', pago_em = now() WHERE id = pg_temp.id('link');
SELECT pg_temp.ok('T6 link pago quita a taxa',
    (pg_temp.oc('c_taxa')).taxa_status = 'paga' AND (pg_temp.oc('c_taxa')).taxa_forma = 'link');
UPDATE public.cobrancas_avulsas SET status = 'estornada' WHERE id = pg_temp.id('link');
SELECT pg_temp.ok('T7 link estornado: a taxa volta a pendente e sai do link',
    (pg_temp.oc('c_taxa')).taxa_status = 'pendente' AND (pg_temp.oc('c_taxa')).cobranca_avulsa_id IS NULL);

SELECT pg_temp.como(pg_temp.id('a1'));
INSERT INTO _ctx SELECT 'conta', public.receber_taxa_falta((pg_temp.oc('c_taxa')).id, 'dinheiro');
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('T8 recebida no caixa: entra no financeiro com o caixa aberto',
    (pg_temp.oc('c_taxa')).taxa_status = 'paga'
    AND (SELECT valor = (pg_temp.oc('c_taxa')).taxa_valor AND categoria = 'taxa_falta' AND caixa_id IS NOT NULL
                AND status_pagamento = 'pago' AND tipo_conta = 'receber'
           FROM public.contas WHERE id = pg_temp.id('conta')));
SELECT pg_temp.como(pg_temp.id('a1'));
SELECT pg_temp.ok('T9 não recebe duas vezes',
    pg_temp.erro(format($q$SELECT public.receber_taxa_falta(%L, 'pix')$q$, (pg_temp.oc('c_taxa')).id))
      = pg_temp.texto('faltas.taxa_indisponivel'));
SELECT pg_temp.ok('T10 o admin dispensa a taxa que o sinal quitou',
    pg_temp.erro(format($q$SELECT public.dispensar_taxa_falta(%L, 'cliente fiel')$q$, (pg_temp.oc('c_sinal')).id)) IS NULL);
RESET ROLE;
SELECT pg_temp.dono();
SELECT pg_temp.ok('T11 dispensada no cancelamento: todo o sinal volta a ser devolvido',
    (pg_temp.oc('c_sinal')).taxa_status = 'dispensada'
    AND (pg_temp.oc('c_sinal')).devolver = (pg_temp.ag(pg_temp.id('c_sinal'))).valor_pago
    AND (pg_temp.ag(pg_temp.id('c_sinal'))).reembolso_pendente);

-- ---------------------------------------------------------------------------
-- X. Taxa na falta
-- ---------------------------------------------------------------------------
-- Reserva passada com a regra "R$ 50 também na falta" e R$ 20 já pagos.
INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora,
                                 status, valor_total, valor_pago, criado_em, politica_taxa)
VALUES (pg_temp.id('c1'), pg_temp.id('cli3'), pg_temp.id('p1'), pg_temp.id('s1'), now() - interval '3 days',
        'confirmado', 150, 20, now() - interval '9 days', '{"tipo":"fixo","valor":50,"na_falta":true}');
INSERT INTO _ctx SELECT 'x1', id FROM public.agendamentos
 WHERE cliente_id = pg_temp.id('cli3') ORDER BY criado_em LIMIT 1;
UPDATE public.agendamentos SET status = 'no_show' WHERE id = pg_temp.id('x1');
SELECT pg_temp.ok('X1 falta com taxa: R$ 50, R$ 20 saem do que foi pago, R$ 30 pendentes',
    (pg_temp.oc('x1')).taxa_valor = 50 AND (pg_temp.oc('x1')).taxa_abatida = 20
    AND (pg_temp.oc('x1')).taxa_status = 'pendente' AND (pg_temp.oc('x1')).devolver = 0);
UPDATE public.agendamentos SET status = 'confirmado' WHERE id = pg_temp.id('x1');
SELECT pg_temp.ok('X2 deixou de ser falta: o registro some', (pg_temp.oc('x1')).id IS NULL);
UPDATE public.agendamentos SET status = 'no_show' WHERE id = pg_temp.id('x1');
UPDATE public.faltas_ocorrencias SET taxa_status = 'paga' WHERE agendamento_id = pg_temp.id('x1');
SELECT pg_temp.ok('X3 com a taxa paga, a falta não pode ser desfeita',
    pg_temp.erro(format($q$UPDATE public.agendamentos SET status = 'confirmado' WHERE id = %L$q$, pg_temp.id('x1')))
      = pg_temp.texto('faltas.taxa_ja_paga'));

-- Resultado (o erro desfaz tudo). Falhas primeiro: o runner mostra só o começo.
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
