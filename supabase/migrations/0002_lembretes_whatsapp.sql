-- 0002_lembretes_whatsapp.sql
-- Lembretes automáticos de agendamento via WhatsApp:
--   * lembretes_config — configuração por clínica (liga/desliga, antecedência, texto)
--   * lembretes_log    — log de envios (deduplicação + histórico)
-- O envio é feito pela Edge Function `send-whatsapp-reminders` (cron).
-- Depende das funções de RLS: is_clinic_admin(), is_clinic_member(), is_super_admin().

CREATE TABLE IF NOT EXISTS public.lembretes_config (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id          UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo               BOOLEAN NOT NULL DEFAULT false,
    antecedencia_horas  INT NOT NULL DEFAULT 24 CHECK (antecedencia_horas BETWEEN 1 AND 168),
    template_mensagem   TEXT NOT NULL DEFAULT
        'Olá {{cliente}}! 👋 Passando para lembrar do seu agendamento na {{clinica}}: {{servico}} com {{profissional}} em {{data}} às {{hora}}. Qualquer coisa, é só responder. Até lá! 😊',
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lembretes_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id  UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    telefone        TEXT,
    mensagem        TEXT,
    status          TEXT NOT NULL DEFAULT 'simulado'
                    CHECK (status IN ('simulado','enviado','falha','sem_telefone')),
    provider        TEXT NOT NULL DEFAULT 'simulado',
    erro            TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (agendamento_id)
);
CREATE INDEX IF NOT EXISTS idx_lembretes_log_clinica
    ON public.lembretes_log(clinica_id, criado_em DESC);

ALTER TABLE public.lembretes_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lembretes_log    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lembretes_config: admin gerencia" ON public.lembretes_config;
CREATE POLICY "Lembretes_config: admin gerencia" ON public.lembretes_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Lembretes_log: membro lê" ON public.lembretes_log;
CREATE POLICY "Lembretes_log: membro lê" ON public.lembretes_log
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
