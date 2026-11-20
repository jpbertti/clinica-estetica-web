-- ============================================================================
-- Fase 1 — Notificações e feed de atividades
-- ----------------------------------------------------------------------------
-- Antes: policy "Notif: sistema insere" WITH CHECK (true) deixava QUALQUER um
-- (inclusive sem login) criar notificação para qualquer usuário, e as funções
-- notificar_admins / fn_fidelidade_notificar / registrar_atividade_dashboard
-- podiam ser chamadas por anon.
--
-- Agora:
-- * Usuário logado cria notificação só para si mesmo, ou — se for membro
--   (admin/profissional) de uma clínica — para membros e clientes dessa clínica.
-- * Remetente, data e "lida" são definidos pelo servidor.
-- * Avisos que o CLIENTE gerava pelo navegador (novo agendamento, cancelamento)
--   passam a ser criados por trigger no banco.
-- * notificar_admins / fn_fidelidade_notificar: só uso interno.
-- * registrar_atividade_dashboard: só interno; o app usa registrar_atividade
--   (exige vínculo com a clínica e grava em nome de quem chamou).
-- ============================================================================

-- ── Quem pode notificar quem ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_pode_notificar(p_dest UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_dest = auth.uid()
        OR public.is_super_admin()
        OR EXISTS (
            SELECT 1
              FROM public.profissional_clinicas me
             WHERE me.profissional_id = auth.uid()
               AND me.ativo
               AND (p_clinica IS NULL OR me.clinica_id = p_clinica)
               AND (
                    EXISTS (SELECT 1 FROM public.profissional_clinicas d
                             WHERE d.clinica_id = me.clinica_id AND d.profissional_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.agendamentos a
                             WHERE a.clinica_id = me.clinica_id AND a.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                             WHERE pc.clinica_id = me.clinica_id AND pc.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.lista_espera le
                             WHERE le.clinica_id = me.clinica_id AND le.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.vendas_produtos vp
                             WHERE vp.clinica_id = me.clinica_id AND vp.cliente_id = p_dest)
               )
        );
$$;
REVOKE ALL ON FUNCTION public.fn_pode_notificar(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pode_notificar(UUID, UUID) TO authenticated;

DROP POLICY IF EXISTS "Notif: sistema insere" ON public.notificacoes;
DROP POLICY IF EXISTS "Notif: app insere" ON public.notificacoes;
CREATE POLICY "Notif: app insere" ON public.notificacoes
    FOR INSERT TO authenticated
    WITH CHECK (public.fn_pode_notificar(user_id, clinica_id));

-- ── Campos controlados pelo servidor ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_guard_notificacao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.remetente_id := auth.uid();
        NEW.data_criacao := now();
        NEW.is_lida      := false;
    ELSE
        -- O destinatário só marca como lida; o conteúdo não muda.
        NEW.user_id      := OLD.user_id;
        NEW.remetente_id := OLD.remetente_id;
        NEW.clinica_id   := OLD.clinica_id;
        NEW.titulo       := OLD.titulo;
        NEW.mensagem     := OLD.mensagem;
        NEW.tipo         := OLD.tipo;
        NEW.data_criacao := OLD.data_criacao;
        NEW.metadata     := OLD.metadata;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_notificacao ON public.notificacoes;
CREATE TRIGGER trg_aa_guard_notificacao
    BEFORE INSERT OR UPDATE ON public.notificacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_notificacao();

-- ── Funções internas: fora do alcance do app ───────────────────────────────
REVOKE ALL ON FUNCTION public.notificar_admins(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_fidelidade_notificar(UUID, UUID, INT) FROM PUBLIC, anon, authenticated;

-- ── Feed de atividades ─────────────────────────────────────────────────────
-- registrar_atividade_dashboard vira só interno (os triggers de auditoria que a
-- usam são SECURITY DEFINER e continuam funcionando). O app usa
-- registrar_atividade, que exige vínculo com a clínica e grava em nome de quem
-- chamou.
REVOKE ALL ON FUNCTION public.registrar_atividade_dashboard(UUID, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_atividade(
    p_clinica   UUID,
    p_tipo      TEXT,
    p_titulo    TEXT,
    p_descricao TEXT,
    p_metadata  JSONB DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'sem_permissao';
    END IF;
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()
            OR EXISTS (SELECT 1 FROM public.agendamentos a
                        WHERE a.clinica_id = p_clinica AND a.cliente_id = auth.uid())) THEN
        RAISE EXCEPTION 'sem_permissao';
    END IF;
    PERFORM public.registrar_atividade_dashboard(
        p_clinica, left(p_tipo, 50), left(p_titulo, 200), left(p_descricao, 1000), p_metadata, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_atividade(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_atividade(UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- ── Avisos gerados pelo cliente → trigger no banco ─────────────────────────
CREATE OR REPLACE FUNCTION public.fn_notificar_evento_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_servico TEXT;
    v_prof    TEXT;
    v_ini     TIMESTAMP;
    v_fim     TIMESTAMP;
    v_dur     INT;
    v_quando  TEXT;
BEGIN
    -- Só eventos feitos pelo próprio cliente (admin/profissional já avisam pela tela).
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM NEW.cliente_id THEN
        RETURN NEW;
    END IF;

    SELECT s.nome, COALESCE(s.duracao_minutos, 60) INTO v_servico, v_dur
      FROM public.servicos s WHERE s.id = NEW.servico_id;
    SELECT p.nome_completo INTO v_prof FROM public.perfis p WHERE p.id = NEW.profissional_id;
    v_ini := NEW.data_hora AT TIME ZONE 'America/Sao_Paulo';
    v_fim := v_ini + make_interval(mins => COALESCE(v_dur, 60));
    v_quando := to_char(v_ini, 'HH24:MI') || ' - ' || to_char(v_fim, 'HH24:MI')
                || ' no dia ' || to_char(v_ini, 'DD/MM/YYYY');

    IF TG_OP = 'INSERT' THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Novo Agendamento',
            'Um novo agendamento foi feito para ' || COALESCE(v_servico, 'um serviço') || ' às ' || v_quando || '.',
            'agendamento', jsonb_build_object('agendamentoId', NEW.id));
        IF NEW.profissional_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                            WHERE pc.clinica_id = NEW.clinica_id AND pc.profissional_id = NEW.profissional_id
                              AND pc.papel = 'admin' AND pc.ativo) THEN
            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            VALUES (NEW.profissional_id, NEW.clinica_id, 'Novo Agendamento',
                    'Você tem um novo agendamento: ' || COALESCE(v_servico, 'serviço') || ' às ' || v_quando || '.',
                    'agendamento', jsonb_build_object('agendamentoId', NEW.id));
        END IF;
    ELSIF NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado' THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Agendamento Cancelado',
            'O agendamento de ' || COALESCE(v_servico, 'um serviço') || COALESCE(' com ' || v_prof, '')
            || ' às ' || v_quando || ' foi cancelado pelo cliente.'
            || CASE WHEN NEW.reembolso_pendente THEN ' Reembolso pendente.' ELSE '' END,
            'cancelamento', jsonb_build_object('agendamentoId', NEW.id));
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notificar_evento_cliente ON public.agendamentos;
CREATE TRIGGER trg_notificar_evento_cliente
    AFTER INSERT OR UPDATE OF status ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_notificar_evento_cliente();
