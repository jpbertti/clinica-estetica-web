-- ============================================================================
-- Fase 1 — Asaas: chave de API e token de webhook no Vault + idempotência
-- ----------------------------------------------------------------------------
-- * pagamentos_config.chave_api (texto puro) sai da tabela. A chave e o token
--   do webhook de cada clínica ficam no Vault; a tabela guarda só os ids dos
--   segredos e os 4 últimos dígitos da chave (para exibir no painel).
-- * Só o service_role (Edge Functions) lê/grava os segredos, via
--   pagamento_segredos / pagamento_salvar_segredos / pagamento_remover_segredos.
-- * asaas_webhook_eventos: cada evento recebido do Asaas é registrado pelo id;
--   reenvios do mesmo evento são ignorados.
-- ============================================================================

ALTER TABLE public.pagamentos_config
    ADD COLUMN IF NOT EXISTS chave_api_secret_id     UUID,
    ADD COLUMN IF NOT EXISTS webhook_token_secret_id UUID,
    ADD COLUMN IF NOT EXISTS chave_api_final         TEXT,
    ADD COLUMN IF NOT EXISTS webhook_id              TEXT,
    ADD COLUMN IF NOT EXISTS webhook_registrado_em   TIMESTAMPTZ;

-- Migra chaves já gravadas em texto puro para o Vault.
DO $$
DECLARE
    r   RECORD;
    sid UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'pagamentos_config'
                 AND column_name = 'chave_api') THEN
        FOR r IN EXECUTE
            'SELECT id, clinica_id, chave_api FROM public.pagamentos_config
              WHERE coalesce(chave_api, '''') <> '''''
        LOOP
            sid := vault.create_secret(r.chave_api, 'asaas_api:' || r.clinica_id,
                                       'Chave de API Asaas da clínica');
            UPDATE public.pagamentos_config
               SET chave_api_secret_id = sid, chave_api_final = right(r.chave_api, 4)
             WHERE id = r.id;
        END LOOP;
        ALTER TABLE public.pagamentos_config DROP COLUMN chave_api;
    END IF;
END $$;

-- ── Trava: o app (admin) não mexe nas colunas de segredo/webhook ───────────
CREATE OR REPLACE FUNCTION public.fn_guard_pagamentos_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.chave_api_secret_id     := NULL;
        NEW.webhook_token_secret_id := NULL;
        NEW.chave_api_final         := NULL;
        NEW.webhook_id              := NULL;
        NEW.webhook_registrado_em   := NULL;
    ELSE
        NEW.chave_api_secret_id     := OLD.chave_api_secret_id;
        NEW.webhook_token_secret_id := OLD.webhook_token_secret_id;
        NEW.chave_api_final         := OLD.chave_api_final;
        NEW.webhook_id              := OLD.webhook_id;
        NEW.webhook_registrado_em   := OLD.webhook_registrado_em;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_pagamentos_config ON public.pagamentos_config;
CREATE TRIGGER trg_aa_guard_pagamentos_config
    BEFORE INSERT OR UPDATE ON public.pagamentos_config
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_pagamentos_config();

-- ── Leitura dos segredos (só service_role) ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.pagamento_segredos(p_clinica UUID)
RETURNS TABLE (
    ativo         BOOLEAN,
    provedor      TEXT,
    ambiente      TEXT,
    chave_api     TEXT,
    webhook_token TEXT,
    webhook_id    TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.ativo, c.provedor, c.ambiente,
           (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.id = c.chave_api_secret_id),
           (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.id = c.webhook_token_secret_id),
           c.webhook_id
      FROM public.pagamentos_config c
     WHERE c.clinica_id = p_clinica
     LIMIT 1;
$$;

-- ── Gravação dos segredos (só service_role) ────────────────────────────────
CREATE OR REPLACE FUNCTION public.pagamento_salvar_segredos(
    p_clinica    UUID,
    p_ambiente   TEXT,
    p_chave_api  TEXT,
    p_token      TEXT,
    p_webhook_id TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg       public.pagamentos_config%ROWTYPE;
    v_chave_sid UUID;
    v_token_sid UUID;
BEGIN
    IF coalesce(p_chave_api, '') = '' OR coalesce(p_token, '') = '' THEN
        RAISE EXCEPTION 'segredo_vazio';
    END IF;

    INSERT INTO public.pagamentos_config (clinica_id, provedor, ambiente)
    VALUES (p_clinica, 'asaas', coalesce(p_ambiente, 'sandbox'))
    ON CONFLICT (clinica_id) DO NOTHING;

    SELECT * INTO v_cfg FROM public.pagamentos_config WHERE clinica_id = p_clinica FOR UPDATE;

    IF v_cfg.chave_api_secret_id IS NULL THEN
        v_chave_sid := vault.create_secret(p_chave_api, 'asaas_api:' || p_clinica,
                                           'Chave de API Asaas da clínica');
    ELSE
        v_chave_sid := v_cfg.chave_api_secret_id;
        PERFORM vault.update_secret(v_chave_sid, p_chave_api);
    END IF;

    IF v_cfg.webhook_token_secret_id IS NULL THEN
        v_token_sid := vault.create_secret(p_token, 'asaas_webhook:' || p_clinica,
                                           'Token do webhook Asaas da clínica');
    ELSE
        v_token_sid := v_cfg.webhook_token_secret_id;
        PERFORM vault.update_secret(v_token_sid, p_token);
    END IF;

    UPDATE public.pagamentos_config
       SET provedor                = 'asaas',
           ambiente                = coalesce(p_ambiente, ambiente),
           chave_api_secret_id     = v_chave_sid,
           webhook_token_secret_id = v_token_sid,
           chave_api_final         = right(p_chave_api, 4),
           webhook_id              = p_webhook_id,
           webhook_registrado_em   = now()
     WHERE clinica_id = p_clinica;
END;
$$;

CREATE OR REPLACE FUNCTION public.pagamento_remover_segredos(p_clinica UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg public.pagamentos_config%ROWTYPE;
BEGIN
    SELECT * INTO v_cfg FROM public.pagamentos_config WHERE clinica_id = p_clinica FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    DELETE FROM vault.secrets
     WHERE id IN (v_cfg.chave_api_secret_id, v_cfg.webhook_token_secret_id);
    UPDATE public.pagamentos_config
       SET ativo = false,
           chave_api_secret_id = NULL, webhook_token_secret_id = NULL,
           chave_api_final = NULL, webhook_id = NULL, webhook_registrado_em = NULL
     WHERE clinica_id = p_clinica;
END;
$$;

REVOKE ALL ON FUNCTION public.pagamento_segredos(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pagamento_salvar_segredos(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pagamento_remover_segredos(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pagamento_segredos(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.pagamento_salvar_segredos(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.pagamento_remover_segredos(UUID) TO service_role;

-- ── Idempotência dos webhooks ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.asaas_webhook_eventos (
    evento_id   TEXT PRIMARY KEY,
    origem      TEXT NOT NULL CHECK (origem IN ('clinica', 'plataforma')),
    clinica_id  UUID REFERENCES public.clinicas(id) ON DELETE SET NULL,
    evento      TEXT,
    payment_id  TEXT,
    recebido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.asaas_webhook_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asaas_webhook_eventos FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_asaas_webhook_eventos_recebido
    ON public.asaas_webhook_eventos (recebido_em);
