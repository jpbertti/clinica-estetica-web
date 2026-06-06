-- ============================================================================
-- Auditoria de alterações → feed de atividades do admin (dashboard_atividades).
--
-- Registra QUEM (auth.uid()) alterou O QUE, com o detalhe das mudanças, para:
--   serviços, produtos, pacotes, categorias, promoções, horário de
--   funcionamento, bloqueios de agenda, configurações da clínica (inclui taxas),
--   vínculos de serviços/pacotes, profissionais e agendamentos.
--
-- Tudo é defensivo: qualquer erro no log NUNCA quebra a operação original
-- (EXCEPTION WHEN OTHERS → WARNING). Só registra ações de usuários autenticados.
--
-- Idempotente.
-- ============================================================================

-- ---------- Auditoria genérica (catálogo / configurações) ----------
CREATE OR REPLACE FUNCTION public.fn_audit_entidade()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT;
    v_papel   TEXT;
    v_clinica UUID;
    v_label   TEXT;
    v_entname TEXT;
    v_row     JSONB;
    v_old     JSONB;
    v_new     JSONB;
    v_changes JSONB := '[]'::jsonb;
    v_key     TEXT;
    v_acao    TEXT;
BEGIN
    IF v_actor IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
    v_row := to_jsonb(COALESCE(NEW, OLD));

    -- Resolve a clínica (coluna direta ou derivada dos vínculos).
    v_clinica := NULLIF(v_row->>'clinica_id', '')::uuid;
    IF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_servicos' THEN
        SELECT clinica_id INTO v_clinica FROM public.servicos WHERE id = (v_row->>'servico_id')::uuid;
    ELSIF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_pacotes' THEN
        SELECT clinica_id INTO v_clinica FROM public.pacotes_templates WHERE id = (v_row->>'pacote_id')::uuid;
    END IF;
    IF v_clinica IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    CASE TG_TABLE_NAME
        WHEN 'servicos' THEN v_label := 'Serviço'; v_entname := v_row->>'nome';
        WHEN 'produtos' THEN v_label := 'Produto'; v_entname := v_row->>'nome';
        WHEN 'pacotes_templates' THEN v_label := 'Pacote'; v_entname := v_row->>'titulo';
        WHEN 'categorias' THEN v_label := 'Categoria'; v_entname := v_row->>'nome';
        WHEN 'promocoes' THEN v_label := 'Promoção'; v_entname := v_row->>'titulo';
        WHEN 'horarios_clinica' THEN v_label := 'Horário de funcionamento'; v_entname := NULL;
        WHEN 'bloqueios_agenda' THEN v_label := 'Bloqueio na agenda'; v_entname := v_row->>'motivo';
        WHEN 'configuracoes_clinica' THEN v_label := 'Configurações da clínica'; v_entname := NULL;
        WHEN 'profissional_servicos' THEN v_label := 'Vínculo de serviço'; v_entname := NULL;
        WHEN 'profissional_pacotes' THEN v_label := 'Vínculo de pacote'; v_entname := NULL;
        ELSE v_label := initcap(replace(TG_TABLE_NAME, '_', ' ')); v_entname := v_row->>'nome';
    END CASE;

    IF TG_OP = 'UPDATE' THEN
        v_old := to_jsonb(OLD);
        v_new := to_jsonb(NEW);
        FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
            IF v_key NOT IN ('atualizado_em', 'criado_em', 'id', 'endereco')
               AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
                v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
            END IF;
        END LOOP;
        IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;
        v_acao := 'atualizou';
    ELSIF TG_OP = 'INSERT' THEN
        v_acao := 'criou';
    ELSE
        v_acao := 'removeu';
    END IF;

    PERFORM public.registrar_atividade_dashboard(
        v_clinica, 'edicao',
        v_label || CASE WHEN COALESCE(v_entname, '') <> '' THEN ' — ' || v_entname ELSE '' END,
        COALESCE(v_nome, 'Usuário') || ' ' || v_acao || ' ' || lower(v_label)
            || CASE WHEN COALESCE(v_entname, '') <> '' THEN ' "' || v_entname || '"' ELSE '' END || '.',
        jsonb_build_object(
            'entidade', v_label,
            'operacao', CASE TG_OP WHEN 'INSERT' THEN 'Criação' WHEN 'UPDATE' THEN 'Edição' ELSE 'Remoção' END,
            'registro_id', v_row->>'id',
            'ator_nome', v_nome,
            'ator_papel', v_papel,
            'changes', v_changes
        ),
        v_actor
    );
    RETURN COALESCE(NEW, OLD);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_entidade(%): %', TG_TABLE_NAME, SQLERRM;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'servicos','produtos','pacotes_templates','categorias','promocoes',
        'horarios_clinica','bloqueios_agenda','configuracoes_clinica',
        'profissional_servicos','profissional_pacotes'
    ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%1$s ON public.%1$s;', t);
        EXECUTE format(
            'CREATE TRIGGER trg_audit_%1$s AFTER INSERT OR UPDATE OR DELETE ON public.%1$s '
            || 'FOR EACH ROW EXECUTE FUNCTION public.fn_audit_entidade();', t);
    END LOOP;
END $$;

-- ---------- Auditoria de agendamentos (só ações relevantes) ----------
CREATE OR REPLACE FUNCTION public.fn_audit_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT; v_papel TEXT;
    v_cliente TEXT; v_servico TEXT;
    v_titulo  TEXT; v_acao TEXT;
    v_changes JSONB := '[]'::jsonb;
BEGIN
    IF v_actor IS NULL THEN RETURN NEW; END IF;

    IF OLD.data_hora IS DISTINCT FROM NEW.data_hora THEN
        v_acao := 'remarcou'; v_titulo := 'Agendamento remarcado';
        v_changes := v_changes || jsonb_build_object('field', 'data_hora', 'old', OLD.data_hora, 'new', NEW.data_hora);
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('cancelado', 'concluido') THEN
        v_acao   := CASE NEW.status WHEN 'cancelado' THEN 'cancelou' ELSE 'concluiu' END;
        v_titulo := CASE NEW.status WHEN 'cancelado' THEN 'Agendamento cancelado' ELSE 'Agendamento concluído' END;
        v_changes := v_changes || jsonb_build_object('field', 'status', 'old', OLD.status, 'new', NEW.status);
    ELSE
        RETURN NEW;
    END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;
    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'mudanca_status', v_titulo,
        COALESCE(v_nome, 'Usuário') || ' ' || v_acao || ' o agendamento de '
            || COALESCE(v_servico, 'serviço') || ' (' || COALESCE(v_cliente, 'cliente') || ').',
        jsonb_build_object(
            'entidade', 'Agendamento', 'ator_nome', v_nome, 'ator_papel', v_papel,
            'cliente', v_cliente, 'procedimento', v_servico, 'agendamento_id', NEW.id,
            'data_hora', NEW.data_hora, 'changes', v_changes
        ),
        v_actor
    );
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_agendamento: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_audit_agendamento ON public.agendamentos;
CREATE TRIGGER trg_audit_agendamento
AFTER UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_agendamento();

-- ---------- Auditoria de profissionais (perfis) ----------
CREATE OR REPLACE FUNCTION public.fn_audit_perfil()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT; v_papel TEXT;
    v_old     JSONB; v_new JSONB; v_changes JSONB := '[]'::jsonb; v_key TEXT;
    v_cli     RECORD;
BEGIN
    IF v_actor IS NULL THEN RETURN NEW; END IF;
    IF NEW.tipo NOT IN ('profissional', 'admin', 'parceiro') THEN RETURN NEW; END IF;

    v_old := to_jsonb(OLD); v_new := to_jsonb(NEW);
    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
        IF v_key NOT IN ('ultimo_login', 'criado_em', 'id')
           AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
            v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
        END IF;
    END LOOP;
    IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    FOR v_cli IN
        SELECT clinica_id FROM public.profissional_clinicas WHERE profissional_id = NEW.id AND ativo = true
    LOOP
        PERFORM public.registrar_atividade_dashboard(
            v_cli.clinica_id, 'profissional',
            'Profissional — ' || COALESCE(NEW.nome_completo, ''),
            COALESCE(v_nome, 'Usuário') || ' atualizou o profissional "' || COALESCE(NEW.nome_completo, '') || '".',
            jsonb_build_object(
                'entidade', 'Profissional', 'ator_nome', v_nome, 'ator_papel', v_papel,
                'registro_id', NEW.id, 'changes', v_changes
            ),
            v_actor
        );
    END LOOP;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_perfil: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_audit_perfil ON public.perfis;
CREATE TRIGGER trg_audit_perfil
AFTER UPDATE ON public.perfis
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_perfil();
