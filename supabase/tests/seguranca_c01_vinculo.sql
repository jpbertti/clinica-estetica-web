-- ============================================================================
-- Segurança C01: admin de clínica não ganha poder sobre o perfil de quem não
-- é membro de verdade da clínica dele.
-- ----------------------------------------------------------------------------
-- O ataque: qualquer pessoa cria uma clínica (register_clinic_owner é anônimo),
-- insere um vínculo em profissional_clinicas para um usuário de outra clínica
-- (ou agenda um cliente qualquer) e, com isso, passa a editar o perfil global
-- dele (ativo, comissão, telefone, e-mail...).
--
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/seguranca_c01_vinculo.sql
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
    c1 UUID; c2 UUID; a1 UUID; p1 UUID; s1 UUID; v1 UUID; s2 UUID; p2 UUID;
    ur UUID := '00000000-0000-4000-a000-0000000001c1';
BEGIN
    SELECT id INTO c1 FROM public.clinicas WHERE slug = 'bella-estetica';
    SELECT id INTO c2 FROM public.clinicas WHERE slug = 'renova';
    SELECT pc.profissional_id INTO a1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'admin' AND pc.ativo LIMIT 1;
    SELECT pc.profissional_id INTO p1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c1 AND pc.papel = 'profissional' AND pc.ativo ORDER BY 1 LIMIT 1;
    SELECT id INTO s1 FROM public.servicos WHERE clinica_id = c1 AND ativo ORDER BY nome LIMIT 1;
    -- Vítima: profissional da renova sem nenhum vínculo com a bella.
    SELECT pc.profissional_id INTO v1 FROM public.profissional_clinicas pc
     WHERE pc.clinica_id = c2 AND pc.papel = 'profissional' AND pc.ativo
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas x
                        WHERE x.profissional_id = pc.profissional_id AND x.clinica_id = c1)
     ORDER BY 1 LIMIT 1;
    SELECT id INTO s2 FROM public.servicos WHERE clinica_id = c2 AND ativo ORDER BY nome LIMIT 1;
    p2 := v1;
    IF c1 IS NULL OR c2 IS NULL OR a1 IS NULL OR p1 IS NULL OR s1 IS NULL OR v1 IS NULL OR s2 IS NULL THEN
        RAISE EXCEPTION 'Rode o seed demo antes (bella-estetica e renova completas).';
    END IF;

    -- Cliente que só é atendido na renova.
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
                            email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    VALUES ('00000000-0000-0000-0000-000000000000', ur, 'authenticated', 'authenticated',
            'cliente.renova.c01@seguranca.test', '', now(), now(), now(), '{}', '{"full_name":"Cliente Renova"}');
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo)
    VALUES (ur, 'Cliente Renova', 'cliente.renova.c01@seguranca.test', '11955550001', 'cliente')
    ON CONFLICT (id) DO UPDATE SET tipo = 'cliente', telefone = EXCLUDED.telefone, nome_completo = EXCLUDED.nome_completo;
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (c2, ur, p2, s2, timestamptz '2031-04-07 10:00:00-03', 100, 'confirmado');

    INSERT INTO _ctx VALUES ('c1', c1), ('c2', c2), ('a1', a1), ('p1', p1), ('s1', s1), ('v1', v1), ('ur', ur);
END $$;

-- Estado da vítima antes do ataque (como postgres)
CREATE TEMP TABLE _antes AS
SELECT id, ativo, nome_completo, telefone, email, cpf,
       comissao_agendamentos_percentual AS com_ag, observacoes_internas AS obs
  FROM public.perfis WHERE id IN (pg_temp.id('v1'), pg_temp.id('ur'), pg_temp.id('p1'));
GRANT SELECT ON _antes TO authenticated;

-- ---------------------------------------------------------------------------
-- A. Vínculo fabricado em profissional_clinicas
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE v_ok BOOLEAN := false;
BEGIN
    BEGIN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel, ativo)
        VALUES (pg_temp.id('v1'), pg_temp.id('c1'), 'parceiro', false);
    EXCEPTION WHEN OTHERS THEN v_ok := true;
    END;
    PERFORM pg_temp.ok('A1 admin não insere vínculo para usuário existente de outra clínica', v_ok);
END $$;

-- Mesmo que tente, a edição do perfil da vítima não pega.
UPDATE public.perfis
   SET ativo = false, comissao_agendamentos_percentual = 100, telefone = '00000000000',
       observacoes_internas = 'invadido'
 WHERE id = pg_temp.id('v1');
RESET ROLE;
SELECT pg_temp.ok('A2 perfil da vítima intacto (ativo, comissão, telefone, observações)',
                  p.ativo = b.ativo
                  AND p.comissao_agendamentos_percentual IS NOT DISTINCT FROM b.com_ag
                  AND p.telefone IS NOT DISTINCT FROM b.telefone
                  AND p.observacoes_internas IS NOT DISTINCT FROM b.obs,
                  format('ativo=%s comissao=%s tel=%s', p.ativo, p.comissao_agendamentos_percentual, p.telefone))
  FROM public.perfis p JOIN _antes b ON b.id = p.id WHERE p.id = pg_temp.id('v1');
SELECT pg_temp.ok('A3 nenhum vínculo da vítima com a clínica do atacante',
                  NOT EXISTS (SELECT 1 FROM public.profissional_clinicas
                               WHERE profissional_id = pg_temp.id('v1') AND clinica_id = pg_temp.id('c1')));

-- Trocar o dono de um vínculo legítimo para a vítima também não vale.
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$ BEGIN
    BEGIN
        UPDATE public.profissional_clinicas SET profissional_id = pg_temp.id('v1')
         WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
END $$;
RESET ROLE;
SELECT pg_temp.ok('A4 vínculo existente não muda de pessoa',
                  EXISTS (SELECT 1 FROM public.profissional_clinicas
                           WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1'))
                  AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas
                                   WHERE profissional_id = pg_temp.id('v1') AND clinica_id = pg_temp.id('c1')));

-- ---------------------------------------------------------------------------
-- B. Cliente de outra clínica alcançado por um agendamento
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
-- Desde 04/12 (fase 1, item 1.1) o próprio agendamento é recusado: a cliente
-- não tem vínculo com a clínica. Se passar, a edição abaixo ainda é barrada.
DO $$
BEGIN
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    VALUES (pg_temp.id('c1'), pg_temp.id('ur'), pg_temp.id('p1'), pg_temp.id('s1'),
            timestamptz '2031-04-08 10:00:00-03', 100, 'pendente');
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
UPDATE public.perfis SET ativo = false, nome_completo = 'Invadido', telefone = '00000000000'
 WHERE id = pg_temp.id('ur');
RESET ROLE;
SELECT pg_temp.ok('B1 agendar um cliente não dá poder de editar o perfil global dele',
                  p.ativo = b.ativo AND p.nome_completo = b.nome_completo
                  AND p.telefone IS NOT DISTINCT FROM b.telefone,
                  format('ativo=%s nome=%s tel=%s', p.ativo, p.nome_completo, p.telefone))
  FROM public.perfis p JOIN _antes b ON b.id = p.id WHERE p.id = pg_temp.id('ur');

-- ---------------------------------------------------------------------------
-- C. O que continua funcionando para o admin
-- ---------------------------------------------------------------------------
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.perfis
   SET cargo = 'Esteticista C01', email = 'trocado.c01@seguranca.test', cpf = '52998224725'
 WHERE id = pg_temp.id('p1');
-- Comissão e observações são do vínculo com a clínica (auditoria 12/12, V1).
UPDATE public.profissional_clinicas
   SET permissoes = '{"caixa": true}'::jsonb,
       comissao_agendamentos_percentual = 41, observacoes_internas = 'nota do admin'
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
RESET ROLE;
SELECT pg_temp.ok('C1 admin ainda edita comissão, observações (no vínculo) e cargo do próprio profissional',
                  pc.comissao_agendamentos_percentual = 41 AND pc.observacoes_internas = 'nota do admin'
                  AND p.cargo = 'Esteticista C01',
                  format('comissao=%s obs=%s cargo=%s', pc.comissao_agendamentos_percentual, pc.observacoes_internas, p.cargo))
  FROM public.perfis p
  JOIN public.profissional_clinicas pc ON pc.profissional_id = p.id AND pc.clinica_id = pg_temp.id('c1')
 WHERE p.id = pg_temp.id('p1');
SELECT pg_temp.ok('C2 admin não troca e-mail nem CPF do profissional',
                  p.email = b.email AND p.cpf IS NOT DISTINCT FROM b.cpf,
                  format('email_mudou=%s cpf_mudou=%s', p.email <> b.email, p.cpf IS DISTINCT FROM b.cpf))
  FROM public.perfis p JOIN _antes b ON b.id = p.id WHERE p.id = pg_temp.id('p1');
SELECT pg_temp.ok('C3 admin ainda muda as permissões do vínculo',
                  permissoes = '{"caixa": true}'::jsonb, permissoes::text)
  FROM public.profissional_clinicas WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');

SELECT pg_temp.como(pg_temp.id('a1'));
-- Inativar é na clínica (vínculo); a conta da pessoa continua ativa.
UPDATE public.profissional_clinicas SET ativo = false
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');
UPDATE public.perfis SET ativo = false WHERE id = pg_temp.id('p1');
RESET ROLE;
SELECT pg_temp.ok('C4 admin ainda inativa o próprio profissional (na clínica, não a conta)',
                  NOT pc.ativo AND p.ativo, format('vinculo=%s conta=%s', pc.ativo, p.ativo))
  FROM public.perfis p
  JOIN public.profissional_clinicas pc ON pc.profissional_id = p.id AND pc.clinica_id = pg_temp.id('c1')
 WHERE p.id = pg_temp.id('p1');
UPDATE public.profissional_clinicas SET ativo = true
 WHERE profissional_id = pg_temp.id('p1') AND clinica_id = pg_temp.id('c1');

-- Cadastro de profissional novo pela RPC continua criando o vínculo.
SELECT pg_temp.como(pg_temp.id('a1'));
DO $$
DECLARE v_id UUID;
BEGIN
    v_id := public.register_user_as_admin('novo.prof.c01@seguranca.test', 'Senha@2026', 'Novo Prof C01',
                                          'profissional', pg_temp.id('c1'), 'profissional');
    INSERT INTO _ctx VALUES ('novo', v_id);
END $$;
RESET ROLE;
SELECT pg_temp.ok('C5 register_user_as_admin ainda vincula o profissional novo',
                  EXISTS (SELECT 1 FROM public.profissional_clinicas
                           WHERE profissional_id = pg_temp.id('novo') AND clinica_id = pg_temp.id('c1') AND ativo));

-- ---------------------------------------------------------------------------
-- D. Ex-membro (vínculo desativado) sai do alcance do admin
-- ---------------------------------------------------------------------------
UPDATE public.profissional_clinicas SET ativo = false
 WHERE profissional_id = pg_temp.id('novo') AND clinica_id = pg_temp.id('c1');
SELECT pg_temp.como(pg_temp.id('a1'));
UPDATE public.perfis SET nome_completo = 'Ex Membro Editado' WHERE id = pg_temp.id('novo');
RESET ROLE;
SELECT pg_temp.ok('D1 admin não edita perfil de quem já saiu da clínica',
                  nome_completo = 'Novo Prof C01', nome_completo)
  FROM public.perfis WHERE id = pg_temp.id('novo');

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
