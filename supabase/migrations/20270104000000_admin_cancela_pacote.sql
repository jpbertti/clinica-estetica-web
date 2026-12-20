-- ============================================================================
-- Admin cancela pacote sem pagamento registrado
-- ----------------------------------------------------------------------------
-- O painel não tinha como cancelar um pacote contratado. O cancelamento passa
-- por esta RPC, que confere no servidor:
--   * quem pede é admin da clínica do contrato (ou super admin);
--   * o contrato está ativo;
--   * não há pagamento registrado: nem pago, nem pago online, nem lançado no
--     caixa, nem transação confirmada, nem sessão do pacote paga.
-- Cancela também as sessões ainda abertas (reservado, pendente, confirmado);
-- as já realizadas ficam como estão.
-- Devolve { ok } ou { ok:false, erro }.
--
-- Teste: supabase/tests/admin_cancela_pacote.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_cancelar_pacote(p_contrato UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c public.pacotes_contratados;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sem_login');
    END IF;

    SELECT * INTO c FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR NOT (public.is_clinic_admin(c.clinica_id) OR public.is_super_admin()) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF c.status <> 'ativo' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', c.status);
    END IF;

    IF COALESCE(c.pago, false)
       OR COALESCE(c.pago_online, false)
       OR c.caixa_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                   WHERE t.pacote_contratado_id = c.id AND t.status = 'confirmado')
       OR EXISTS (SELECT 1 FROM public.agendamentos a
                   WHERE a.pacote_contratado_id = c.id
                     AND (COALESCE(a.pago, false) OR COALESCE(a.valor_pago_online, 0) > 0)) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'pagamento_registrado');
    END IF;

    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE pacote_contratado_id = c.id
       AND status IN ('reservado', 'pendente', 'confirmado');

    UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = c.id;

    RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancelar_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancelar_pacote(UUID) TO authenticated;
