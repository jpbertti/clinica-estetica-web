-- ============================================================================
-- MIGRATION — LOG COMPLETO de atividades do sistema
-- ----------------------------------------------------------------------------
-- Registra TODA mudança relevante em `dashboard_atividades`, com histórico de
-- QUEM fez (ator) e SE foi o próprio cliente ("Sistema") ou um admin/profissional.
--
-- Eventos cobertos (na tabela `agendamentos`):
--   • criação ........... tipo 'agendamento'
--   • cancelamento ...... tipo 'cancelamento'
--   • mudança de status . tipo 'status_change'  (confirmado/concluido/ausente/no_show)
--   • reagendamento ..... tipo 'reagendamento'  (mudou a data_hora)
--   • pagamento ......... tipo 'pagamento'      (passou a pago/concluído)
--
-- Cada atividade grava no metadata:
--   ator_id, ator_nome, ator_papel ('cliente'|'admin'|'profissional'|'sistema'),
--   origem ('Sistema (cliente)' | 'Admin' | 'Profissional' | 'Sistema'),
--   + dados do agendamento (cliente, profissional, procedimento, data_hora...).
--
-- IDEMPOTENTE — pode rodar várias vezes. Rode no SQL Editor do Supabase.
-- Substitui a migration_dashboard_atividades.sql (inclui tudo dela).
-- ============================================================================

-- 0) Colunas e RLS -----------------------------------------------------------
ALTER TABLE public.dashboard_atividades
    ADD COLUMN IF NOT EXISTS is_lida BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.dashboard_atividades
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.dashboard_atividades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Dash: membro lê" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro lê" ON public.dashboard_atividades
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Dash: membro gerencia" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro gerencia" ON public.dashboard_atividades
    FOR ALL TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- 1) RPC base de registro ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_atividade_dashboard(
    p_clinica   UUID,
    p_tipo      TEXT,
    p_titulo    TEXT,
    p_descricao TEXT,
    p_metadata  JSONB DEFAULT '{}'::jsonb,
    p_user_id   UUID DEFAULT NULL
) RETURNS void AS $$
BEGIN
    INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, metadata, user_id)
    VALUES (p_clinica, p_tipo, p_titulo, p_descricao, p_metadata, COALESCE(p_user_id, auth.uid()));
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'registrar_atividade_dashboard: %', SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2) Helper: resolve o ATOR da ação corrente ---------------------------------
-- Retorna jsonb { ator_id, ator_nome, ator_papel, origem } com base em auth.uid()
-- e no papel do usuário na clínica. Se o ator for o próprio cliente do
-- agendamento, a origem é "Sistema (cliente)".
CREATE OR REPLACE FUNCTION public.resolver_ator(p_clinica UUID, p_cliente_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_nome   TEXT;
    v_papel  TEXT;
    v_origem TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object(
            'ator_id', NULL, 'ator_nome', 'Sistema',
            'ator_papel', 'sistema', 'origem', 'Sistema'
        );
    END IF;

    SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = v_uid;

    -- papel na clínica (admin/profissional/parceiro), se houver vínculo
    SELECT papel INTO v_papel
    FROM public.profissional_clinicas
    WHERE profissional_id = v_uid AND clinica_id = p_clinica AND ativo = true
    LIMIT 1;

    IF v_uid = p_cliente_id THEN
        v_origem := 'Sistema (cliente)';
        v_papel  := 'cliente';
    ELSIF v_papel = 'admin' THEN
        v_origem := 'Admin';
    ELSIF v_papel = 'profissional' THEN
        v_origem := 'Profissional';
    ELSIF v_papel IS NOT NULL THEN
        v_origem := initcap(v_papel);
    ELSE
        -- autenticado mas sem vínculo nem é o cliente → trata como cliente/sistema
        v_origem := 'Sistema (cliente)';
        v_papel  := 'cliente';
    END IF;

    RETURN jsonb_build_object(
        'ator_id', v_uid,
        'ator_nome', COALESCE(v_nome, 'Usuário'),
        'ator_papel', COALESCE(v_papel, 'sistema'),
        'origem', v_origem
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Helper: rótulo legível de status
CREATE OR REPLACE FUNCTION public.label_status_agendamento(p_status TEXT)
RETURNS TEXT AS $$
BEGIN
    RETURN CASE p_status
        WHEN 'pendente'   THEN 'Pendente'
        WHEN 'confirmado' THEN 'Confirmado'
        WHEN 'concluido'  THEN 'Concluído'
        WHEN 'cancelado'  THEN 'Cancelado'
        WHEN 'ausente'    THEN 'Ausente'
        WHEN 'no_show'    THEN 'Não compareceu'
        ELSE initcap(COALESCE(p_status, '—'))
    END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 3) Trigger AFTER INSERT — novo agendamento ---------------------------------
CREATE OR REPLACE FUNCTION public.fn_log_novo_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_servico TEXT; v_dur INT; v_cliente TEXT; v_prof TEXT;
    v_ator JSONB; v_origem TEXT;
BEGIN
    SELECT nome, duracao_minutos INTO v_servico, v_dur FROM public.servicos WHERE id = NEW.servico_id;
    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT nome_completo INTO v_prof    FROM public.perfis WHERE id = NEW.profissional_id;
    v_ator := public.resolver_ator(NEW.clinica_id, NEW.cliente_id);
    v_origem := v_ator->>'origem';

    PERFORM public.notificar_admins(
        NEW.clinica_id, 'Novo Agendamento',
        COALESCE(v_cliente,'Cliente') || ' agendou ' || COALESCE(v_servico,'um serviço') ||
        ' para ' || to_char(NEW.data_hora, 'DD/MM "às" HH24:MI'),
        'agendamento',
        jsonb_build_object('agendamento_id', NEW.id)
    );

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'agendamento', 'Novo Agendamento',
        COALESCE(v_cliente,'Cliente') || ' agendou ' || COALESCE(v_servico,'um serviço') ||
        ' (' || COALESCE(v_origem,'Sistema') || ')',
        jsonb_build_object(
            'agendamento_id', NEW.id,
            'data_hora', NEW.data_hora,
            'duracao_minutos', COALESCE(v_dur, 60),
            'cliente', COALESCE(v_cliente,'Cliente'),
            'profissional', COALESCE(v_prof,'Profissional'),
            'procedimento', COALESCE(v_servico,'Serviço')
        ) || v_ator,
        (v_ator->>'ator_id')::uuid
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_log_novo_agendamento ON public.agendamentos;
DROP TRIGGER IF EXISTS trg_notificar_novo_agendamento ON public.agendamentos;
CREATE TRIGGER trg_log_novo_agendamento
    AFTER INSERT ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_novo_agendamento();

-- 4) Trigger AFTER UPDATE — cancelamento, status, reagendamento, pagamento ----
CREATE OR REPLACE FUNCTION public.fn_log_update_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_servico TEXT; v_dur INT; v_cliente TEXT; v_prof TEXT;
    v_ator JSONB; v_origem TEXT; v_base JSONB;
BEGIN
    SELECT nome, duracao_minutos INTO v_servico, v_dur FROM public.servicos WHERE id = NEW.servico_id;
    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT nome_completo INTO v_prof    FROM public.perfis WHERE id = NEW.profissional_id;
    v_ator := public.resolver_ator(NEW.clinica_id, NEW.cliente_id);
    v_origem := v_ator->>'origem';
    v_base := jsonb_build_object(
        'agendamento_id', NEW.id,
        'data_hora', NEW.data_hora,
        'duracao_minutos', COALESCE(v_dur, 60),
        'cliente', COALESCE(v_cliente,'Cliente'),
        'profissional', COALESCE(v_prof,'Profissional'),
        'procedimento', COALESCE(v_servico,'Serviço')
    ) || v_ator;

    -- 4.1 Reagendamento (mudou a data/hora) e não foi cancelamento
    IF NEW.data_hora IS DISTINCT FROM OLD.data_hora AND NEW.status <> 'cancelado' THEN
        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'reagendamento', 'Agendamento Reagendado',
            COALESCE(v_cliente,'Cliente') || ' — ' || COALESCE(v_servico,'Serviço') ||
            ' (' || COALESCE(v_origem,'Sistema') || ')',
            v_base || jsonb_build_object(
                'changes', jsonb_build_array(jsonb_build_object(
                    'field', 'data_hora',
                    'old', to_char(OLD.data_hora, 'DD/MM/YYYY "às" HH24:MI'),
                    'new', to_char(NEW.data_hora, 'DD/MM/YYYY "às" HH24:MI')
                ))
            ),
            (v_ator->>'ator_id')::uuid
        );
    END IF;

    -- 4.2 Mudança de status
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status = 'cancelado' THEN
            PERFORM public.registrar_atividade_dashboard(
                NEW.clinica_id, 'cancelamento', 'Agendamento Cancelado',
                COALESCE(v_servico,'Serviço') || ' de ' || COALESCE(v_cliente,'Cliente') ||
                ' foi cancelado (' || COALESCE(v_origem,'Sistema') || ')',
                v_base, (v_ator->>'ator_id')::uuid
            );
        ELSE
            PERFORM public.registrar_atividade_dashboard(
                NEW.clinica_id, 'status_change', 'Status Atualizado',
                COALESCE(v_servico,'Serviço') || ' de ' || COALESCE(v_cliente,'Cliente') ||
                ' (' || COALESCE(v_origem,'Sistema') || ')',
                v_base || jsonb_build_object(
                    'changes', jsonb_build_array(jsonb_build_object(
                        'field', 'status',
                        'old', public.label_status_agendamento(OLD.status),
                        'new', public.label_status_agendamento(NEW.status)
                    ))
                ),
                (v_ator->>'ator_id')::uuid
            );
        END IF;
    END IF;

    -- 4.3 Pagamento lançado (passou a pago)
    IF NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL) THEN
        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || NEW.valor_total || ' — ' || COALESCE(v_cliente,'Cliente') ||
            ' (' || COALESCE(v_servico,'Serviço') || ') · ' || COALESCE(v_origem,'Sistema'),
            v_base || jsonb_build_object(
                'valor', NEW.valor_total,
                'forma_pagamento', COALESCE(NEW.forma_pagamento, '—')
            ),
            (v_ator->>'ator_id')::uuid
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_log_update_agendamento ON public.agendamentos;
CREATE TRIGGER trg_log_update_agendamento
    AFTER UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_update_agendamento();

-- A trigger financeira antiga já registrava 'pagamento'. Como agora 4.3 cuida
-- disso, evitamos duplicidade: a financeira continua criando a conta em `contas`,
-- mas removemos o PERFORM de atividade dela recriando-a sem esse trecho.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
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
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento — Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_total, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger')
        );
        -- (atividade de 'pagamento' agora é registrada por fn_log_update_agendamento)
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5) BACKFILL — cria atividade 'agendamento' para os agendamentos já existentes
INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, metadata, user_id, criado_em)
SELECT
    a.clinica_id, 'agendamento', 'Novo Agendamento',
    COALESCE(pc.nome_completo,'Cliente') || ' agendou ' || COALESCE(s.nome,'um serviço'),
    jsonb_build_object(
        'agendamento_id', a.id,
        'data_hora', a.data_hora,
        'duracao_minutos', COALESCE(s.duracao_minutos, 60),
        'cliente', COALESCE(pc.nome_completo,'Cliente'),
        'profissional', COALESCE(pp.nome_completo,'Profissional'),
        'procedimento', COALESCE(s.nome,'Serviço'),
        'ator_nome', 'Sistema', 'ator_papel', 'sistema', 'origem', 'Sistema'
    ),
    a.cliente_id, a.criado_em
FROM public.agendamentos a
LEFT JOIN public.servicos s ON s.id = a.servico_id
LEFT JOIN public.perfis  pc ON pc.id = a.cliente_id
LEFT JOIN public.perfis  pp ON pp.id = a.profissional_id
WHERE NOT EXISTS (
    SELECT 1 FROM public.dashboard_atividades d
    WHERE d.tipo = 'agendamento' AND (d.metadata->>'agendamento_id') = a.id::text
);
