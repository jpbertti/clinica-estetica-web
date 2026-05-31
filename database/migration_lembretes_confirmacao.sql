-- ============================================================================
-- Migration: Confirmação/Cancelamento de agendamento via link do lembrete
-- ----------------------------------------------------------------------------
-- Adiciona um token público por agendamento e duas RPCs SECURITY DEFINER que
-- permitem ao cliente (sem login) abrir a página do lembrete, ver os dados e
-- confirmar/cancelar com um toque. A ação NUNCA acontece no GET do link
-- (evita "prefetch" do WhatsApp confirmar sozinho): o link só abre a página;
-- a mudança de status acontece quando o cliente toca no botão (chamada RPC).
--
-- Idempotente — pode rodar mais de uma vez sem erro.
-- ============================================================================

-- 1. Token público por agendamento (único, gerado automaticamente).
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS acao_token UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS idx_agendamentos_acao_token
    ON public.agendamentos(acao_token);

-- 2. Leitura pública por token — devolve só o necessário para a página.
CREATE OR REPLACE FUNCTION public.agendamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v JSONB;
BEGIN
    SELECT jsonb_build_object(
        'cliente_nome',      c.nome_completo,
        'servico_nome',      s.nome,
        'profissional_nome', p.nome_completo,
        'data_hora',         a.data_hora,
        'status',            a.status,
        'clinica_nome',      cl.nome_comercial,
        'clinica_whatsapp',  COALESCE(cfg.whatsapp, cl.whatsapp)
    )
    INTO v
    FROM public.agendamentos a
    JOIN public.perfis c        ON c.id = a.cliente_id
    LEFT JOIN public.servicos s ON s.id = a.servico_id
    LEFT JOIN public.perfis p   ON p.id = a.profissional_id
    JOIN public.clinicas cl     ON cl.id = a.clinica_id
    LEFT JOIN public.configuracoes_clinica cfg ON cfg.clinica_id = a.clinica_id
    WHERE a.acao_token = p_token;

    IF v IS NULL THEN
        RETURN jsonb_build_object('erro', 'nao_encontrado');
    END IF;
    RETURN v;
END;
$$;

-- 3. Ação pública por token — confirmar ou cancelar.
--    'confirmar' só vale para agendamentos futuros ainda pendentes/confirmados.
--    'cancelar'  só vale para agendamentos que não estejam concluídos/cancelados.
CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a RECORD;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF p_acao = 'confirmar' THEN
        IF a.status NOT IN ('pendente', 'confirmado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'confirmado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'confirmado');

    ELSIF p_acao = 'cancelar' THEN
        IF a.status IN ('concluido', 'cancelado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'cancelado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado');

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;

-- Acesso público (cliente clica no link sem estar logado → role anon).
GRANT EXECUTE ON FUNCTION public.agendamento_por_token(UUID)        TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated;

-- FIM
