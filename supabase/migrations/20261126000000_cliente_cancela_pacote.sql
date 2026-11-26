-- ============================================================================
-- Cliente cancela o próprio pacote
-- ----------------------------------------------------------------------------
-- A policy "Pcontr: admin atualiza" só deixa admin dar UPDATE em
-- pacotes_contratados, e o gatilho fn_guard_pacote_contratado barra o cliente
-- em qualquer UPDATE. Resultado: o "Cancelar pacote" da cliente não fazia nada
-- (o UPDATE afetava 0 linhas, sem erro).
--
-- Em vez de abrir o UPDATE para o cliente, o cancelamento passa por esta RPC,
-- que confere tudo no servidor:
--   * o contrato é da cliente logada;
--   * está ativo;
--   * nenhuma sessão foi realizada (sessoes_realizadas = 0 e nenhum
--     agendamento do pacote concluído).
-- Cancela também as sessões ainda abertas do pacote.
-- Devolve { ok, pago } para a tela avisar sobre o reembolso quando já foi pago.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cliente_cancelar_pacote(p_contrato UUID)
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
    IF NOT FOUND OR c.cliente_id IS DISTINCT FROM auth.uid() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF c.status <> 'ativo' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', c.status);
    END IF;

    IF COALESCE(c.sessoes_realizadas, 0) > 0
       OR EXISTS (SELECT 1 FROM public.agendamentos
                   WHERE pacote_contratado_id = c.id AND status = 'concluido') THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sessoes_realizadas');
    END IF;

    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE pacote_contratado_id = c.id
       AND status IN ('reservado', 'pendente', 'confirmado');

    UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = c.id;

    RETURN jsonb_build_object('ok', true, 'pago', COALESCE(c.pago, false) OR c.caixa_id IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.cliente_cancelar_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_pacote(UUID) TO authenticated;
