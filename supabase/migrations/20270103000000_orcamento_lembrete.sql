-- ============================================================================
-- Etapa 6, item 11.2, PR C3: lembrete automático do orçamento perto de vencer.
--
-- Todo dia às 09:05 (Brasília), logo depois do aviso dos retornos, o cron
-- avisa a cliente dos orçamentos que vencem em até 2 dias:
--   * 'enviado': ela ainda não respondeu;
--   * 'aguardando_pagamento': aprovou para pagar online e não pagou.
-- Vai uma notificação no app (com push, pelo gatilho que já existe) e um
-- e-mail (send-email, tarefa orcamento_vencendo). Um lembrete por orçamento
-- (orcamentos.lembrete_enviado_em). Não lembra o que acabou de ser enviado ou
-- respondido (menos de 36 horas), para não chegar junto com o próprio envio.
--
-- A clínica desliga em orcamentos_config.lembrete_ativo (o padrão é ligado);
-- lê a equipe da clínica e muda só o admin, como em retornos_config.
--
-- Os e-mails do dia dividem o limite do plano grátis do Resend com o aviso
-- dos retornos (80 por dia, somados).
--
-- Teste: supabase/tests/orcamento_lembrete.sql
-- ============================================================================

-- ── 1. Configuração da clínica ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orcamentos_config (
    clinica_id      UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    lembrete_ativo  BOOLEAN NOT NULL DEFAULT true,
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.orcamentos_config IS
    'Configuração dos orçamentos por clínica: o lembrete automático 2 dias antes de vencer.';

ALTER TABLE public.orcamentos_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orcamentos_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.orcamentos_config TO authenticated;
GRANT ALL ON public.orcamentos_config TO service_role;

DROP POLICY IF EXISTS "Orcamentos_config: equipe lê" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: equipe lê" ON public.orcamentos_config
    FOR SELECT TO authenticated USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Orcamentos_config: admin cria" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: admin cria" ON public.orcamentos_config
    FOR INSERT TO authenticated WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Orcamentos_config: admin muda" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: admin muda" ON public.orcamentos_config
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ── 2. Quando o lembrete saiu ───────────────────────────────────────────────
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS lembrete_enviado_em TIMESTAMPTZ;
COMMENT ON COLUMN public.orcamentos.lembrete_enviado_em IS
    'Quando saiu o lembrete automático de que o orçamento vai vencer. Só o banco grava.';

-- ── 3. Cron diário ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_lembrar_orcamentos()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    -- Plano grátis do Resend: 100 e-mails por dia ao todo (somado aos retornos).
    c_limite_emails CONSTANT INT := 80;
    v_hoje   DATE := public.fn_hoje_sp();
    v_inicio TIMESTAMPTZ := v_hoje::timestamp AT TIME ZONE 'America/Sao_Paulo';
    v_emails INT;
    v_n      INT := 0;
    v_dias   INT;
    r        RECORD;
BEGIN
    SELECT (SELECT count(*) FROM public.retornos_contatos WHERE email AND criado_em >= v_inicio)
         + (SELECT count(*) FROM public.orcamentos WHERE lembrete_enviado_em >= v_inicio)
      INTO v_emails;

    FOR r IN
        SELECT o.id, o.clinica_id, o.cliente_id, o.status, o.validade, o.token,
               cl.nome_comercial, p.email
          FROM public.orcamentos o
          JOIN public.clinicas cl ON cl.id = o.clinica_id AND cl.ativo
          JOIN public.perfis p ON p.id = o.cliente_id AND p.ativo
          LEFT JOIN public.orcamentos_config cfg ON cfg.clinica_id = o.clinica_id
         WHERE o.status IN ('enviado', 'aguardando_pagamento')
           AND o.lembrete_enviado_em IS NULL
           AND o.validade BETWEEN v_hoje AND v_hoje + 2
           AND GREATEST(o.ultimo_envio_em, o.respondido_em) < now() - interval '36 hours'
           AND COALESCE(cfg.lembrete_ativo, true)
         ORDER BY o.validade, o.id
         FOR UPDATE OF o SKIP LOCKED
    LOOP
        UPDATE public.orcamentos SET lembrete_enviado_em = now() WHERE id = r.id;
        v_dias := r.validade - v_hoje;

        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (r.cliente_id, r.clinica_id,
                CASE WHEN r.status = 'enviado' THEN 'Seu orçamento vai vencer'
                     ELSE 'Falta o pagamento do orçamento' END,
                CASE WHEN r.status = 'enviado'
                     THEN 'O orçamento de ' || r.nome_comercial || ' vale até '
                          || to_char(r.validade, 'DD/MM/YYYY') || '. Aprove ou recuse antes disso.'
                     ELSE 'Você aprovou o orçamento de ' || r.nome_comercial
                          || '. Pague online até ' || to_char(r.validade, 'DD/MM/YYYY') || ' para confirmar.' END,
                'orcamento',
                jsonb_build_object('link', '/orcamento/' || r.token, 'orcamentoId', r.id, 'dias', v_dias));

        IF v_emails < c_limite_emails AND r.email IS NOT NULL AND r.email NOT LIKE '%@importado.invalid' THEN
            BEGIN
                PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                    'tarefa', 'orcamento_vencendo', 'orcamentoId', r.id));
                v_emails := v_emails + 1;
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'fn_lembrar_orcamentos: %', SQLERRM;
            END;
        END IF;
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_lembrar_orcamentos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_lembrar_orcamentos() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembrar_orcamentos') THEN
        PERFORM cron.unschedule('lembrar_orcamentos');
    END IF;
END $$;

-- 12:05 UTC = 09:05 em Brasília (depois do aviso dos retornos, às 09:00).
SELECT cron.schedule('lembrar_orcamentos', '5 12 * * *', $$SELECT public.fn_lembrar_orcamentos();$$);
