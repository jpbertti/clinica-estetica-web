-- ============================================================================
-- Auditoria 12/12, V4: reserva em massa e lista de espera sem limite
-- ----------------------------------------------------------------------------
-- Uma conta nova reservou 27 horários da mesma profissional (os horários
-- somem para as clientes de verdade e o admin recebeu 28 avisos) e pôs 20
-- entradas na lista de espera. Quando a própria cliente reserva (não a equipe
-- da clínica, não o servidor):
-- 1. no máximo 3 agendamentos pendentes futuros por clínica;
-- 2. no máximo 5 reservas criadas por hora, somando todas as clínicas
--    (criado_em é sempre o do servidor, para não dar para fugir da conta);
--    as duas contas só olham o que a própria cliente reservou
--    (criado_pela_cliente): o que a equipe marca para ela não gasta o limite;
-- 3. uma entrada aberta ("aguardando") na lista de espera por clínica.
-- A equipe da clínica continua sem limite.
-- limite_reserva_cliente: a tela pergunta antes de criar o contrato de pacote.
--
-- Teste: supabase/tests/seguranca_v4_limites_de_reserva.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('reserva.limite_pendentes', 'Você já tem 3 agendamentos aguardando confirmação nesta clínica. Espere a clínica confirmar ou cancele um deles para marcar outro.'),
    ('reserva.limite_hora', 'Você fez muitas reservas na última hora. Tente de novo mais tarde.'),
    ('lista_espera.ja_na_lista', 'Você já está na lista de espera desta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS criado_pela_cliente BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_ag_reservas_da_cliente
    ON public.agendamentos(cliente_id, criado_em DESC) WHERE criado_pela_cliente;

-- Código da mensagem do limite que a cliente logada já atingiu, ou NULL.
-- Só conta as reservas de quem chama (auth.uid()).
CREATE OR REPLACE FUNCTION public.fn_motivo_limite_reserva(p_clinica UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.clinica_id = p_clinica
                 AND a.status = 'pendente' AND a.data_hora > now()) >= 3
            THEN 'reserva.limite_pendentes'
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.criado_em > now() - interval '1 hour') >= 5
            THEN 'reserva.limite_hora'
    END;
$$;
REVOKE ALL ON FUNCTION public.fn_motivo_limite_reserva(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_motivo_limite_reserva(UUID) TO authenticated, service_role;

-- Para a tela: o texto do limite da cliente logada nesta clínica, ou NULL.
CREATE OR REPLACE FUNCTION public.limite_reserva_cliente(p_clinica UUID)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_codigo TEXT;
BEGIN
    IF auth.uid() IS NULL OR public.is_clinic_member(p_clinica) THEN
        RETURN NULL;
    END IF;
    v_codigo := public.fn_motivo_limite_reserva(p_clinica);
    RETURN CASE WHEN v_codigo IS NULL THEN NULL ELSE public.msg(v_codigo) END;
END;
$$;
REVOKE ALL ON FUNCTION public.limite_reserva_cliente(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.limite_reserva_cliente(UUID) TO authenticated, service_role;

-- SECURITY INVOKER: fn_requisicao_do_app depende do papel de quem chama.
CREATE OR REPLACE FUNCTION public.fn_guard_limite_reserva()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_codigo TEXT;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.criado_pela_cliente := OLD.criado_pela_cliente;
        NEW.criado_em := OLD.criado_em;
        RETURN NEW;
    END IF;
    IF NEW.cliente_id IS DISTINCT FROM auth.uid() OR public.is_clinic_member(NEW.clinica_id) THEN
        NEW.criado_pela_cliente := false;
        RETURN NEW;
    END IF;

    NEW.criado_pela_cliente := true;
    NEW.criado_em := now();
    -- Duas abas ao mesmo tempo não passam juntas do limite.
    PERFORM pg_advisory_xact_lock(hashtextextended('reserva:' || NEW.cliente_id::text, 0));
    v_codigo := public.fn_motivo_limite_reserva(NEW.clinica_id);
    IF v_codigo IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg(v_codigo) USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_limite_reserva ON public.agendamentos;
CREATE TRIGGER trg_guard_limite_reserva
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_limite_reserva();

CREATE OR REPLACE FUNCTION public.fn_guard_lista_espera_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app()
       OR NEW.cliente_id IS DISTINCT FROM auth.uid()
       OR public.is_clinic_member(NEW.clinica_id) THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('espera:' || NEW.cliente_id::text, 0));
    IF EXISTS (SELECT 1 FROM public.lista_espera le
                WHERE le.cliente_id = NEW.cliente_id AND le.clinica_id = NEW.clinica_id
                  AND le.status = 'aguardando') THEN
        RAISE EXCEPTION '%', public.msg('lista_espera.ja_na_lista') USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_lista_espera_cliente ON public.lista_espera;
CREATE TRIGGER trg_guard_lista_espera_cliente
    BEFORE INSERT ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_lista_espera_cliente();
