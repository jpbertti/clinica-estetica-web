-- ============================================================================
-- Teste de uso real de dezembro, bloco da clínica nova: T-04, T-16, T-18 e T-52
-- ----------------------------------------------------------------------------
-- T-04  Serviço, equipe e horários ficavam "Feito", mas a cliente lia "Nenhum
--       profissional disponível": faltava ligar os serviços à profissional.
--       Agora quem entra na equipe já entra com todos os serviços e pacotes, o
--       serviço novo é ligado a quem faz todos os outros, e
--       clinica_primeiros_passos diz se a página já recebe reservas.
-- T-16  A clínica criada pelo super admin nascia sem assinatura: pagava e
--       continuava "Nenhum plano". super_iniciar_teste cria o teste grátis.
-- T-18  A clínica desativada à mão voltava sozinha na rotina da madrugada.
--       clinicas.suspensa_manual guarda a decisão e só o super admin desfaz.
-- T-52  A dona que atende sozinha não conseguia entrar na equipe ("E-mail já
--       cadastrado"). profissional_clinicas.atende marca o admin que atende.
--
-- Teste: supabase/tests/clinica_nova.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('assinatura.so_super', 'Só o super admin pode iniciar o teste grátis de uma clínica.'),
    ('assinatura.teste_prazo', 'O teste grátis pode ter de 1 a 365 dias.'),
    ('assinatura.ja_existe', 'Esta clínica já tem uma assinatura.'),
    ('assinatura.clinica_nao_encontrada', 'Clínica não encontrada.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ---------- T-52: admin que também atende ----------
ALTER TABLE public.profissional_clinicas
    ADD COLUMN IF NOT EXISTS atende BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.profissional_clinicas.atende IS
    'Admin que também atende: aparece na agenda e na reserva. Quem tem papel profissional atende sempre.';
GRANT SELECT (atende) ON public.profissional_clinicas TO authenticated;

-- Admin que já tinha serviço ligado já aparecia na reserva, mas não na agenda.
UPDATE public.profissional_clinicas pc
   SET atende = true
 WHERE pc.papel = 'admin' AND NOT pc.atende
   AND EXISTS (SELECT 1 FROM public.profissional_servicos ps
                 JOIN public.servicos s ON s.id = ps.servico_id
                WHERE ps.profissional_id = pc.profissional_id AND s.clinica_id = pc.clinica_id);

-- A profissional que vira admin continua atendendo.
CREATE OR REPLACE FUNCTION public.fn_vinculo_continua_atendendo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF OLD.papel = 'profissional' AND NEW.papel = 'admin' THEN
        NEW.atende := true;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_vinculo_continua_atendendo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_vinculo_continua_atendendo ON public.profissional_clinicas;
CREATE TRIGGER trg_vinculo_continua_atendendo
    BEFORE UPDATE OF papel ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_vinculo_continua_atendendo();

-- ---------- T-04: quem passa a atender já entra com os serviços ----------
-- Quem deixa de atender sai da reserva: as ligações dela nesta clínica caem.
CREATE OR REPLACE FUNCTION public.fn_vinculo_liga_servicos()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_atende BOOLEAN := NEW.ativo AND (NEW.papel = 'profissional' OR NEW.atende);
    v_antes  BOOLEAN := false;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        v_antes := OLD.ativo AND (OLD.papel = 'profissional' OR OLD.atende);
        IF OLD.atende AND NOT NEW.atende AND NEW.papel = 'admin' THEN
            DELETE FROM public.profissional_servicos ps USING public.servicos s
             WHERE s.id = ps.servico_id AND s.clinica_id = NEW.clinica_id
               AND ps.profissional_id = NEW.profissional_id;
            DELETE FROM public.profissional_pacotes pp USING public.pacotes_templates p
             WHERE p.id = pp.pacote_id AND p.clinica_id = NEW.clinica_id
               AND pp.profissional_id = NEW.profissional_id;
            RETURN NEW;
        END IF;
    END IF;
    IF NOT v_atende OR v_antes THEN
        RETURN NEW;
    END IF;

    -- Quem já tem uma escolha feita nesta clínica fica com ela.
    IF NOT EXISTS (SELECT 1 FROM public.profissional_servicos ps
                     JOIN public.servicos s ON s.id = ps.servico_id
                    WHERE ps.profissional_id = NEW.profissional_id AND s.clinica_id = NEW.clinica_id) THEN
        INSERT INTO public.profissional_servicos (profissional_id, servico_id)
        SELECT NEW.profissional_id, s.id FROM public.servicos s WHERE s.clinica_id = NEW.clinica_id
        ON CONFLICT DO NOTHING;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_pacotes pp
                     JOIN public.pacotes_templates p ON p.id = pp.pacote_id
                    WHERE pp.profissional_id = NEW.profissional_id AND p.clinica_id = NEW.clinica_id) THEN
        INSERT INTO public.profissional_pacotes (profissional_id, pacote_id)
        SELECT NEW.profissional_id, p.id FROM public.pacotes_templates p
         WHERE p.clinica_id = NEW.clinica_id AND p.orcamento_id IS NULL
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_vinculo_liga_servicos() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_vinculo_liga_servicos ON public.profissional_clinicas;
CREATE TRIGGER trg_vinculo_liga_servicos
    AFTER INSERT OR UPDATE OF papel, ativo, atende ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_vinculo_liga_servicos();

-- Ligar um serviço a um admin já diz que ele atende.
CREATE OR REPLACE FUNCTION public.fn_servico_ligado_atende()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.profissional_clinicas pc
       SET atende = true
      FROM public.servicos s
     WHERE s.id = NEW.servico_id AND pc.clinica_id = s.clinica_id
       AND pc.profissional_id = NEW.profissional_id
       AND pc.papel = 'admin' AND NOT pc.atende;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_servico_ligado_atende() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_servico_ligado_atende ON public.profissional_servicos;
CREATE TRIGGER trg_servico_ligado_atende
    AFTER INSERT ON public.profissional_servicos
    FOR EACH ROW EXECUTE FUNCTION public.fn_servico_ligado_atende();

-- Serviço novo: entra para quem já faz todos os outros (no primeiro serviço,
-- toda a equipe). Quem tem uma lista escolhida a dedo não muda.
-- Por comando, e não por linha: a importação grava vários serviços de uma vez.
CREATE OR REPLACE FUNCTION public.fn_servico_novo_liga_equipe()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profissional_servicos (profissional_id, servico_id)
    SELECT pc.profissional_id, n.id
      FROM novos n
      JOIN public.profissional_clinicas pc ON pc.clinica_id = n.clinica_id
     WHERE pc.ativo AND (pc.papel = 'profissional' OR pc.atende)
       AND NOT EXISTS (
           SELECT 1 FROM public.servicos s
            WHERE s.clinica_id = n.clinica_id AND s.ativo
              AND s.id NOT IN (SELECT id FROM novos)
              AND NOT EXISTS (SELECT 1 FROM public.profissional_servicos ps
                               WHERE ps.servico_id = s.id AND ps.profissional_id = pc.profissional_id))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_servico_novo_liga_equipe() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_servico_novo_liga_equipe ON public.servicos;
CREATE TRIGGER trg_servico_novo_liga_equipe
    AFTER INSERT ON public.servicos
    REFERENCING NEW TABLE AS novos
    FOR EACH STATEMENT EXECUTE FUNCTION public.fn_servico_novo_liga_equipe();

-- Pacote novo: mesma regra, e só para quem faz todos os serviços. O pacote
-- escondido de um orçamento já escolhe a própria profissional.
CREATE OR REPLACE FUNCTION public.fn_pacote_novo_liga_equipe()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profissional_pacotes (profissional_id, pacote_id)
    SELECT pc.profissional_id, n.id
      FROM novos n
      JOIN public.profissional_clinicas pc ON pc.clinica_id = n.clinica_id
     WHERE n.orcamento_id IS NULL
       AND pc.ativo AND (pc.papel = 'profissional' OR pc.atende)
       AND NOT EXISTS (
           SELECT 1 FROM public.servicos s
            WHERE s.clinica_id = n.clinica_id AND s.ativo
              AND NOT EXISTS (SELECT 1 FROM public.profissional_servicos ps
                               WHERE ps.servico_id = s.id AND ps.profissional_id = pc.profissional_id))
       AND NOT EXISTS (
           SELECT 1 FROM public.pacotes_templates p
            WHERE p.clinica_id = n.clinica_id AND p.ativo AND p.orcamento_id IS NULL
              AND p.id NOT IN (SELECT id FROM novos)
              AND NOT EXISTS (SELECT 1 FROM public.profissional_pacotes pp
                               WHERE pp.pacote_id = p.id AND pp.profissional_id = pc.profissional_id))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pacote_novo_liga_equipe() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_pacote_novo_liga_equipe ON public.pacotes_templates;
CREATE TRIGGER trg_pacote_novo_liga_equipe
    AFTER INSERT ON public.pacotes_templates
    REFERENCING NEW TABLE AS novos
    FOR EACH STATEMENT EXECUTE FUNCTION public.fn_pacote_novo_liga_equipe();

-- Vitrine: o admin que atende também aparece na equipe.
CREATE OR REPLACE FUNCTION public.get_clinic_professionals(p_clinica UUID)
RETURNS TABLE (id UUID, nome TEXT, avatar_url TEXT, cargo TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.nome_completo, p.avatar_url, p.cargo
      FROM public.profissional_clinicas pc
      JOIN public.perfis p ON p.id = pc.profissional_id
     WHERE pc.clinica_id = p_clinica
       AND pc.ativo
       AND (pc.papel = 'profissional' OR pc.atende)
       AND p.ativo
     ORDER BY p.nome_completo;
$$;

-- Primeiros passos: além de cada passo, diz se a página já recebe reservas.
--   sem_profissional: serviços ativos que ninguém da equipe faz.
--   ligar_a: quem atende e deve receber os serviços (a primeira pelo nome).
--   pronta: um serviço ativo com quem o faça e a clínica aberta em algum dia.
CREATE OR REPLACE FUNCTION public.clinica_primeiros_passos(p_clinica UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    WITH equipe AS (
        SELECT p.id, p.nome_completo
          FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id
         WHERE pc.clinica_id = p_clinica AND pc.ativo AND p.ativo
           AND (pc.papel = 'profissional' OR pc.atende)
    ), ativos AS (
        SELECT EXISTS (SELECT 1 FROM public.profissional_servicos ps
                         JOIN equipe e ON e.id = ps.profissional_id
                        WHERE ps.servico_id = s.id) AS ligado
          FROM public.servicos s
         WHERE s.clinica_id = p_clinica AND s.ativo
    ), r AS (
        SELECT EXISTS (SELECT 1 FROM ativos) AS servico,
               EXISTS (SELECT 1 FROM ativos WHERE ligado) AS ligado,
               (SELECT count(*) FROM ativos WHERE NOT ligado) AS sem_profissional,
               EXISTS (SELECT 1 FROM equipe) AS profissional,
               EXISTS (SELECT 1 FROM public.horarios_clinica
                        WHERE clinica_id = p_clinica AND NOT COALESCE(fechado, false)) AS horario,
               COALESCE((SELECT ativo FROM public.clinicas WHERE id = p_clinica), false) AS ativa
    )
    SELECT jsonb_build_object(
        'servico', r.servico,
        'profissional', r.profissional,
        'horario', r.horario,
        'pagamento', EXISTS (SELECT 1 FROM public.pagamentos_config WHERE clinica_id = p_clinica AND ativo),
        'identidade', EXISTS (SELECT 1 FROM public.configuracoes_clinica
                               WHERE clinica_id = p_clinica AND COALESCE(logo_url, '') <> ''),
        'ligado', r.ligado,
        'sem_profissional', r.sem_profissional,
        'ligar_a', (SELECT id FROM equipe ORDER BY nome_completo, id LIMIT 1),
        'ativa', r.ativa,
        'pronta', r.ativa AND r.ligado AND r.horario)
      FROM r;
$$;

-- ---------- T-18: suspensão feita à mão ----------
ALTER TABLE public.clinicas
    ADD COLUMN IF NOT EXISTS suspensa_manual BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.clinicas.suspensa_manual IS
    'Desativada pelo super admin. Nem a rotina da madrugada nem um pagamento a reativam.';

-- Já estava fora do ar sem que a assinatura explicasse: foi à mão.
UPDATE public.clinicas c
   SET suspensa_manual = true
 WHERE NOT c.ativo
   AND NOT EXISTS (
       SELECT 1 FROM public.assinaturas_clinicas a
        WHERE a.clinica_id = c.id
          AND NOT (a.status = 'ativa'
                   OR (a.status = 'trial' AND a.trial_ate >= now())
                   OR (a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()))
                   OR (a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now())));

CREATE OR REPLACE FUNCTION public.fn_clinica_suspensao_manual()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    -- Pelo app, só o super admin altera clínicas (RLS): a escolha dele é a que vale.
    IF public.fn_requisicao_do_app() THEN
        IF TG_OP = 'INSERT' THEN
            NEW.suspensa_manual := NOT NEW.ativo;
        ELSIF NEW.ativo IS DISTINCT FROM OLD.ativo THEN
            NEW.suspensa_manual := NOT NEW.ativo;
        ELSE
            NEW.suspensa_manual := OLD.suspensa_manual;
        END IF;
    ELSIF NEW.suspensa_manual THEN
        NEW.ativo := false;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_clinica_suspensao_manual() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_clinica_suspensao_manual ON public.clinicas;
CREATE TRIGGER trg_clinica_suspensao_manual
    BEFORE INSERT OR UPDATE ON public.clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_clinica_suspensao_manual();

CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND (trial_ate IS NULL OR trial_ate < now());

    UPDATE public.assinaturas_clinicas
       SET status = 'inadimplente',
           bloqueio_em = proximo_vencimento + interval '7 days',
           atualizado_em = now()
     WHERE status = 'ativa'
       AND proximo_vencimento IS NOT NULL
       AND proximo_vencimento + interval '7 days' < now();

    -- 'cancelada' mantém acesso até o fim do período pago; depois cai (ELSE false).
    -- 'inadimplente' tem acesso até antes do bloqueio_em (o estorno bloqueia na hora).
    -- A suspensa à mão fica como está: só o super admin a reativa (T-18).
    WITH situacao AS (
        SELECT a.clinica_id,
               CASE
                   WHEN a.status = 'ativa' THEN true
                   WHEN a.status = 'trial' AND a.trial_ate >= now() THEN true
                   WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()) THEN true
                   WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
                   ELSE false
               END AS liberada
          FROM public.assinaturas_clinicas a
    )
    UPDATE public.clinicas c
       SET ativo = s.liberada
      FROM situacao s
     WHERE s.clinica_id = c.id AND NOT c.suspensa_manual AND c.ativo <> s.liberada;
END;
$$;

-- ---------- T-16: teste grátis da clínica criada pelo super admin ----------
CREATE OR REPLACE FUNCTION public.super_iniciar_teste(p_clinica UUID, p_plano UUID, p_dias INT DEFAULT 30)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_nome TEXT;
    v_ate  TIMESTAMPTZ;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION '%', public.msg('assinatura.so_super') USING ERRCODE = 'check_violation';
    END IF;
    IF p_dias IS NULL OR p_dias NOT BETWEEN 1 AND 365 THEN
        RAISE EXCEPTION '%', public.msg('assinatura.teste_prazo') USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano AND ativo) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.plano_invalido') USING ERRCODE = 'check_violation';
    END IF;
    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('assinatura.clinica_nao_encontrada') USING ERRCODE = 'check_violation';
    END IF;

    v_ate := now() + make_interval(days => p_dias);
    INSERT INTO public.assinaturas_clinicas (clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento)
    VALUES (p_clinica, p_plano, 'trial', v_ate, now(), v_ate)
    ON CONFLICT (clinica_id) DO NOTHING;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('assinatura.ja_existe') USING ERRCODE = 'check_violation';
    END IF;

    -- O cadastro público também cria a linha de configuração.
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao, endereco, cidade, uf, whatsapp, telefone_fixo, email_contato, logo_url)
    SELECT c.id, v_nome, c.descricao, c.endereco, c.cidade, c.uf, c.whatsapp, c.telefone, c.email_contato, c.logo_url
      FROM public.clinicas c WHERE c.id = p_clinica
    ON CONFLICT (clinica_id) DO NOTHING;
    RETURN v_ate;
END;
$$;
REVOKE ALL ON FUNCTION public.super_iniciar_teste(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_iniciar_teste(UUID, UUID, INT) TO authenticated;
