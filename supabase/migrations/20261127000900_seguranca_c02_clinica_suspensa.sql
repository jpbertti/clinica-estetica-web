-- ============================================================================
-- Segurança C02 (parte 2): clínica suspensa só consulta
-- ----------------------------------------------------------------------------
-- clinicas.ativo = false (teste grátis vencido, inadimplente depois do prazo
-- ou cancelada no fim do ciclo, ver fn_processar_assinaturas_vencidas) não
-- travava nada no banco: a equipe cadastrava e alterava e o cliente marcava
-- horário pela API.
--
-- Correção: gatilho em toda tabela com clinica_id (e na própria clinicas).
-- Pedido do app (JWT authenticated/anon, inclusive dentro de RPC) para clínica
-- suspensa não cria, não altera e não exclui. Continuam liberados:
--   * consultar (nada muda nas policies de leitura);
--   * cancelar (status passa a 'cancelado'): o cliente desmarca e a exclusão
--     de conta (LGPD) cancela os horários futuros;
--   * notificações, logs e as tabelas da cobrança da assinatura;
--   * servidor (service_role: pagamento da assinatura reativa a clínica),
--     rotina do banco (cron) e super admin;
--   * gravações feitas por outro gatilho (o comando de origem já passou aqui).
-- Testes: supabase/tests/seguranca_c02_clinica_suspensa.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_clinica_suspensa(p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.clinicas WHERE id = p_clinica AND NOT ativo);
$$;
REVOKE ALL ON FUNCTION public.fn_clinica_suspensa(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_clinica_suspensa(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_clinica_suspensa()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_col     TEXT := CASE WHEN TG_TABLE_NAME = 'clinicas' THEN 'id' ELSE 'clinica_id' END;
    v_novo    UUID;
    v_antigo  UUID;
BEGIN
    -- Papel do JWT, e não current_user: vale também dentro de RPC SECURITY DEFINER.
    IF COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
       OR pg_trigger_depth() > 1
       OR public.is_super_admin() THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    IF TG_OP <> 'DELETE' THEN
        v_novo := (to_jsonb(NEW) ->> v_col)::UUID;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        v_antigo := (to_jsonb(OLD) ->> v_col)::UUID;
    END IF;

    IF NOT (public.fn_clinica_suspensa(v_novo) OR public.fn_clinica_suspensa(v_antigo)) THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- Cancelar continua liberado.
    IF TG_OP = 'UPDATE'
       AND TG_TABLE_NAME IN ('agendamentos', 'pacotes_contratados', 'lista_espera')
       AND to_jsonb(NEW) ->> 'status' = 'cancelado'
       AND to_jsonb(OLD) ->> 'status' IS DISTINCT FROM 'cancelado' THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Clínica com acesso suspenso: regularize a assinatura para voltar a cadastrar e alterar.'
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

-- "aa_" no nome: roda antes dos outros gatilhos BEFORE (ordem alfabética), e o
-- motivo do bloqueio aparece primeiro.
DO $$
DECLARE
    t TEXT;
BEGIN
    FOR t IN
        SELECT c.table_name
          FROM information_schema.columns c
          JOIN information_schema.tables tb
            ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
         WHERE c.table_schema = 'public'
           AND c.column_name = 'clinica_id'
           AND tb.table_type = 'BASE TABLE'
           AND c.table_name NOT IN (
               'notificacoes', 'logs_admin', 'dashboard_atividades', 'lembretes_log',
               'assinaturas_clinicas', 'assinaturas_faturas', 'formas_pagamento_clinica',
               'cupons_aplicacoes', 'asaas_webhook_eventos')
        UNION ALL
        SELECT 'clinicas'
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS aa_clinica_suspensa ON public.%I', t);
        EXECUTE format('CREATE TRIGGER aa_clinica_suspensa
                            BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                            FOR EACH ROW EXECUTE FUNCTION public.fn_guard_clinica_suspensa()', t);
    END LOOP;
END $$;
