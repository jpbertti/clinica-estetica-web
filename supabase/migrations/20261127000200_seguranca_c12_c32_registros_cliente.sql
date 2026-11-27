-- ============================================================================
-- Segurança C12 e C32: termo, fotos e ficha só para cliente da clínica
-- ----------------------------------------------------------------------------
-- C32: membro de qualquer clínica gravava em termos_assinados um termo
--      "assinado" para qualquer pessoa, com a data que quisesse, e a pessoa
--      não conseguia apagar. fotos_sessoes tinha o mesmo furo.
-- C12: qualquer cliente criava ficha de anamnese em qualquer clínica, ligada
--      ao atendimento de outro paciente.
--
-- Correção:
-- 1. Cliente da clínica = tem agendamento ou pacote nela. Termo, álbum e
--    ficha só são criados para cliente da clínica; o atendimento informado
--    precisa ser dessa clínica e desse cliente; o profissional, membro dela.
-- 2. Depois de criado, o registro não muda de clínica nem de cliente. Troca
--    de atendimento passa pela mesma checagem.
-- 3. Termo: assinado_em e criado_em são sempre a hora da gravação.
-- 4. Ficha: só a equipe cria (o cliente continua preenchendo a parte dele).
-- Testes: supabase/tests/seguranca_c12_c32_registros_cliente.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Checagem comum
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_cliente UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.agendamentos
                    WHERE cliente_id = p_cliente AND clinica_id = p_clinica)
        OR EXISTS (SELECT 1 FROM public.pacotes_contratados
                    WHERE cliente_id = p_cliente AND clinica_id = p_clinica);
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- Valida o vínculo de um registro clínico. Só para pedidos do app; o servidor
-- e o super admin passam direto.
CREATE OR REPLACE FUNCTION public.fn_checar_registro_cliente(
    p_op TEXT,
    p_clinica UUID, p_cliente UUID, p_agendamento UUID, p_profissional UUID,
    p_old_agendamento UUID, p_old_profissional UUID)
RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_op = 'INSERT' AND NOT public.fn_cliente_da_clinica(p_cliente, p_clinica) THEN
        RAISE EXCEPTION 'Esta pessoa não é cliente desta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_agendamento IS NOT NULL
       AND (p_op = 'INSERT' OR p_agendamento IS DISTINCT FROM p_old_agendamento)
       AND NOT EXISTS (SELECT 1 FROM public.agendamentos
                        WHERE id = p_agendamento AND clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Atendimento não é deste cliente nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_profissional IS NOT NULL
       AND (p_op = 'INSERT' OR p_profissional IS DISTINCT FROM p_old_profissional)
       AND NOT public.fn_profissional_atende(p_profissional, p_clinica) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checar_registro_cliente(TEXT, UUID, UUID, UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_checar_registro_cliente(TEXT, UUID, UUID, UUID, UUID, UUID, UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. termos_assinados
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_termo_assinado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.assinado_em := OLD.assinado_em;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.assinado_em := now();
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_termo_assinado ON public.termos_assinados;
CREATE TRIGGER trg_aa_guard_termo_assinado
    BEFORE INSERT OR UPDATE ON public.termos_assinados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_termo_assinado();

-- ----------------------------------------------------------------------------
-- 3. fotos_sessoes
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_foto_sessao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_foto_sessao ON public.fotos_sessoes;
CREATE TRIGGER trg_aa_guard_foto_sessao
    BEFORE INSERT OR UPDATE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_foto_sessao();

-- ----------------------------------------------------------------------------
-- 4. fichas_anamnese: só a equipe cria; vínculo checado
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Fichas: criar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: criar" ON public.fichas_anamnese
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_guard_ficha_vinculo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_ficha_vinculo ON public.fichas_anamnese;
CREATE TRIGGER trg_aa_guard_ficha_vinculo
    BEFORE INSERT OR UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_ficha_vinculo();
