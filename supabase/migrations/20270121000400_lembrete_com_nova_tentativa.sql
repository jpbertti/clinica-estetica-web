-- ============================================================================
-- Auditoria de dezembro, P-14: lembrete de WhatsApp que falha tenta de novo
-- ----------------------------------------------------------------------------
-- Antes: uma falha do provedor encerrava o lembrete, e duas execuções ao mesmo
-- tempo podiam mandar a mesma mensagem (o registro vinha depois do envio).
-- Agora o banco reserva o lembrete ANTES do envio e dá até 3 tentativas, com
-- espera de 15 minutos e depois de 1 hora. O cron passa a rodar a cada 15
-- minutos; a reserva é o que impede repetir.
--
-- Teste: supabase/tests/lembrete_com_nova_tentativa.sql
-- ============================================================================

ALTER TABLE public.lembretes_log
    ADD COLUMN IF NOT EXISTS tentativas INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS proxima_tentativa TIMESTAMPTZ;
COMMENT ON COLUMN public.lembretes_log.proxima_tentativa IS
    'Quando tentar de novo. Em ''enviando'', é até quando a reserva vale.';
ALTER TABLE public.lembretes_log DROP CONSTRAINT IF EXISTS lembretes_log_status_check;
ALTER TABLE public.lembretes_log ADD CONSTRAINT lembretes_log_status_check
    CHECK (status IN ('simulado', 'enviado', 'falha', 'sem_telefone', 'enviando'));
CREATE INDEX IF NOT EXISTS idx_lembretes_log_repetir
    ON public.lembretes_log (proxima_tentativa) WHERE status IN ('falha', 'enviando');

-- Reserva o próximo lote e devolve o que a função precisa para escrever a
-- mensagem. Cada lembrete sai para uma execução só.
CREATE OR REPLACE FUNCTION public.lembretes_reservar(p_provider TEXT, p_janela_minutos INT DEFAULT 60, p_limite INT DEFAULT 20)
RETURNS TABLE (log_id UUID, tentativa INT, clinica_id UUID, cliente_id UUID, agendamento_id UUID, data_hora TIMESTAMPTZ,
               acao_token TEXT, template TEXT, cliente TEXT, telefone TEXT, profissional TEXT, servico TEXT, clinica TEXT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
    v_ids UUID[];
BEGIN
    -- A função caiu no meio da última tentativa: não há mais o que repetir.
    UPDATE public.lembretes_log l
       SET status = 'falha', proxima_tentativa = NULL, erro = COALESCE(l.erro, 'envio interrompido')
     WHERE l.status = 'enviando' AND l.tentativas >= 3 AND l.proxima_tentativa <= now();

    -- Novas tentativas, só enquanto ainda dá tempo de a cliente ler.
    WITH alvo AS (
        SELECT l.id
          FROM public.lembretes_log l
          JOIN public.agendamentos a ON a.id = l.agendamento_id
          JOIN public.lembretes_config c ON c.clinica_id = l.clinica_id AND c.ativo
         WHERE l.status IN ('falha', 'enviando') AND l.tentativas < 3 AND l.proxima_tentativa <= now()
           AND a.status IN ('pendente', 'confirmado') AND a.data_hora > now() + interval '30 minutes'
         ORDER BY a.data_hora
         LIMIT p_limite
           FOR UPDATE OF l SKIP LOCKED
    ), mudou AS (
        UPDATE public.lembretes_log l
           SET status = 'enviando', tentativas = l.tentativas + 1, provider = p_provider,
               proxima_tentativa = now() + interval '30 minutes'
          FROM alvo WHERE l.id = alvo.id
        RETURNING l.id
    )
    SELECT array_agg(id) INTO v_ids FROM mudou;

    -- Lembretes novos da janela. Até duas horas de folga cobrem um cron que falhou;
    -- quem marcou (ou remarcou) já dentro da antecedência não recebe, como antes.
    WITH novo AS (
        INSERT INTO public.lembretes_log (clinica_id, agendamento_id, status, provider, proxima_tentativa)
        SELECT a.clinica_id, a.id, 'enviando', p_provider, now() + interval '30 minutes'
          FROM public.lembretes_config c
          JOIN public.agendamentos a ON a.clinica_id = c.clinica_id
         CROSS JOIN LATERAL (SELECT make_interval(hours => c.antecedencia_horas) AS antes) x
         WHERE c.ativo
           AND a.status IN ('pendente', 'confirmado')
           AND a.data_hora >= now() + x.antes - LEAST(interval '2 hours', x.antes / 2)
           AND a.data_hora <  now() + x.antes + make_interval(mins => p_janela_minutos)
           AND a.data_hora > now()
           AND (a.data_hora >= now() + x.antes
                OR GREATEST(a.criado_em, a.remarcado_em) <= a.data_hora - x.antes)
           AND NOT EXISTS (SELECT 1 FROM public.lembretes_log l WHERE l.agendamento_id = a.id)
         ORDER BY a.data_hora
         LIMIT GREATEST(p_limite - COALESCE(cardinality(v_ids), 0), 0)
        ON CONFLICT (agendamento_id) DO NOTHING
        RETURNING id
    )
    SELECT COALESCE(v_ids, '{}') || COALESCE(array_agg(id), '{}') INTO v_ids FROM novo;

    RETURN QUERY
        SELECT l.id, l.tentativas, a.clinica_id, a.cliente_id, a.id, a.data_hora, a.acao_token::text, c.template_mensagem,
               cp.nome_completo, cp.telefone, pp.nome_completo, s.nome, cl.nome_comercial
          FROM public.lembretes_log l
          JOIN public.agendamentos a ON a.id = l.agendamento_id
          JOIN public.lembretes_config c ON c.clinica_id = a.clinica_id
          JOIN public.clinicas cl ON cl.id = a.clinica_id
          LEFT JOIN public.perfis cp ON cp.id = a.cliente_id
          LEFT JOIN public.perfis pp ON pp.id = a.profissional_id
          LEFT JOIN public.servicos s ON s.id = a.servico_id
         WHERE l.id = ANY (v_ids)
         ORDER BY a.data_hora;
END;
$$;

CREATE OR REPLACE FUNCTION public.lembretes_resultado(
    p_log UUID, p_status TEXT, p_telefone TEXT, p_mensagem TEXT, p_erro TEXT DEFAULT NULL, p_repetir BOOLEAN DEFAULT true)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.lembretes_log l
       SET status = p_status, telefone = p_telefone, mensagem = p_mensagem, erro = left(p_erro, 1000),
           proxima_tentativa = CASE WHEN p_status = 'falha' AND p_repetir AND l.tentativas < 3
                                    THEN now() + CASE l.tentativas WHEN 1 THEN interval '15 minutes' ELSE interval '1 hour' END END
     WHERE l.id = p_log AND l.status = 'enviando';
$$;

REVOKE ALL ON FUNCTION public.lembretes_reservar(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lembretes_resultado(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lembretes_reservar(TEXT, INT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.lembretes_resultado(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembretes_whatsapp') THEN
        PERFORM cron.unschedule('lembretes_whatsapp');
    END IF;
END $$;
SELECT cron.schedule('lembretes_whatsapp', '*/15 * * * *',
    $$SELECT public.invoke_edge_function('send-whatsapp-reminders');$$);
