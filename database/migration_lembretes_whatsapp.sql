-- ============================================================================
-- Migration: Lembretes automáticos de agendamento via WhatsApp
-- ----------------------------------------------------------------------------
-- Cria a configuração por clínica (liga/desliga, antecedência, texto) e o log
-- de envios (para deduplicar e dar histórico). O ENVIO em si é feito por uma
-- Edge Function (supabase/functions/send-whatsapp-reminders) acionada por cron;
-- o front apenas lê/escreve a configuração e lê o log.
--
-- Idempotente — pode rodar mais de uma vez sem erro.
-- Depende das funções de RLS já existentes: is_clinic_admin(), is_clinic_member(),
-- is_super_admin().
-- ============================================================================

-- ---------- Configuração por clínica ----------
CREATE TABLE IF NOT EXISTS public.lembretes_config (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id          UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    -- Lembretes só são enviados quando ativo = true.
    ativo               BOOLEAN NOT NULL DEFAULT false,
    -- Quantas horas antes do agendamento o lembrete deve sair (1h a 7 dias).
    antecedencia_horas  INT NOT NULL DEFAULT 24 CHECK (antecedencia_horas BETWEEN 1 AND 168),
    -- Texto do lembrete. Suporta placeholders:
    -- {{cliente}} {{clinica}} {{servico}} {{profissional}} {{data}} {{hora}}
    template_mensagem   TEXT NOT NULL DEFAULT
        'Olá {{cliente}}! 👋 Passando para lembrar do seu agendamento na {{clinica}}: {{servico}} com {{profissional}} em {{data}} às {{hora}}. Qualquer coisa, é só responder. Até lá! 😊',
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Log de envios (dedupe + histórico) ----------
CREATE TABLE IF NOT EXISTS public.lembretes_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id  UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    telefone        TEXT,
    mensagem        TEXT,
    -- simulado  = adapter de teste (não enviou de verdade)
    -- enviado   = provedor confirmou envio
    -- falha     = provedor retornou erro
    -- sem_telefone = cliente não tinha telefone cadastrado
    status          TEXT NOT NULL DEFAULT 'simulado'
                    CHECK (status IN ('simulado','enviado','falha','sem_telefone')),
    provider        TEXT NOT NULL DEFAULT 'simulado',
    erro            TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Garante 1 lembrete por agendamento (a Edge Function usa ON CONFLICT DO NOTHING).
    UNIQUE (agendamento_id)
);
CREATE INDEX IF NOT EXISTS idx_lembretes_log_clinica
    ON public.lembretes_log(clinica_id, criado_em DESC);

-- ---------- RLS ----------
ALTER TABLE public.lembretes_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lembretes_log    ENABLE ROW LEVEL SECURITY;

-- Config: só o admin da clínica (ou super admin) gerencia.
DROP POLICY IF EXISTS "Lembretes_config: admin gerencia" ON public.lembretes_config;
CREATE POLICY "Lembretes_config: admin gerencia" ON public.lembretes_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- Log: membros da clínica leem (a escrita é feita pela Edge Function com
-- service_role, que ignora RLS). Ninguém escreve no log via app.
DROP POLICY IF EXISTS "Lembretes_log: membro lê" ON public.lembretes_log;
CREATE POLICY "Lembretes_log: membro lê" ON public.lembretes_log
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- FIM
