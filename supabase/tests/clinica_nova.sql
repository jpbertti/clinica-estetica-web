-- ============================================================================
-- Bloco da clínica nova do teste de uso real: T-04, T-16, T-18 e T-52
-- ----------------------------------------------------------------------------
-- Rodar no banco local (nunca com --linked):
--   psql "$DB_URL" -X -q -f supabase/tests/clinica_nova.sql
-- Tudo roda numa transação que termina com um erro proposital trazendo o
-- resumo ("RESULTADO: ..."). Passou quando a mensagem diz "0 falha(s)".
-- Pré-requisito: seed demo (clínicas bella-estetica e renova).
-- ============================================================================
BEGIN;

CREATE TEMP TABLE _res (n SERIAL, teste TEXT, ok BOOLEAN, detalhe TEXT);
GRANT ALL ON _res TO authenticated;
GRANT USAGE ON SEQUENCE _res_n_seq TO authenticated;
CREATE TEMP TABLE _ctx (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT, INSERT ON _ctx TO authenticated;
CREATE FUNCTION pg_temp.id(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v FROM _ctx WHERE k = p; $$;
CREATE FUNCTION pg_temp.como(p TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
    SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.ok(p_teste TEXT, p_ok BOOLEAN, p_detalhe TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO _res (teste, ok, detalhe) VALUES (p_teste, COALESCE(p_ok, false), p_detalhe);
$$;
CREATE FUNCTION pg_temp.erro(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END;
$$;
-- Quantos serviços (e pacotes) da clínica nova a pessoa faz.
CREATE FUNCTION pg_temp.faz(p TEXT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS $$
    SELECT count(*)::INT FROM public.profissional_servicos ps JOIN public.servicos s ON s.id = ps.servico_id
     WHERE ps.profissional_id = pg_temp.id(p) AND s.clinica_id = pg_temp.id('nova');
$$;
CREATE FUNCTION pg_temp.pac(p TEXT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS $$
    SELECT count(*)::INT FROM public.profissional_pacotes ps JOIN public.pacotes_templates s ON s.id = ps.pacote_id
     WHERE ps.profissional_id = pg_temp.id(p) AND s.clinica_id = pg_temp.id('nova');
$$;
CREATE FUNCTION pg_temp.passo(p TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT public.clinica_primeiros_passos(pg_temp.id('nova')) ->> p;
$$;

INSERT INTO _ctx SELECT 'super', id FROM public.perfis WHERE email = 'super@demo.com';
INSERT INTO _ctx SELECT 'plano', id FROM public.planos_assinatura WHERE nome = 'Pro';
INSERT INTO _ctx VALUES
    ('nova', gen_random_uuid()), ('dona', '00000000-0000-4000-a000-00000000c101'),
    ('ana', '00000000-0000-4000-a000-00000000c102'), ('bia', '00000000-0000-4000-a000-00000000c103');
INSERT INTO auth.users (id, email)
SELECT v, k || '.nova@teste.com' FROM _ctx WHERE k IN ('dona', 'ana', 'bia');
UPDATE public.perfis SET nome_completo = initcap(split_part(email, '.', 1)), ativo = true,
                         tipo = CASE WHEN email LIKE 'dona%' THEN 'admin' ELSE 'profissional' END
 WHERE id IN (pg_temp.id('dona'), pg_temp.id('ana'), pg_temp.id('bia'));

-- ---------- T-16: o super admin cria a clínica e o teste ----------
SELECT pg_temp.como('super');
INSERT INTO public.clinicas (id, nome_comercial, slug, whatsapp) VALUES (pg_temp.id('nova'), 'Clínica Nova', 'clinica-nova-teste', '11988887777');
SELECT pg_temp.ok('A1 prazo fora do limite', pg_temp.erro(format('SELECT public.super_iniciar_teste(%L, %L, 0)', pg_temp.id('nova'), pg_temp.id('plano'))) LIKE 'O teste grátis%');
SELECT pg_temp.ok('A2 plano que não existe', pg_temp.erro(format('SELECT public.super_iniciar_teste(%L, %L, 30)', pg_temp.id('nova'), gen_random_uuid())) IS NOT NULL);
SELECT pg_temp.ok('A3 cria o teste', pg_temp.erro(format('SELECT public.super_iniciar_teste(%L, %L, 45)', pg_temp.id('nova'), pg_temp.id('plano'))) IS NULL);
SELECT pg_temp.ok('A4 plano, situação e prazo', EXISTS (SELECT 1 FROM public.assinaturas_clinicas
    WHERE clinica_id = pg_temp.id('nova') AND status = 'trial' AND plano_id = pg_temp.id('plano')
      AND trial_ate::date = (now() + interval '45 days')::date));
SELECT pg_temp.ok('A5 cria a configuração com o WhatsApp', EXISTS (SELECT 1 FROM public.configuracoes_clinica
    WHERE clinica_id = pg_temp.id('nova') AND whatsapp = '11988887777'));
SELECT pg_temp.ok('A6 não troca uma assinatura que já existe', pg_temp.erro(format('SELECT public.super_iniciar_teste(%L, %L, 30)', pg_temp.id('nova'), pg_temp.id('plano'))) = 'Esta clínica já tem uma assinatura.');
RESET ROLE;
INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel) VALUES (pg_temp.id('dona'), pg_temp.id('nova'), 'admin');
SELECT pg_temp.como('dona');
SELECT pg_temp.ok('A7 a dona não inicia teste', pg_temp.erro(format('SELECT public.super_iniciar_teste(%L, %L, 30)', pg_temp.id('nova'), pg_temp.id('plano'))) LIKE 'Só o super admin%');

-- ---------- T-04 e T-52: quem atende entra com os serviços ----------
SELECT pg_temp.ok('B1 clínica vazia não está pronta', pg_temp.passo('pronta') = 'false' AND pg_temp.passo('servico') = 'false');
INSERT INTO public.servicos (clinica_id, nome, preco, duracao_minutos) VALUES (pg_temp.id('nova'), 'Limpeza', 100, 60);
SELECT pg_temp.ok('B2 a dona que só administra não recebe o serviço', pg_temp.faz('dona') = 0);
INSERT INTO public.horarios_clinica (clinica_id, dia_semana, fechado) VALUES (pg_temp.id('nova'), 1, true);
SELECT pg_temp.ok('B3 só dia fechado não conta como horário', pg_temp.passo('horario') = 'false');
UPDATE public.horarios_clinica SET fechado = false WHERE clinica_id = pg_temp.id('nova');
SELECT pg_temp.ok('B4 com horário e sem equipe ainda não', pg_temp.passo('horario') = 'true' AND pg_temp.passo('pronta') = 'false');
UPDATE public.profissional_clinicas SET atende = true WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('dona');
SELECT pg_temp.ok('B5 a dona passa a atender e recebe o serviço', pg_temp.faz('dona') = 1);
SELECT pg_temp.ok('B6 a página já recebe reservas', pg_temp.passo('pronta') = 'true' AND pg_temp.passo('profissional') = 'true');
SELECT pg_temp.ok('B7 ela aparece na vitrine', EXISTS (SELECT 1 FROM public.get_clinic_professionals(pg_temp.id('nova')) WHERE id = pg_temp.id('dona')));
SELECT pg_temp.ok('B8 e continua admin', EXISTS (SELECT 1 FROM public.perfis WHERE id = pg_temp.id('dona') AND tipo = 'admin'));
INSERT INTO public.servicos (clinica_id, nome, preco, duracao_minutos) VALUES
    (pg_temp.id('nova'), 'Peeling', 100, 60), (pg_temp.id('nova'), 'Drenagem', 100, 60);
SELECT pg_temp.ok('B9 dois serviços de uma vez entram para quem faz todos', pg_temp.faz('dona') = 3);
INSERT INTO public.pacotes_templates (clinica_id, titulo, valor_total, quantidade_sessoes) VALUES (pg_temp.id('nova'), 'Pacote 1', 500, 5);
SELECT pg_temp.ok('B10 pacote novo também', pg_temp.pac('dona') = 1);

RESET ROLE;
INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel) VALUES (pg_temp.id('ana'), pg_temp.id('nova'), 'profissional');
SELECT pg_temp.ok('C1 profissional nova entra com serviços e pacotes', pg_temp.faz('ana') = 3 AND pg_temp.pac('ana') = 1);
SELECT pg_temp.como('dona');
DELETE FROM public.profissional_servicos WHERE profissional_id = pg_temp.id('ana')
   AND servico_id IN (SELECT id FROM public.servicos WHERE clinica_id = pg_temp.id('nova') AND nome <> 'Limpeza');
INSERT INTO public.servicos (clinica_id, nome, preco, duracao_minutos) VALUES (pg_temp.id('nova'), 'Massagem', 100, 60);
SELECT pg_temp.ok('C2 lista escolhida a dedo não recebe o serviço novo', pg_temp.faz('ana') = 1 AND pg_temp.faz('dona') = 4);
UPDATE public.profissional_clinicas SET ativo = false WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('ana');
UPDATE public.profissional_clinicas SET ativo = true WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('ana');
SELECT pg_temp.ok('C3 inativar e ativar mantém a escolha', pg_temp.faz('ana') = 1);
UPDATE public.profissional_clinicas SET atende = false WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('dona');
SELECT pg_temp.ok('C4 deixou de atender: sai da reserva', pg_temp.faz('dona') = 0 AND pg_temp.pac('dona') = 0);
SELECT pg_temp.ok('C5 avisa quantos serviços ficaram sem ninguém', pg_temp.passo('sem_profissional') = '3', pg_temp.passo('sem_profissional'));
SELECT pg_temp.ok('C6 e a quem ligar', pg_temp.passo('ligar_a') = pg_temp.id('ana')::text);
INSERT INTO public.profissional_servicos SELECT pg_temp.id('dona'), id FROM public.servicos WHERE clinica_id = pg_temp.id('nova') AND nome = 'Peeling';
SELECT pg_temp.ok('C7 ligar um serviço à admin já diz que ela atende', (SELECT atende FROM public.profissional_clinicas
    WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('dona')) AND pg_temp.faz('dona') = 1);
UPDATE public.profissional_clinicas SET papel = 'admin' WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('ana');
SELECT pg_temp.ok('C8 profissional que vira admin continua atendendo', (SELECT atende FROM public.profissional_clinicas
    WHERE clinica_id = pg_temp.id('nova') AND profissional_id = pg_temp.id('ana')) AND pg_temp.faz('ana') = 1);
SELECT pg_temp.como('ana');
UPDATE public.profissional_clinicas SET atende = true WHERE clinica_id = (SELECT id FROM public.clinicas WHERE slug = 'renova');
SELECT pg_temp.ok('C9 ninguém mexe na equipe de outra clínica', NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
    JOIN public.clinicas c ON c.id = pc.clinica_id WHERE c.slug = 'renova' AND pc.atende));

-- ---------- T-18: a suspensão à mão vale até o super admin desfazer ----------
SELECT pg_temp.como('super');
UPDATE public.clinicas SET ativo = false WHERE id = pg_temp.id('nova');
RESET ROLE;
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('D1 a rotina da madrugada não reativa', NOT (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('nova')));
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('nova');
SELECT pg_temp.ok('D2 nem um pagamento', NOT (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('nova')));
SELECT pg_temp.como('super');
UPDATE public.clinicas SET descricao = 'outra', suspensa_manual = false WHERE id = pg_temp.id('nova');
RESET ROLE;
SELECT pg_temp.ok('D3 salvar outros dados não desfaz', (SELECT suspensa_manual FROM public.clinicas WHERE id = pg_temp.id('nova')));
SELECT pg_temp.como('super');
UPDATE public.clinicas SET ativo = true WHERE id = pg_temp.id('nova');
RESET ROLE;
SELECT pg_temp.ok('D4 o super admin reativa', (SELECT ativo AND NOT suspensa_manual FROM public.clinicas WHERE id = pg_temp.id('nova')));
UPDATE public.assinaturas_clinicas SET trial_ate = now() - interval '1 day' WHERE clinica_id = pg_temp.id('nova');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('D5 teste vencido bloqueia, e não conta como suspensão à mão',
    (SELECT NOT ativo AND NOT suspensa_manual FROM public.clinicas WHERE id = pg_temp.id('nova'))
    AND EXISTS (SELECT 1 FROM public.assinaturas_clinicas WHERE clinica_id = pg_temp.id('nova') AND status = 'expirada'));
UPDATE public.assinaturas_clinicas SET status = 'ativa', proximo_vencimento = now() + interval '30 days' WHERE clinica_id = pg_temp.id('nova');
SELECT public.fn_processar_assinaturas_vencidas();
SELECT pg_temp.ok('D6 pagou: volta sozinha', (SELECT ativo FROM public.clinicas WHERE id = pg_temp.id('nova')));

DO $$
DECLARE v_total INT; v_falhas INT; v_lista TEXT;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE NOT ok),
           string_agg(teste || COALESCE(' [' || detalhe || ']', ''), '; ') FILTER (WHERE NOT ok)
      INTO v_total, v_falhas, v_lista FROM _res;
    RAISE EXCEPTION 'RESULTADO: % teste(s), % falha(s)%', v_total, v_falhas, COALESCE(': ' || v_lista, '');
END;
$$;
ROLLBACK;
