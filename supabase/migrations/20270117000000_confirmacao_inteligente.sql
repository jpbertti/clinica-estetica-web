-- ============================================================================
-- Item 13.6, PR A: confirmação inteligente (banco)
-- ----------------------------------------------------------------------------
-- Escopo aprovado em 24/12/2026 (todas as recomendações, D1 a D7).
--
-- A confirmação da cliente fica registrada à parte do status (o "confirmado"
-- também é marcado pela clínica e pelo pagamento): presenca_confirmada_em e
-- presenca_confirmada_por ('cliente' ou 'clinica'). A cliente confirma pelo
-- link do lembrete (agendamento_acao_token 'confirmar') ou pelo app
-- (confirmar_presenca); a clínica marca "Confirmou por telefone"
-- (confirmar_presenca_clinica). Remarcar zera a confirmação e o aviso.
--
-- Configuração em lembretes_config: confirmacao_ativa e confirmacao_prazo_horas
-- (1 a 48, padrão 6). Só vale com os lembretes ligados.
--
-- Aviso: fn_avisar_sem_confirmacao, a cada 15 minutos. Lembrete enviado
-- (lembretes_log) há mais de X horas, sem confirmação, de atendimento que ainda
-- vai acontecer e sem aviso anterior. Se o atendimento chega antes, o aviso sai
-- quando faltam 2 h (e pelo menos 30 min depois do lembrete). Vai para os
-- admins e para a profissional do atendimento (D3), notificação
-- 'sem_confirmacao'. Entram todos os atendimentos com lembrete (D6).
--
-- Liberar horário (liberar_horario): só a clínica, pelo botão (D2). Cancela,
-- avisa a cliente ('horario_liberado') e não conta como falta nem gera taxa
-- (D5: o registro de falta só nasce de no_show/ausente ou do cancelamento com
-- taxa feito pela cliente). lista_espera_para_horario mostra quem da lista de
-- espera combina com o horário. Sem trava de plano (D7). Sem e-mail (D4).
--
-- Teste: supabase/tests/confirmacao_inteligente.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS presenca_confirmada_em  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS presenca_confirmada_por TEXT
        CHECK (presenca_confirmada_por IS NULL OR presenca_confirmada_por IN ('cliente', 'clinica')),
    ADD COLUMN IF NOT EXISTS presenca_aviso_em       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS remarcado_em            TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS liberado_em             TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS liberado_por            UUID REFERENCES public.perfis(id) ON DELETE SET NULL;

ALTER TABLE public.lembretes_config
    ADD COLUMN IF NOT EXISTS confirmacao_ativa       BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS confirmacao_prazo_horas INT NOT NULL DEFAULT 6
        CHECK (confirmacao_prazo_horas BETWEEN 1 AND 48);

-- A lista "Sem confirmação" da clínica.
CREATE INDEX IF NOT EXISTS idx_ag_sem_confirmacao
    ON public.agendamentos (clinica_id, data_hora)
    WHERE presenca_aviso_em IS NOT NULL AND presenca_confirmada_em IS NULL;

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('confirmacao.nao_encontrado', 'Agendamento não encontrado.'),
    ('confirmacao.sem_permissao', 'Só o admin ou a profissional do atendimento podem fazer isso.'),
    ('confirmacao.encerrado', 'Este agendamento já foi cancelado, concluído ou já passou.'),
    ('confirmacao.ja_confirmada', 'A cliente já confirmou a presença. Se precisar cancelar, use a agenda.'),
    ('confirmacao.sem_permissao_espera', 'Você não tem permissão para ver a lista de espera.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Gatilho: só o servidor grava a presença; remarcar zera ──────────────
CREATE OR REPLACE FUNCTION public.fn_presenca_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.presenca_confirmada_em := NULL;
        NEW.presenca_confirmada_por := NULL;
        NEW.presenca_aviso_em := NULL;
        NEW.remarcado_em := NULL;
        NEW.liberado_em := NULL;
        NEW.liberado_por := NULL;
        RETURN NEW;
    END IF;

    IF NEW.data_hora IS DISTINCT FROM OLD.data_hora THEN
        NEW.presenca_confirmada_em := NULL;
        NEW.presenca_confirmada_por := NULL;
        NEW.presenca_aviso_em := NULL;
        NEW.remarcado_em := now();
        RETURN NEW;
    END IF;

    IF public.fn_requisicao_do_app() THEN
        NEW.presenca_confirmada_em := OLD.presenca_confirmada_em;
        NEW.presenca_confirmada_por := OLD.presenca_confirmada_por;
        NEW.presenca_aviso_em := OLD.presenca_aviso_em;
        NEW.remarcado_em := OLD.remarcado_em;
        NEW.liberado_em := OLD.liberado_em;
        NEW.liberado_por := OLD.liberado_por;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_presenca_agendamento ON public.agendamentos;
CREATE TRIGGER trg_presenca_agendamento
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_presenca_agendamento();

-- ── 4. Peças internas ───────────────────────────────────────────────────────
-- Agendamento em aberto (pendente ou confirmado, ainda por acontecer), travado.
CREATE OR REPLACE FUNCTION public.fn_presenca_aberto(p_agendamento UUID)
RETURNS public.agendamentos
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.agendamentos;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF a.status NOT IN ('pendente', 'confirmado') OR a.data_hora <= now() THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.encerrado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN a;
END;
$$;

-- Admin da clínica ou a profissional do atendimento.
CREATE OR REPLACE FUNCTION public.fn_presenca_da_equipe(p_ag public.agendamentos)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL
       AND public.mfa_ok()
       AND (public.is_clinic_admin(p_ag.clinica_id)
            OR (auth.uid() = p_ag.profissional_id AND public.is_clinic_member(p_ag.clinica_id)));
$$;

-- ── 5. Funções para as telas ────────────────────────────────────────────────
-- A cliente confirma pelo app (botão da notificação do lembrete e da agenda).
CREATE OR REPLACE FUNCTION public.confirmar_presenca(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.agendamentos;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR auth.uid() IS NULL OR a.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    a := public.fn_presenca_aberto(p_agendamento);
    UPDATE public.agendamentos
       SET status = 'confirmado',
           presenca_confirmada_em = COALESCE(presenca_confirmada_em, now()),
           presenca_confirmada_por = COALESCE(presenca_confirmada_por, 'cliente')
     WHERE id = a.id
     RETURNING * INTO a;
    RETURN jsonb_build_object('ok', true, 'status', a.status,
                              'confirmada_em', a.presenca_confirmada_em,
                              'confirmada_por', a.presenca_confirmada_por);
END;
$$;

-- A clínica marca "Confirmou por telefone".
CREATE OR REPLACE FUNCTION public.confirmar_presenca_clinica(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.agendamentos;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(a.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.fn_presenca_da_equipe(a) THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    a := public.fn_presenca_aberto(p_agendamento);
    UPDATE public.agendamentos
       SET status = 'confirmado',
           presenca_confirmada_em = COALESCE(presenca_confirmada_em, now()),
           presenca_confirmada_por = COALESCE(presenca_confirmada_por, 'clinica')
     WHERE id = a.id
     RETURNING * INTO a;
    RETURN jsonb_build_object('ok', true, 'status', a.status,
                              'confirmada_em', a.presenca_confirmada_em,
                              'confirmada_por', a.presenca_confirmada_por);
END;
$$;

-- Lista "Sem confirmação": avisados, sem confirmação, ainda por acontecer.
-- O admin vê todos; a profissional, só os dela.
CREATE OR REPLACE FUNCTION public.sem_confirmacao(p_clinica UUID)
RETURNS TABLE (
    agendamento_id    UUID,
    data_hora         TIMESTAMPTZ,
    status            TEXT,
    cliente_id        UUID,
    cliente_nome      TEXT,
    cliente_telefone  TEXT,
    servico_id        UUID,
    servico_nome      TEXT,
    profissional_id   UUID,
    profissional_nome TEXT,
    lembrete_em       TIMESTAMPTZ,
    aviso_em          TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin BOOLEAN;
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_clinic_member(p_clinica) OR NOT public.mfa_ok() THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_admin := public.is_clinic_admin(p_clinica);
    RETURN QUERY
    SELECT a.id, a.data_hora, a.status, a.cliente_id, cp.nome_completo, cp.telefone,
           a.servico_id, s.nome, a.profissional_id, pp.nome_completo, l.criado_em, a.presenca_aviso_em
      FROM public.agendamentos a
      JOIN public.perfis cp ON cp.id = a.cliente_id
      JOIN public.servicos s ON s.id = a.servico_id
      JOIN public.perfis pp ON pp.id = a.profissional_id
      LEFT JOIN public.lembretes_log l ON l.agendamento_id = a.id
     WHERE a.clinica_id = p_clinica
       AND a.presenca_aviso_em IS NOT NULL
       AND a.presenca_confirmada_em IS NULL
       AND a.status IN ('pendente', 'confirmado')
       AND a.data_hora > now()
       AND (v_admin OR a.profissional_id = auth.uid())
     ORDER BY a.data_hora;
END;
$$;

-- Liberar horário: cancela, avisa a cliente e não conta como falta.
CREATE OR REPLACE FUNCTION public.liberar_horario(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
    v_servico   TEXT;
    v_slug      TEXT;
    v_quando    TEXT;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(a.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.fn_presenca_da_equipe(a) THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    a := public.fn_presenca_aberto(p_agendamento);
    IF a.presenca_confirmada_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.ja_confirmada') USING ERRCODE = 'check_violation';
    END IF;

    v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
    UPDATE public.agendamentos
       SET status = 'cancelado',
           reembolso_pendente = v_reembolso,
           liberado_em = now(),
           liberado_por = auth.uid()
     WHERE id = a.id;

    SELECT s.nome INTO v_servico FROM public.servicos s WHERE s.id = a.servico_id;
    SELECT c.slug INTO v_slug FROM public.clinicas c WHERE c.id = a.clinica_id;
    v_quando := to_char(a.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM "às" HH24:MI');
    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (a.cliente_id, a.clinica_id, 'Agendamento cancelado',
            'Seu agendamento de ' || COALESCE(v_servico, 'atendimento') || ' em ' || v_quando
            || ' foi cancelado porque a presença não foi confirmada. Para marcar de novo, fale com a clínica ou agende pelo app.',
            'horario_liberado',
            jsonb_build_object(
                'url', '/c/' || v_slug, 'link', '/c/' || v_slug, 'agendamentoId', a.id,
                'i18n', jsonb_build_object(
                    'titleKey', 'notificacoes.horarioLiberado.title',
                    'msgKey', 'notificacoes.horarioLiberado.msg',
                    'params', jsonb_build_object(
                        'servico', COALESCE(v_servico, ''),
                        'quando', to_char(a.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')))));

    RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);
END;
$$;

-- Quem da lista de espera combina com o horário do agendamento: mesmo serviço
-- (ou sem serviço), mesma profissional (ou qualquer), dia da semana e faixa
-- de hora. Primeiro quem pediu o mesmo serviço e a mesma profissional.
CREATE OR REPLACE FUNCTION public.lista_espera_para_horario(p_agendamento UUID)
RETURNS TABLE (
    espera_id          UUID,
    cliente_id         UUID,
    cliente_nome       TEXT,
    cliente_telefone   TEXT,
    servico_nome       TEXT,
    profissional_nome  TEXT,
    preferencia        TEXT,
    mesmo_servico      BOOLEAN,
    mesma_profissional BOOLEAN,
    criado_em          TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a      public.agendamentos;
    v_dia  INT;
    v_hora TIME;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(a.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(a.clinica_id, 'lista_espera') THEN
        RAISE EXCEPTION '%', public.msg('confirmacao.sem_permissao_espera') USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_dia := EXTRACT(DOW FROM a.data_hora AT TIME ZONE 'America/Sao_Paulo')::INT;
    v_hora := (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::TIME;

    RETURN QUERY
    SELECT e.id, e.cliente_id, cp.nome_completo, cp.telefone, s.nome, pp.nome_completo, e.preferencia,
           e.servico_id IS NOT NULL, e.profissional_id IS NOT NULL, e.criado_em
      FROM public.lista_espera e
      JOIN public.perfis cp ON cp.id = e.cliente_id
      LEFT JOIN public.servicos s ON s.id = e.servico_id
      LEFT JOIN public.perfis pp ON pp.id = e.profissional_id
     WHERE e.clinica_id = a.clinica_id
       AND e.status = 'aguardando'
       AND e.cliente_id <> a.cliente_id
       AND (e.servico_id IS NULL OR e.servico_id = a.servico_id)
       AND (e.profissional_id IS NULL OR e.profissional_id = a.profissional_id)
       AND (cardinality(e.dias_semana) = 0 OR v_dia = ANY (e.dias_semana))
       AND (e.hora_inicio IS NULL OR v_hora >= e.hora_inicio)
       AND (e.hora_fim IS NULL OR v_hora <= e.hora_fim)
     ORDER BY (e.servico_id IS NOT NULL) DESC, (e.profissional_id IS NOT NULL) DESC, e.criado_em
     LIMIT 20;
END;
$$;

-- ── 6. Link do lembrete: "Confirmar" grava a presença ──────────────────────
CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
    v_res       JSONB;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;
    IF a.data_hora <= now() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'expirado', 'status', a.status);
    END IF;

    IF p_acao = 'confirmar' THEN
        IF a.status NOT IN ('pendente', 'confirmado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos
           SET status = 'confirmado',
               presenca_confirmada_em = COALESCE(presenca_confirmada_em, now()),
               presenca_confirmada_por = COALESCE(presenca_confirmada_por, 'cliente')
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'confirmado');

    ELSIF p_acao = 'cancelar' THEN
        BEGIN
            a := public.fn_checar_prazo_cliente(a.id);
        EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status,
                                      'previa', public.fn_falta_previa(a));
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSIF p_acao = 'cancelar_com_taxa' THEN
        BEGIN
            v_res := public.fn_falta_cancelar_com_taxa(a.id);
        EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        RETURN v_res || jsonb_build_object('ok', true);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;

-- ── 7. Aviso de sem confirmação (a cada 15 minutos) ────────────────────────
CREATE OR REPLACE FUNCTION public.fn_avisar_sem_confirmacao()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r        RECORD;
    v_n      INT := 0;
    v_quando TEXT;
BEGIN
    FOR r IN
        SELECT a.id, a.clinica_id, a.cliente_id, a.profissional_id, a.data_hora,
               s.nome AS servico, cp.nome_completo AS cliente, cp.telefone
          FROM public.agendamentos a
          JOIN public.lembretes_config c ON c.clinica_id = a.clinica_id AND c.ativo AND c.confirmacao_ativa
          JOIN public.lembretes_log l ON l.agendamento_id = a.id
          JOIN public.servicos s ON s.id = a.servico_id
          JOIN public.perfis cp ON cp.id = a.cliente_id
         WHERE a.status IN ('pendente', 'confirmado')
           AND a.data_hora > now()
           AND a.presenca_confirmada_em IS NULL
           AND a.presenca_aviso_em IS NULL
           AND l.criado_em > COALESCE(a.remarcado_em, '-infinity'::TIMESTAMPTZ)
           AND (l.criado_em + make_interval(hours => c.confirmacao_prazo_horas) <= now()
                OR (a.data_hora - interval '2 hours' <= now()
                    AND l.criado_em + interval '30 minutes' <= now()))
         FOR UPDATE OF a SKIP LOCKED
    LOOP
        UPDATE public.agendamentos SET presenca_aviso_em = now() WHERE id = r.id;
        v_n := v_n + 1;
        v_quando := to_char(r.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM "às" HH24:MI');

        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        SELECT d.user_id, r.clinica_id, 'Sem confirmação',
               COALESCE(r.cliente, 'A cliente') || ' não confirmou ' || r.servico || ' em ' || v_quando
               || '. Ligue ou mande uma mensagem.',
               'sem_confirmacao',
               jsonb_build_object(
                   'url', d.url, 'link', d.url, 'agendamentoId', r.id,
                   'clienteId', r.cliente_id, 'telefone', r.telefone,
                   'i18n', jsonb_build_object(
                       'titleKey', 'notificacoes.semConfirmacao.title',
                       'msgKey', 'notificacoes.semConfirmacao.msg',
                       'params', jsonb_build_object(
                           'cliente', COALESCE(r.cliente, ''),
                           'servico', r.servico,
                           'quando', to_char(r.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI'))))
          FROM (
              SELECT DISTINCT ON (pc.profissional_id) pc.profissional_id AS user_id,
                     CASE WHEN pc.papel = 'admin' THEN '/admin' ELSE '/profissional/inicio' END AS url
                FROM public.profissional_clinicas pc
                JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
               WHERE pc.clinica_id = r.clinica_id AND pc.ativo
                 AND (pc.papel = 'admin' OR pc.profissional_id = r.profissional_id)
               ORDER BY pc.profissional_id, (pc.papel = 'admin') DESC
          ) d;
    END LOOP;
    RETURN v_n;
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'avisar_sem_confirmacao') THEN
        PERFORM cron.unschedule('avisar_sem_confirmacao');
    END IF;
END $$;

SELECT cron.schedule('avisar_sem_confirmacao', '*/15 * * * *',
                     $$SELECT public.fn_avisar_sem_confirmacao();$$);

-- ── 8. Quem chama ───────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_presenca_agendamento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_presenca_aberto(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_presenca_da_equipe(public.agendamentos) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_avisar_sem_confirmacao() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_avisar_sem_confirmacao() TO service_role;

REVOKE ALL ON FUNCTION public.confirmar_presenca(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirmar_presenca_clinica(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sem_confirmacao(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.liberar_horario(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lista_espera_para_horario(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.agendamento_acao_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirmar_presenca(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirmar_presenca_clinica(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sem_confirmacao(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.liberar_horario(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lista_espera_para_horario(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated, service_role;
