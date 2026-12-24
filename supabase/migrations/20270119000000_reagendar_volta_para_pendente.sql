-- ============================================================================
-- Reagendar volta para "aguardando" (24/12)
-- ----------------------------------------------------------------------------
-- Quando a cliente reagenda um agendamento já confirmado, ele volta para
-- pendente (aguardando): o horário é outro, então a confirmação vale de novo.
-- A presença confirmada já é zerada pelo gatilho trg_presenca_agendamento
-- (20270117000000) quando a data muda, e o app volta a pedir a confirmação.
--
-- A função de antes (20261207000100) vira a peça interna
-- fn_cliente_reagendar_base, com as mesmas regras e os mesmos códigos de erro
-- que o app lê; a pública chama ela e depois devolve o confirmado a pendente.
-- Nenhum gatilho de status reage a confirmado -> pendente.
-- ============================================================================
ALTER FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ)
    RENAME TO fn_cliente_reagendar_base;
REVOKE ALL ON FUNCTION public.fn_cliente_reagendar_base(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cliente_reagendar_agendamento(p_agendamento UUID, p_nova_data TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r        JSONB;
    v_status TEXT;
BEGIN
    r := public.fn_cliente_reagendar_base(p_agendamento, p_nova_data);

    UPDATE public.agendamentos
       SET status = 'pendente'
     WHERE id = p_agendamento AND status = 'confirmado'
    RETURNING status INTO v_status;

    IF v_status IS NOT NULL THEN
        r := jsonb_set(r, '{status}', to_jsonb(v_status));
    END IF;
    RETURN r;
END;
$$;

REVOKE ALL ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) TO authenticated;
