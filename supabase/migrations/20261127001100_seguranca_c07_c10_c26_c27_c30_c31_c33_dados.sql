-- ============================================================================
-- Segurança C07, C10, C26, C27, C30, C31 e C33: regras do banco
-- ----------------------------------------------------------------------------
-- C07: fn_cliente_da_clinica só responde sobre a própria pessoa, para a equipe
--      da clínica perguntada ou para o servidor.
-- C10: registrar_consentimento só grava o aceite do cadastro (documento e
--      contexto fixos), para a própria conta logada ou para conta criada há
--      menos de 1 hora, sem duplicar.
-- C26: feed de atividades: a equipe só lê e marca como lida. Escrever é só
--      pelo servidor (registrar_atividade e os triggers de auditoria).
-- C27: NFS-e criada pelo app sempre começa pendente, sem número nem PDF, em
--      nome de quem criou.
-- C30: busca exata de cliente de outra clínica devolve só o nome e o contato
--      que a pessoa digitou (sem o outro contato e sem foto).
-- C31: avaliação só de atendimento concluído; o profissional vem do
--      agendamento.
-- C33: cliente não marca no passado nem em horário bloqueado.
--
-- Teste: supabase/tests/seguranca_c07_c10_c26_c27_c30_c31_c33_dados.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. C07: fn_cliente_da_clinica
--    (corpo de 20261120040000_fase1_dados_publicos.sql + quem pode perguntar)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL
       AND (p_cliente IS NULL
            OR p_cliente = auth.uid()
            OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
            OR public.is_clinic_member(p_clinica)
            OR public.is_super_admin())
       AND (
        EXISTS (SELECT 1 FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                 WHERE pc.clinica_id = p_clinica AND pc.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.lista_espera le
                 WHERE le.clinica_id = p_clinica AND le.cliente_id = COALESCE(p_cliente, auth.uid()))
    );
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. C30: buscar_clientes
--    (corpo de 20261120040000_fase1_dados_publicos.sql; muda o que volta para
--    quem não é cliente da clínica)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super   BOOLEAN := public.is_super_admin();
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo,
           -- Fora da clínica: só o contato que a pessoa digitou.
           CASE WHEN m.vinculo OR v_super OR m.por_email THEN p.email END,
           CASE WHEN m.vinculo OR v_super OR m.por_telefone THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           p.criado_em
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR m.por_email
         OR m.por_telefone
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. C10: registrar_consentimento
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid    UUID;
    v_criado TIMESTAMPTZ;
    v_id     UUID;
BEGIN
    -- Só o aceite do cadastro. Outros registros (ex.: exclusao_conta) são do servidor.
    IF p_documento IS DISTINCT FROM 'privacidade_termos'
       OR p_contexto IS NULL OR p_contexto NOT IN ('cadastro_cliente', 'cadastro_clinica')
       OR p_versao IS NULL OR length(btrim(p_versao)) = 0 OR length(p_versao) > 20 THEN
        RAISE EXCEPTION 'consentimento_invalido';
    END IF;

    SELECT p.id, u.created_at INTO v_uid, v_criado
      FROM public.perfis p
      JOIN auth.users u ON u.id = p.id
     WHERE lower(btrim(p.email)) = lower(btrim(p_email))
     LIMIT 1;
    IF v_uid IS NULL THEN RAISE EXCEPTION 'consentimento_invalido'; END IF;

    -- Logado: só a própria conta. Sem sessão: só conta recém-criada (o cadastro).
    IF auth.uid() IS NOT NULL THEN
        IF v_uid <> auth.uid() THEN RAISE EXCEPTION 'consentimento_invalido'; END IF;
    ELSIF v_criado IS NULL OR v_criado < now() - interval '1 hour' THEN
        RAISE EXCEPTION 'consentimento_invalido';
    END IF;

    SELECT c.id INTO v_id FROM public.consentimentos c
     WHERE c.user_id = v_uid AND c.documento = p_documento AND c.versao = p_versao
     LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, lower(btrim(p_email)), p_documento, p_versao, p_contexto, left(p_user_agent, 400))
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. C26: dashboard_atividades só leitura (e is_lida) para a equipe
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Dash: membro gerencia" ON public.dashboard_atividades;
DROP POLICY IF EXISTS "Dash: membro marca lida" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro marca lida" ON public.dashboard_atividades
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

REVOKE INSERT, DELETE, TRUNCATE ON public.dashboard_atividades FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_guard_dashboard_atividade()
RETURNS TRIGGER AS $$
BEGIN
    -- Pela API (papel authenticated/anon) só muda is_lida. Funções do servidor
    -- rodam como dono e passam direto.
    IF current_user IN ('authenticated', 'anon')
       AND (to_jsonb(NEW) - 'is_lida') IS DISTINCT FROM (to_jsonb(OLD) - 'is_lida') THEN
        RAISE EXCEPTION 'Atividade da clínica não pode ser alterada.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_dashboard_atividade ON public.dashboard_atividades;
CREATE TRIGGER trg_guard_dashboard_atividade
    BEFORE UPDATE ON public.dashboard_atividades
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_dashboard_atividade();

-- ----------------------------------------------------------------------------
-- 5. C27: NFS-e nova pelo app sempre pendente
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_nfse_nota_nova()
RETURNS TRIGGER AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_super_admin() THEN
        NEW.status := 'pendente';
        NEW.numero := NULL;
        NEW.codigo_verificacao := NULL;
        NEW.url_pdf := NULL;
        NEW.mensagem := NULL;
        NEW.criado_por := auth.uid();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_nfse_nota_nova ON public.nfse_notas;
CREATE TRIGGER trg_guard_nfse_nota_nova
    BEFORE INSERT ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_nfse_nota_nova();

-- ----------------------------------------------------------------------------
-- 6. C31: avaliação presa ao atendimento concluído
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_avaliacao()
RETURNS TRIGGER AS $$
DECLARE
    v_prof    UUID;
    v_status  TEXT;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    SELECT a.profissional_id, a.status INTO v_prof, v_status
      FROM public.agendamentos a WHERE a.id = NEW.agendamento_id;
    IF NOT FOUND THEN
        -- Agendamento de outra pessoa (a RLS não deixa ver).
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_status IS DISTINCT FROM 'concluido' THEN
        RAISE EXCEPTION 'Só é possível avaliar um atendimento concluído.' USING ERRCODE = 'check_violation';
    END IF;
    -- Profissional vem do agendamento. Clínica trocada fica para a RLS recusar
    -- (fn_avaliacao_valida confere agendamento e clínica).
    NEW.profissional_id := v_prof;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_avaliacao ON public.avaliacoes;
CREATE TRIGGER trg_guard_avaliacao
    BEFORE INSERT OR UPDATE ON public.avaliacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_avaliacao();

-- ----------------------------------------------------------------------------
-- 7. C33: agendamento criado pelo cliente respeita passado e bloqueios
--    (mesma regra de cliente_reagendar_agendamento em 20261120000000_fase1_blindar.sql)
-- ----------------------------------------------------------------------------
-- Horário cai num bloqueio da agenda? (lê bloqueios_agenda como dono)
CREATE OR REPLACE FUNCTION public.fn_horario_bloqueado(
    p_clinica UUID, p_profissional UUID, p_servico UUID, p_data_hora TIMESTAMPTZ
) RETURNS BOOLEAN AS $$
DECLARE
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = p_servico;
    v_local := p_data_hora AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    RETURN EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = p_clinica
           AND (b.profissional_id = p_profissional OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_horario_bloqueado(UUID, UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_horario_bloqueado(UUID, UUID, UUID, TIMESTAMPTZ) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento_cliente_horario()
RETURNS TRIGGER AS $$
BEGIN
    -- Só o cliente marcando pela API. A equipe pode lançar atendimento passado.
    IF current_user <> 'authenticated'
       OR NEW.cliente_id IS DISTINCT FROM auth.uid()
       OR public.is_clinic_member(NEW.clinica_id)
       OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF NEW.data_hora IS NULL OR NEW.data_hora <= now() THEN
        RAISE EXCEPTION 'data_invalida' USING ERRCODE = 'check_violation';
    END IF;
    IF public.fn_horario_bloqueado(NEW.clinica_id, NEW.profissional_id, NEW.servico_id, NEW.data_hora) THEN
        RAISE EXCEPTION 'horario_bloqueado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_agendamento_cliente_horario ON public.agendamentos;
CREATE TRIGGER trg_guard_agendamento_cliente_horario
    BEFORE INSERT ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_agendamento_cliente_horario();
