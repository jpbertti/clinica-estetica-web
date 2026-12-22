-- ============================================================================
-- Item 12.5: satisfação nas avaliações (banco).
--
-- A avaliação de 1 a 5 estrelas que já existe (public.avaliacoes) passa a ser
-- a pesquisa de satisfação da clínica.
--
-- Regras (escopo aprovado em 21/12/2026):
--   * Índice de satisfação = % de nota 5 − % de notas 1 a 3 (de −100 a +100;
--     a nota 4 conta no total e não soma nem tira).
--   * Convite: quando o atendimento é concluído, a cliente recebe uma
--     notificação (com push) que abre /avaliar-atendimento?id=<agendamento>.
--     Uma vez por atendimento (avaliacoes_convites); sessão de pacote também.
--     Sem nota em 2 dias, UM lembrete por e-mail (cron 09:10, send-email,
--     tarefa avaliacao_lembrete), dentro do limite diário de 80 e-mails de
--     aviso (fn_emails_avisos_hoje). Convite com mais de 7 dias não lembra.
--   * Link de avaliação no Google em configuracoes_clinica (só https://).
--     A tela de sucesso mostra o convite do Google para toda nota.
--   * Avisos da avaliação saem do banco (antes saíam do navegador da
--     cliente): agradecimento à cliente, aviso à profissional e atividade no
--     painel. Nota de 1 a 3 avisa os admins da clínica e a profissional do
--     atendimento e entra em "Para retornar" (avaliacoes_para_retornar), até
--     um admin marcar como resolvida (resolver_avaliacao, com observação).
--     Se a cliente subir a nota para 4 ou 5, sai da lista sozinha; se descer
--     de novo, volta (a resolução antiga é apagada).
--   * Sem trava de plano.
--
-- Teste: supabase/tests/satisfacao_avaliacoes.sql
-- ============================================================================

-- ── 1. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('satisfacao.sem_permissao', 'Você não tem permissão para ver a satisfação desta clínica.'),
    ('satisfacao.periodo_invalido', 'Período inválido.'),
    ('satisfacao.avaliacao_invalida', 'Avaliação não encontrada.'),
    ('satisfacao.nao_precisa_retorno', 'Só as avaliações de 1 a 3 estrelas ficam em Para retornar.'),
    ('satisfacao.observacao_invalida', 'Conte em poucas palavras o que foi feito (até 500 caracteres).')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 2. Link de avaliação no Google ──────────────────────────────────────────
ALTER TABLE public.configuracoes_clinica ADD COLUMN IF NOT EXISTS link_avaliacao_google TEXT;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_config_link_avaliacao_google') THEN
        ALTER TABLE public.configuracoes_clinica ADD CONSTRAINT chk_config_link_avaliacao_google
            CHECK (link_avaliacao_google IS NULL
                   OR (link_avaliacao_google ~ '^https://[^[:space:]]+$'
                       AND char_length(link_avaliacao_google) <= 500));
    END IF;
END $$;
COMMENT ON COLUMN public.configuracoes_clinica.link_avaliacao_google IS
    'Link do Perfil da Empresa no Google para a cliente avaliar (12.5). Só https://.';
-- A cliente lê na tela de sucesso da avaliação (as colunas são liberadas uma a uma).
GRANT SELECT (link_avaliacao_google) ON public.configuracoes_clinica TO anon, authenticated;

-- ── 3. Convites ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.avaliacoes_convites (
    agendamento_id  UUID PRIMARY KEY REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    convidado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Quando o lembrete saiu (ou foi descartado, sem e-mail válido).
    lembrete_em     TIMESTAMPTZ,
    -- O e-mail do lembrete foi pedido à send-email.
    lembrete_email  BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_convites_pendentes
    ON public.avaliacoes_convites(convidado_em) WHERE lembrete_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_avaliacoes_convites_dia
    ON public.avaliacoes_convites(lembrete_em) WHERE lembrete_email;
COMMENT ON TABLE public.avaliacoes_convites IS
    'Convite para avaliar o atendimento concluído e o lembrete por e-mail (12.5). Só o banco grava.';

ALTER TABLE public.avaliacoes_convites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.avaliacoes_convites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.avaliacoes_convites TO service_role;

-- ── 4. Resolução das notas baixas ───────────────────────────────────────────
-- Existe a linha = resolvida. Nota baixa sem linha = "Para retornar".
CREATE TABLE IF NOT EXISTS public.avaliacoes_retornos (
    avaliacao_id   UUID PRIMARY KEY REFERENCES public.avaliacoes(id) ON DELETE CASCADE,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    resolvida_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolvida_por  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    observacao     TEXT NOT NULL CHECK (char_length(btrim(observacao)) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_retornos_clinica
    ON public.avaliacoes_retornos(clinica_id, resolvida_em DESC);
COMMENT ON TABLE public.avaliacoes_retornos IS
    'Avaliações de 1 a 3 estrelas que a clínica já retornou (12.5). Grava só resolver_avaliacao.';

ALTER TABLE public.avaliacoes_retornos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.avaliacoes_retornos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.avaliacoes_retornos TO authenticated;
GRANT ALL ON public.avaliacoes_retornos TO service_role;
DROP POLICY IF EXISTS "AvaliacoesRetornos: admin lê" ON public.avaliacoes_retornos;
CREATE POLICY "AvaliacoesRetornos: admin lê" ON public.avaliacoes_retornos
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ── 5. Limite diário dos e-mails de aviso, agora com o lembrete ────────────
CREATE OR REPLACE FUNCTION public.fn_emails_avisos_hoje()
RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH inicio AS (SELECT public.fn_hoje_sp()::timestamp AT TIME ZONE 'America/Sao_Paulo' AS t)
    SELECT ((SELECT count(*) FROM public.retornos_contatos, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.orcamentos, inicio WHERE lembrete_enviado_em >= inicio.t)
          + (SELECT count(*) FROM public.aniversarios_envios, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.orientacoes_enviadas, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.avaliacoes_convites, inicio WHERE lembrete_email AND lembrete_em >= inicio.t))::int;
$$;
REVOKE ALL ON FUNCTION public.fn_emails_avisos_hoje() FROM PUBLIC, anon, authenticated;

-- ── 6. Convite quando o atendimento é concluído ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_avaliacao_convidar()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ok      UUID;
    v_servico TEXT;
    v_clinica TEXT;
    v_url     TEXT;
BEGIN
    IF NEW.status IS DISTINCT FROM 'concluido' OR OLD.status IS NOT DISTINCT FROM 'concluido'
       OR NEW.cliente_id IS NULL THEN
        RETURN NULL;
    END IF;
    IF EXISTS (SELECT 1 FROM public.avaliacoes av WHERE av.agendamento_id = NEW.id) THEN
        RETURN NULL;
    END IF;
    -- Um problema aqui nunca impede a conclusão do atendimento.
    BEGIN
        INSERT INTO public.avaliacoes_convites (agendamento_id, clinica_id, cliente_id)
        VALUES (NEW.id, NEW.clinica_id, NEW.cliente_id)
        ON CONFLICT (agendamento_id) DO NOTHING
        RETURNING agendamento_id INTO v_ok;
        IF v_ok IS NULL THEN
            RETURN NULL;
        END IF;

        SELECT s.nome INTO v_servico FROM public.servicos s WHERE s.id = NEW.servico_id;
        SELECT cl.nome_comercial INTO v_clinica FROM public.clinicas cl WHERE cl.id = NEW.clinica_id;
        v_url := '/avaliar-atendimento?id=' || NEW.id;

        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (NEW.cliente_id, NEW.clinica_id,
                'Como foi seu atendimento?',
                CASE WHEN v_servico IS NULL
                     THEN 'Conte como foi seu atendimento em ' || COALESCE(v_clinica, 'na clínica') || '. Toque para dar sua nota.'
                     ELSE 'Conte como foi seu atendimento de ' || v_servico || ' em ' || COALESCE(v_clinica, 'na clínica')
                          || '. Toque para dar sua nota.' END,
                'avaliar',
                jsonb_build_object(
                    'agendamentoId', NEW.id,
                    'url', v_url,
                    'link', v_url,
                    'i18n', jsonb_build_object(
                        'titleKey', 'notificacoes.avaliar.title',
                        'msgKey', CASE WHEN v_servico IS NULL THEN 'notificacoes.avaliar.msgSemServico'
                                       ELSE 'notificacoes.avaliar.msg' END,
                        'params', jsonb_build_object('servico', COALESCE(v_servico, ''),
                                                     'clinica', COALESCE(v_clinica, '')))));
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_avaliacao_convidar: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_avaliacao_convidar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_avaliacao_convite_ao_concluir ON public.agendamentos;
CREATE TRIGGER trg_avaliacao_convite_ao_concluir
    AFTER UPDATE OF status ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_avaliacao_convidar();

-- ── 7. Lembrete por e-mail (cron diário) ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_lembrar_avaliacoes()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    -- Plano grátis do Resend: 100 e-mails por dia ao todo (somado aos outros avisos).
    c_limite_emails CONSTANT INT := 80;
    v_emails INT := public.fn_emails_avisos_hoje();
    v_n      INT := 0;
    v_email  BOOLEAN;
    r        RECORD;
BEGIN
    FOR r IN
        SELECT cv.agendamento_id, p.email
          FROM public.avaliacoes_convites cv
          JOIN public.agendamentos a ON a.id = cv.agendamento_id AND a.status = 'concluido'
          JOIN public.clinicas cl ON cl.id = cv.clinica_id AND cl.ativo
          JOIN public.perfis p ON p.id = cv.cliente_id AND p.ativo
         WHERE cv.lembrete_em IS NULL
           AND cv.convidado_em <= now() - interval '2 days'
           AND cv.convidado_em >  now() - interval '7 days'
           AND NOT EXISTS (SELECT 1 FROM public.avaliacoes av WHERE av.agendamento_id = cv.agendamento_id)
         ORDER BY cv.convidado_em, cv.agendamento_id
         FOR UPDATE OF cv SKIP LOCKED
    LOOP
        v_email := r.email IS NOT NULL AND r.email NOT LIKE '%@importado.invalid';
        -- Passou do limite: fica para amanhã (ainda dentro dos 7 dias).
        CONTINUE WHEN v_email AND v_emails >= c_limite_emails;

        UPDATE public.avaliacoes_convites
           SET lembrete_em = now(), lembrete_email = v_email
         WHERE agendamento_id = r.agendamento_id;
        IF v_email THEN
            BEGIN
                PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                    'tarefa', 'avaliacao_lembrete', 'agendamentoId', r.agendamento_id));
                v_emails := v_emails + 1;
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'fn_lembrar_avaliacoes: %', SQLERRM;
                UPDATE public.avaliacoes_convites SET lembrete_email = false
                 WHERE agendamento_id = r.agendamento_id;
            END;
        END IF;
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_lembrar_avaliacoes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_lembrar_avaliacoes() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembrar_avaliacoes') THEN
        PERFORM cron.unschedule('lembrar_avaliacoes');
    END IF;
END $$;

-- 12:10 UTC = 09:10 em Brasília (depois dos retornos e dos orçamentos).
SELECT cron.schedule('lembrar_avaliacoes', '10 12 * * *', $$SELECT public.fn_lembrar_avaliacoes();$$);

-- ── 8. Avisos quando a avaliação é salva ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_avaliacao_avisos()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v          RECORD;
    v_baixa    BOOLEAN := NEW.nota <= 3;
    v_servico  TEXT;
    v_cliente  TEXT;
    v_resumo   TEXT;
    v_coment   TEXT := NULLIF(btrim(regexp_replace(COALESCE(NEW.comentario, ''), '\s+', ' ', 'g')), '');
    v_trecho   TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.nota IS NOT DISTINCT FROM OLD.nota THEN
        RETURN NULL;
    END IF;

    SELECT a.data_hora, a.clinica_id, s.nome AS servico, pc.nome_completo AS cliente
      INTO v
      FROM public.agendamentos a
      JOIN public.perfis pc ON pc.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
     WHERE a.id = NEW.agendamento_id;
    v_servico := COALESCE(v.servico, 'o atendimento');
    v_cliente := COALESCE(NULLIF(btrim(v.cliente), ''), 'Uma cliente');
    v_resumo  := v_cliente || ' avaliou ' || v_servico || ' com ' || NEW.nota || ' de 5 estrelas.';
    v_trecho  := CASE WHEN v_coment IS NULL THEN ''
                      WHEN char_length(v_coment) > 200 THEN ' "' || left(v_coment, 197) || '..."'
                      ELSE ' "' || v_coment || '"' END;

    -- Os avisos nunca impedem a avaliação de ser salva.
    BEGIN
        IF TG_OP = 'INSERT' THEN
            -- Agradecimento à cliente.
            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            VALUES (NEW.cliente_id, NEW.clinica_id, 'Avaliação recebida',
                    'Obrigado por compartilhar sua opinião sobre o atendimento de ' || v_servico
                    || COALESCE(' do dia ' || to_char(v.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM')
                                || ' às ' || to_char(v.data_hora AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI'), '')
                    || '. Sua experiência é muito importante para nós.',
                    'avaliacao',
                    jsonb_build_object(
                        'agendamentoId', NEW.agendamento_id,
                        'i18n', jsonb_build_object(
                            'titleKey', 'notificacoes.evaluation.title',
                            'msgKey', 'notificacoes.evaluation.msg',
                            'params', jsonb_build_object('servico', v_servico),
                            'dt', v.data_hora)));

            -- Profissional do atendimento (a nota baixa tem o aviso próprio, abaixo).
            IF NOT v_baixa THEN
                INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
                VALUES (NEW.profissional_id, NEW.clinica_id, 'Nova avaliação', v_resumo, 'avaliacao_recebida',
                        jsonb_build_object(
                            'agendamentoId', NEW.agendamento_id, 'avaliacaoId', NEW.id, 'nota', NEW.nota,
                            'i18n', jsonb_build_object(
                                'titleKey', 'notificacoes.avaliacaoRecebida.title',
                                'msgKey', 'notificacoes.avaliacaoRecebida.msg',
                                'params', jsonb_build_object('cliente', v_cliente, 'servico', v_servico, 'nota', NEW.nota))));
            END IF;

            -- Atividade no painel do admin.
            INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, user_id, metadata)
            VALUES (NEW.clinica_id, 'avaliacao', 'Nova avaliação recebida', v_resumo || v_trecho, NEW.cliente_id,
                    jsonb_build_object('agendamentoId', NEW.agendamento_id, 'avaliacaoId', NEW.id,
                                       'nota', NEW.nota, 'profissionalId', NEW.profissional_id));
        END IF;

        -- Nota baixa (nova, ou que desceu de 4 ou 5): avisa e volta para "Para retornar".
        IF v_baixa AND (TG_OP = 'INSERT' OR OLD.nota > 3) THEN
            DELETE FROM public.avaliacoes_retornos WHERE avaliacao_id = NEW.id;

            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            SELECT d.user_id, NEW.clinica_id, 'Avaliação baixa: ' || NEW.nota || ' de 5',
                   v_resumo || v_trecho || ' Que tal falar com ela?',
                   'avaliacao_baixa',
                   jsonb_build_object(
                       'agendamentoId', NEW.agendamento_id, 'avaliacaoId', NEW.id, 'nota', NEW.nota,
                       'url', d.url, 'link', d.url,
                       'i18n', jsonb_build_object(
                           'titleKey', 'notificacoes.avaliacaoBaixa.title',
                           'msgKey', CASE WHEN v_coment IS NULL THEN 'notificacoes.avaliacaoBaixa.msg'
                                          ELSE 'notificacoes.avaliacaoBaixa.msgComentario' END,
                           'params', jsonb_build_object('cliente', v_cliente, 'servico', v_servico,
                                                        'nota', NEW.nota, 'comentario', COALESCE(left(v_coment, 200), ''))))
              FROM (
                  -- Admin vai para "Para retornar"; a profissional, para o início dela.
                  SELECT DISTINCT ON (x.user_id) x.user_id, x.url
                    FROM (
                        SELECT pcl.profissional_id AS user_id, '/admin/dashboard/detalhes/avaliacoes' AS url, 0 AS ordem
                          FROM public.profissional_clinicas pcl
                          JOIN public.perfis pf ON pf.id = pcl.profissional_id AND pf.ativo
                         WHERE pcl.clinica_id = NEW.clinica_id AND pcl.papel = 'admin' AND pcl.ativo
                        UNION ALL
                        SELECT NEW.profissional_id, '/profissional', 1
                    ) x
                   WHERE x.user_id IS NOT NULL
                   ORDER BY x.user_id, x.ordem
              ) d;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_avaliacao_avisos: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_avaliacao_avisos() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_avaliacao_avisos ON public.avaliacoes;
CREATE TRIGGER trg_avaliacao_avisos
    AFTER INSERT OR UPDATE OF nota ON public.avaliacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_avaliacao_avisos();

-- ── 9. Índice de satisfação ─────────────────────────────────────────────────
-- Uma linha por profissional no período (pela data da avaliação). O admin vê
-- todas (ou a de uma profissional); a profissional, só a dela.
CREATE OR REPLACE FUNCTION public.satisfacao_resumo(
    p_clinica      UUID,
    p_de           TIMESTAMPTZ,
    p_ate          TIMESTAMPTZ,
    p_profissional UUID DEFAULT NULL
)
RETURNS TABLE (
    profissional_id   UUID,
    profissional_nome TEXT,
    total             INT,
    media             NUMERIC,
    nota1             INT,
    nota2             INT,
    nota3             INT,
    nota4             INT,
    nota5             INT,
    indice            INT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_prof UUID := p_profissional;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        -- Quem não é admin vê só a própria satisfação.
        IF v_prof IS NOT NULL AND v_prof <> auth.uid() THEN
            RAISE EXCEPTION '%', public.msg('satisfacao.sem_permissao') USING ERRCODE = '42501';
        END IF;
        v_prof := auth.uid();
    END IF;
    IF p_de IS NULL OR p_ate IS NULL OR p_ate < p_de THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.periodo_invalido') USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT av.profissional_id,
           pf.nome_completo,
           count(*)::int,
           round(avg(av.nota), 2),
           count(*) FILTER (WHERE av.nota = 1)::int,
           count(*) FILTER (WHERE av.nota = 2)::int,
           count(*) FILTER (WHERE av.nota = 3)::int,
           count(*) FILTER (WHERE av.nota = 4)::int,
           count(*) FILTER (WHERE av.nota = 5)::int,
           round((count(*) FILTER (WHERE av.nota = 5) - count(*) FILTER (WHERE av.nota <= 3)) * 100.0
                 / count(*))::int
      FROM public.avaliacoes av
      LEFT JOIN public.perfis pf ON pf.id = av.profissional_id
     WHERE av.clinica_id = p_clinica
       AND av.criado_em >= p_de AND av.criado_em <= p_ate
       AND (v_prof IS NULL OR av.profissional_id = v_prof)
     GROUP BY av.profissional_id, pf.nome_completo
     ORDER BY count(*) DESC, pf.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.satisfacao_resumo(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.satisfacao_resumo(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO authenticated;

-- ── 10. Para retornar ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.avaliacoes_para_retornar(p_clinica UUID)
RETURNS TABLE (
    avaliacao_id      UUID,
    agendamento_id    UUID,
    cliente_id        UUID,
    cliente_nome      TEXT,
    cliente_telefone  TEXT,
    profissional_nome TEXT,
    servico_nome      TEXT,
    data_atendimento  TIMESTAMPTZ,
    nota              INT,
    comentario        TEXT,
    criado_em         TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.sem_permissao') USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT av.id, av.agendamento_id, av.cliente_id, pc.nome_completo, pc.telefone,
           pp.nome_completo, s.nome, a.data_hora, av.nota, av.comentario, av.criado_em
      FROM public.avaliacoes av
      JOIN public.agendamentos a ON a.id = av.agendamento_id
      LEFT JOIN public.perfis pc ON pc.id = av.cliente_id
      LEFT JOIN public.perfis pp ON pp.id = av.profissional_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
     WHERE av.clinica_id = p_clinica
       AND av.nota <= 3
       AND NOT EXISTS (SELECT 1 FROM public.avaliacoes_retornos r WHERE r.avaliacao_id = av.id)
     ORDER BY av.criado_em DESC
     LIMIT 200;
END;
$$;
REVOKE ALL ON FUNCTION public.avaliacoes_para_retornar(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.avaliacoes_para_retornar(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.resolver_avaliacao(p_avaliacao UUID, p_observacao TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_av  public.avaliacoes;
    v_obs TEXT := btrim(COALESCE(p_observacao, ''));
BEGIN
    SELECT * INTO v_av FROM public.avaliacoes WHERE id = p_avaliacao;
    IF auth.uid() IS NULL OR v_av.id IS NULL
       OR NOT (public.is_clinic_member(v_av.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.avaliacao_invalida') USING ERRCODE = 'P0002';
    END IF;
    IF NOT (public.is_clinic_admin(v_av.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF v_av.nota > 3 THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.nao_precisa_retorno') USING ERRCODE = 'P0001';
    END IF;
    IF char_length(v_obs) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION '%', public.msg('satisfacao.observacao_invalida') USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.avaliacoes_retornos (avaliacao_id, clinica_id, resolvida_por, observacao)
    VALUES (v_av.id, v_av.clinica_id, auth.uid(), v_obs)
    ON CONFLICT (avaliacao_id) DO UPDATE
        SET observacao = EXCLUDED.observacao, resolvida_por = EXCLUDED.resolvida_por, resolvida_em = now();
END;
$$;
REVOKE ALL ON FUNCTION public.resolver_avaliacao(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_avaliacao(UUID, TEXT) TO authenticated;
