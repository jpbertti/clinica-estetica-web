-- ============================================================================
-- Agenda e app da cliente (teste de uso real, T-26, T-27 e T-30)
-- ----------------------------------------------------------------------------
-- T-26: a cliente escolhia o motivo do cancelamento e ele se perdia. Agora fica
--       no agendamento (motivo_cancelamento), só a cliente grava, e sai quando o
--       agendamento volta a valer.
-- T-27: atendimento de um dia que ainda não chegou não pode ser concluído nem
--       marcado como falta, por nenhuma tela. A regra é do banco.
-- T-30: a clínica corrige nome, telefone e e-mail da cliente (editar_cliente),
--       com limites: o perfil é um só para todas as clínicas.
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('agendamento.dia_nao_chegou', 'Este atendimento é de um dia que ainda não chegou. Só dá para concluir ou marcar falta no dia.'),
    ('editar_cliente.sem_permissao', 'Sem permissão para editar esta cliente.'),
    ('editar_cliente.so_ela', 'Só a própria cliente pode mudar estes dados, pelo app, em Perfil.'),
    ('editar_cliente.email_so_ela', 'Esta cliente já entra no app com este e-mail. Só ela pode trocar.'),
    ('editar_cliente.nome_invalido', 'Informe o nome da cliente, com até 150 letras.'),
    ('editar_cliente.telefone_invalido', 'Informe um telefone com DDD.'),
    ('editar_cliente.email_invalido', 'E-mail inválido.'),
    ('editar_cliente.email_em_uso', 'E-mail já cadastrado.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- T-26 e T-27: motivo do cancelamento e dia que ainda não chegou
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS motivo_cancelamento TEXT;
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS chk_agendamentos_motivo_cancelamento_tamanho;
ALTER TABLE public.agendamentos ADD CONSTRAINT chk_agendamentos_motivo_cancelamento_tamanho
    CHECK (char_length(motivo_cancelamento) <= 500);
COMMENT ON COLUMN public.agendamentos.motivo_cancelamento IS
    'Por que a cliente cancelou, nas palavras dela. Só as funções de cancelamento gravam.';

CREATE OR REPLACE FUNCTION public.fn_regras_status_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_requisicao_do_app() THEN
        NEW.motivo_cancelamento := CASE WHEN TG_OP = 'UPDATE' THEN OLD.motivo_cancelamento END;
    END IF;
    IF NEW.status IS DISTINCT FROM 'cancelado' THEN
        NEW.motivo_cancelamento := NULL;
    END IF;

    -- Vale para quem está logado, também por dentro de receber_atendimento e afins.
    IF auth.uid() IS NOT NULL AND NEW.status IN ('concluido', 'ausente', 'no_show')
       AND (NEW.data_hora AT TIME ZONE 'America/Sao_Paulo')::DATE > public.fn_hoje_sp()
       AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status
            OR NEW.data_hora IS DISTINCT FROM OLD.data_hora) THEN
        RAISE EXCEPTION '%', public.msg('agendamento.dia_nao_chegou') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_af_regras_status_agendamento ON public.agendamentos;
CREATE TRIGGER trg_af_regras_status_agendamento
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_regras_status_agendamento();
REVOKE ALL ON FUNCTION public.fn_regras_status_agendamento() FROM PUBLIC, anon, authenticated;

-- Mudam de assinatura (motivo opcional): a versão antiga sai para não haver duas.
DROP FUNCTION IF EXISTS public.cliente_cancelar_agendamento(UUID);
DROP FUNCTION IF EXISTS public.cliente_cancelar_com_taxa(UUID);
DROP FUNCTION IF EXISTS public.fn_falta_cancelar_com_taxa(UUID);

CREATE OR REPLACE FUNCTION public.cliente_cancelar_agendamento(p_agendamento UUID, p_motivo TEXT DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a          public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR a.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);
    v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;

    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_reembolso,
           motivo_cancelamento = NULLIF(left(btrim(p_motivo), 500), '')
     WHERE id = a.id;

    RETURN jsonb_build_object('status', 'cancelado', 'reembolso_pendente', v_reembolso);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_cancelar_agendamento(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_agendamento(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_falta_cancelar_com_taxa(p_agendamento UUID, p_motivo TEXT DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_prev  JSONB;
    v_taxa  NUMERIC;
    v_abat  NUMERIC;
    v_dev   NUMERIC;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF a.status NOT IN ('pendente', 'confirmado') OR a.data_hora <= now() THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_encerrado') USING ERRCODE = 'check_violation';
    END IF;
    v_prev := public.fn_falta_previa(a);
    IF (v_prev ->> 'dentro_prazo')::BOOLEAN THEN
        RAISE EXCEPTION '%', public.msg('faltas.dentro_do_prazo') USING ERRCODE = 'check_violation';
    END IF;
    IF a.politica_taxa IS NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_taxa') USING ERRCODE = 'check_violation';
    END IF;

    v_taxa := (v_prev ->> 'taxa')::NUMERIC;
    v_abat := (v_prev ->> 'abatido')::NUMERIC;
    v_dev  := (v_prev ->> 'devolver')::NUMERIC;

    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_dev > 0,
           motivo_cancelamento = NULLIF(left(btrim(p_motivo), 500), '')
     WHERE id = a.id;

    INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora,
                                           taxa_valor, taxa_abatida, devolver, taxa_status)
    VALUES (a.clinica_id, a.cliente_id, a.id, 'cancelamento_tardio', a.data_hora,
            v_taxa, v_abat, v_dev,
            CASE WHEN v_taxa <= 0 THEN NULL WHEN v_abat >= v_taxa THEN 'quitada' ELSE 'pendente' END);

    RETURN jsonb_build_object('status', 'cancelado', 'taxa', v_taxa, 'abatido', v_abat,
                              'a_pagar', v_taxa - v_abat, 'devolver', v_dev,
                              'reembolso_pendente', v_dev > 0);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_falta_cancelar_com_taxa(UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cliente_cancelar_com_taxa(p_agendamento UUID, p_motivo TEXT DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.agendamentos a WHERE a.id = p_agendamento AND a.cliente_id = auth.uid()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    RETURN public.fn_falta_cancelar_com_taxa(p_agendamento, p_motivo);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_cancelar_com_taxa(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_com_taxa(UUID, TEXT) TO authenticated, service_role;

-- O aviso diz que há motivo, sem o texto: pode ser de saúde e aparecer na tela bloqueada.
CREATE OR REPLACE FUNCTION public.fn_notificar_evento_cliente()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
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
            || CASE WHEN NEW.motivo_cancelamento IS NOT NULL THEN ' O motivo está no agendamento.' ELSE '' END
            || CASE WHEN NEW.reembolso_pendente THEN ' Reembolso pendente.' ELSE '' END,
            'cancelamento', jsonb_build_object('agendamentoId', NEW.id));
    END IF;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- T-30: a clínica corrige os dados da cliente
-- ----------------------------------------------------------------------------
-- O que a clínica pode corrigir:
--   dados (nome e telefone): cliente ligada só a esta clínica. O perfil é um só, e
--     um telefone trocado levaria os lembretes de outra clínica para outra pessoa.
--   email: além disso, só enquanto ela nunca entrou no app. Depois, o e-mail é o
--     login dela, e trocá-lo daria a conta para outra pessoa.
CREATE OR REPLACE FUNCTION public.edicao_da_cliente(p_clinica UUID, p_cliente UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_dados BOOLEAN;
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin())
       OR NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                       WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
        RETURN jsonb_build_object('dados', false, 'email', false);
    END IF;
    v_dados := EXISTS (SELECT 1 FROM public.perfis p WHERE p.id = p_cliente AND p.tipo = 'cliente' AND p.ativo)
        AND NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                         WHERE cc.cliente_id = p_cliente AND cc.clinica_id <> p_clinica);
    RETURN jsonb_build_object(
        'dados', v_dados,
        'email', v_dados AND EXISTS (SELECT 1 FROM auth.users u
                                      WHERE u.id = p_cliente AND u.last_sign_in_at IS NULL));
END;
$$;
REVOKE ALL ON FUNCTION public.edicao_da_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edicao_da_cliente(UUID, UUID) TO authenticated, service_role;

-- p_email nulo: não mexe no e-mail.
CREATE OR REPLACE FUNCTION public.editar_cliente(
    p_clinica UUID, p_cliente UUID, p_nome TEXT, p_telefone TEXT, p_email TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_nome  TEXT := regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g');
    v_tel   TEXT := NULLIF(btrim(COALESCE(p_telefone, '')), '');
    v_email TEXT := lower(btrim(p_email));
    v_pode  JSONB;
    v_ator  TEXT;
    v_mudou TEXT[] := '{}';
    p       public.perfis;
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin())
       OR NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                       WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
        RAISE EXCEPTION '%', public.msg('editar_cliente.sem_permissao') USING ERRCODE = '42501';
    END IF;
    SELECT * INTO p FROM public.perfis WHERE id = p_cliente FOR UPDATE;
    v_pode := public.edicao_da_cliente(p_clinica, p_cliente);
    IF NOT (v_pode ->> 'dados')::BOOLEAN THEN
        RAISE EXCEPTION '%', public.msg('editar_cliente.so_ela') USING ERRCODE = 'check_violation';
    END IF;

    IF v_nome = '' OR char_length(v_nome) > 150 THEN
        RAISE EXCEPTION '%', public.msg('editar_cliente.nome_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_nome IS DISTINCT FROM p.nome_completo THEN
        v_mudou := v_mudou || 'nome'::TEXT;
    END IF;

    IF v_tel IS DISTINCT FROM p.telefone THEN
        -- Já tinha telefone: corrige, mas não apaga (os lembretes param).
        IF length(regexp_replace(COALESCE(v_tel, ''), '\D', '', 'g')) NOT BETWEEN 10 AND 13 THEN
            RAISE EXCEPTION '%', public.msg('editar_cliente.telefone_invalido') USING ERRCODE = 'check_violation';
        END IF;
        IF public.fn_telefone_em_uso(v_tel, p_cliente) THEN
            RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
        END IF;
        v_mudou := v_mudou || 'telefone'::TEXT;
    END IF;

    IF v_email IS NOT NULL AND v_email IS DISTINCT FROM lower(p.email) THEN
        IF NOT (v_pode ->> 'email')::BOOLEAN THEN
            RAISE EXCEPTION '%', public.msg('editar_cliente.email_so_ela') USING ERRCODE = 'check_violation';
        END IF;
        IF length(v_email) > 254 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'
           OR public.fn_email_importado(v_email) THEN
            RAISE EXCEPTION '%', public.msg('editar_cliente.email_invalido') USING ERRCODE = 'check_violation';
        END IF;
        IF EXISTS (SELECT 1 FROM auth.users u WHERE lower(btrim(u.email)) = v_email)
           OR EXISTS (SELECT 1 FROM public.perfis x WHERE lower(btrim(x.email)) = v_email) THEN
            RAISE EXCEPTION '%', public.msg('editar_cliente.email_em_uso') USING ERRCODE = 'unique_violation';
        END IF;
        -- Os links já mandados para o e-mail errado deixam de valer.
        UPDATE auth.users
           SET email = v_email, recovery_token = '', confirmation_token = '', updated_at = now()
         WHERE id = p_cliente;
        DELETE FROM auth.one_time_tokens WHERE user_id = p_cliente;
        UPDATE auth.identities
           SET identity_data = identity_data || jsonb_build_object('email', v_email),
               provider_id = v_email, updated_at = now()
         WHERE user_id = p_cliente AND provider = 'email';
        v_mudou := v_mudou || 'e-mail'::TEXT;
    END IF;

    IF cardinality(v_mudou) = 0 THEN
        RETURN;
    END IF;
    UPDATE public.perfis
       SET nome_completo = v_nome, telefone = v_tel,
           email = CASE WHEN 'e-mail' = ANY (v_mudou) THEN v_email ELSE email END
     WHERE id = p_cliente;

    SELECT nome_completo INTO v_ator FROM public.perfis WHERE id = auth.uid();
    PERFORM public.registrar_atividade_dashboard(
        p_clinica, 'cliente', 'Cliente: ' || v_nome,
        COALESCE(v_ator, 'A equipe') || ' corrigiu ' || array_to_string(v_mudou, ', ') || ' de "' || v_nome || '".',
        jsonb_build_object('entidade', 'Cliente', 'ator_nome', v_ator, 'registro_id', p_cliente),
        auth.uid());
    -- Quem já usa o app fica sabendo da mudança.
    IF NOT (v_pode ->> 'email')::BOOLEAN THEN
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo)
        VALUES (p_cliente, p_clinica, 'Seus dados foram corrigidos',
                'A clínica corrigiu ' || array_to_string(v_mudou, ' e ') || ' no seu cadastro. Confira em Perfil.',
                'sistema');
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.editar_cliente(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.editar_cliente(UUID, UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;
