-- Textos sem travessão (regra nova do DESIGN.md: nada de "—" em texto visível).
-- Redefine as funções que montam títulos de atividade e descrições do caixa
-- (definição atual do banco, só com o texto trocado) e corrige o que já foi gravado.

CREATE OR REPLACE FUNCTION public.fn_audit_entidade()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        v_label || CASE WHEN COALESCE(v_entname, '') <> '' THEN ': ' || v_entname ELSE '' END,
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
$function$

;

CREATE OR REPLACE FUNCTION public.fn_audit_perfil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
            'Profissional: ' || COALESCE(NEW.nome_completo, ''),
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
$function$

;

CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
BEGIN
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.contas
        WHERE categoria = 'pacote'
          AND (metadata->>'pacote_contratado_id') = NEW.id::text
    ) THEN
        RETURN NEW;
    END IF;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    INSERT INTO public.contas (
        clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
        forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
        cliente_id, profissional_id, metadata
    ) VALUES (
        NEW.clinica_id, NEW.caixa_id,
        'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
        'Pagamento de pacote. Cliente: ' || COALESCE(v_cliente, 'N/A') ||
            CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
        NEW.valor_pago, 'receber', 'pacote',
        COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
        COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
        NEW.cliente_id, NEW.profissional_id,
        jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
    );

    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
        'R$ ' || NEW.valor_pago || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_titulo, 'Pacote') || ')',
        jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', NEW.valor_pago),
        NEW.profissional_id
    );
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente   TEXT;
    v_servico   TEXT;
    v_ja        NUMERIC;
    v_restante  NUMERIC;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        SELECT COALESCE(SUM(valor), 0) INTO v_ja
        FROM public.contas
        WHERE categoria = 'procedimento'
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento. Cliente: ' || COALESCE(v_cliente, 'N/A')
                || CASE WHEN v_ja > 0 THEN ' (restante após sinal)' ELSE '' END,
            v_restante, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || v_restante || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', v_restante),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
              AND (metadata->>'fase') = 'sinal'
        ) THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NULL,
            'Sinal: ' || COALESCE(v_servico, 'Serviço'),
            'Sinal pago online. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_pago, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'sinal')
        );
    END IF;
    RETURN NEW;
END;
$function$
;

-- Dados já gravados
UPDATE public.planos_assinatura
   SET descricao = replace(descricao, ' — ', ', ')
 WHERE descricao LIKE '%—%';

UPDATE public.contas
   SET descricao = replace(replace(descricao, ' — Cliente: ', '. Cliente: '), ' — ', ': ')
 WHERE descricao LIKE '%—%';

UPDATE public.dashboard_atividades
   SET titulo = replace(titulo, ' — ', ': ')
 WHERE titulo LIKE '%—%';
