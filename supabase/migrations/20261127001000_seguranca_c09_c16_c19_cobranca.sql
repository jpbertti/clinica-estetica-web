-- ============================================================================
-- Segurança C09, C16, C18 e C19: cobrança da plataforma (mensalidade)
-- ----------------------------------------------------------------------------
-- C09: register_clinic_owner (anônimo) usava o p_trial_dias do chamador
--      (36500 dias ou NULL) e o cron nunca vencia teste com trial_ate NULL.
--      Agora o teste é sempre de 30 dias e trial sem data vence.
-- C16: 'ativa' nunca vencia. Agora vence 7 dias depois do proximo_vencimento
--      sem pagamento novo, e o estorno do pagamento que liberou o período
--      atual deixa a assinatura inadimplente e a clínica só consultando.
-- C18: o cupom era achado com ILIKE no código digitado. Agora é código exato.
-- C19: usos era regravado depois das chamadas ao Asaas e a mesma clínica
--      resgatava o cupom de novo a cada assinatura. Agora o resgate é uma
--      RPC atômica (só service_role) com um resgate por clínica.
-- C17 e C20 são corrigidos nas Edge Functions (subscription-manage e
-- _shared/asaas.ts).
--
-- Teste: supabase/tests/seguranca_c09_c16_c19_cobranca.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. C09: teste grátis de 30 dias decidido no servidor
--    (corpo de 20261127000800_seguranca_c29_c04_c08_c02_identidade.sql;
--    muda só o cálculo de trial_ate)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 30
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION 'Senha precisa ter ao menos 6 caracteres.';
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION 'Slug da clínica obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION 'Slug % já está em uso. Escolha outro.', p_clinica_slug;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION 'Plano selecionado inválido.';
    END IF;

    -- 1. Cria auth.user
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        v_email,
        crypt(p_owner_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, v_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    -- C09: o tamanho do teste é do servidor. p_trial_dias fica na assinatura
    -- só para o app antigo continuar chamando; o valor é ignorado.
    v_trial_ate := now() + interval '30 days';
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. C09 e C16: vencimento no cron
--    Teste sem data vence. 'ativa' vence 7 dias depois do proximo_vencimento
--    sem pagamento novo (o webhook empurra a data a cada pagamento; o cartão
--    parcelado não tem recorrência e para de ser renovado).
--    Só o servidor (cron/postgres e service_role) roda.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND (trial_ate IS NULL OR trial_ate < now());

    UPDATE public.assinaturas_clinicas
       SET status = 'inadimplente',
           bloqueio_em = proximo_vencimento + interval '7 days',
           atualizado_em = now()
     WHERE status = 'ativa'
       AND proximo_vencimento IS NOT NULL
       AND proximo_vencimento + interval '7 days' < now();

    -- 'cancelada' mantém acesso até o fim do período pago; depois cai (ELSE false).
    -- 'inadimplente' tem acesso até antes do bloqueio_em (o estorno bloqueia na hora).
    UPDATE public.clinicas c
       SET ativo = CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND a.trial_ate >= now() THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END
      FROM public.assinaturas_clinicas a
     WHERE a.clinica_id = c.id
       AND c.ativo <> (CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND a.trial_ate >= now() THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_processar_assinaturas_vencidas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_processar_assinaturas_vencidas() TO service_role;

-- ----------------------------------------------------------------------------
-- 3. C16: estorno do pagamento que liberou o período atual corta o acesso
--    O asaas-platform-webhook espelha a fatura como 'estornado'. Se não há
--    pagamento mais novo, a assinatura fica inadimplente com bloqueio já e
--    a clínica passa a só consultar (ver seguranca_c02_clinica_suspensa).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_fatura_plataforma_estornada()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.assinaturas_faturas f
         WHERE f.clinica_id = NEW.clinica_id
           AND f.id <> NEW.id
           AND f.status = 'pago'
           AND f.pago_em > COALESCE(OLD.pago_em, '-infinity'::timestamptz)
    ) THEN
        RETURN NEW;
    END IF;

    UPDATE public.assinaturas_clinicas
       SET status = CASE WHEN status = 'cancelada' THEN 'cancelada' ELSE 'inadimplente' END,
           bloqueio_em = CASE WHEN status = 'cancelada' THEN bloqueio_em ELSE now() END,
           proximo_vencimento = CASE WHEN status = 'cancelada' THEN now() ELSE proximo_vencimento END,
           atualizado_em = now()
     WHERE clinica_id = NEW.clinica_id
       AND status IN ('ativa', 'inadimplente', 'cancelada');
    IF FOUND THEN
        UPDATE public.clinicas SET ativo = false WHERE id = NEW.clinica_id AND ativo;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_fatura_plataforma_estornada() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fatura_plataforma_estornada ON public.assinaturas_faturas;
CREATE TRIGGER trg_fatura_plataforma_estornada
    AFTER UPDATE OF status ON public.assinaturas_faturas
    FOR EACH ROW
    WHEN (OLD.status = 'pago' AND NEW.status = 'estornado')
    EXECUTE FUNCTION public.fn_fatura_plataforma_estornada();

-- ----------------------------------------------------------------------------
-- 4. C18 e C19: resgate do cupom da mensalidade no banco
--    Código exato (sem curinga), um resgate por clínica e usos contado na
--    hora com trava na linha, antes de qualquer chamada ao Asaas. Se o Asaas
--    falhar, a Edge Function devolve o resgate.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cupons_resgates (
    cupom_id   UUID NOT NULL REFERENCES public.cupons(id) ON DELETE CASCADE,
    clinica_id UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cupom_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_cupons_resgates_clinica ON public.cupons_resgates(clinica_id);

ALTER TABLE public.cupons_resgates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons resgatados: super_admin lê" ON public.cupons_resgates;
CREATE POLICY "Cupons resgatados: super_admin lê" ON public.cupons_resgates
    FOR SELECT TO authenticated USING (public.is_super_admin());

-- Quem já ganhou o cupom antes desta migration conta como resgate.
INSERT INTO public.cupons_resgates (cupom_id, clinica_id)
SELECT DISTINCT x.cupom_id, x.clinica_id
  FROM (
      SELECT cupom_id, clinica_id FROM public.assinaturas_clinicas WHERE cupom_id IS NOT NULL
      UNION
      SELECT cupom_id, clinica_id FROM public.cupons_aplicacoes WHERE cupom_id IS NOT NULL
  ) x
 WHERE EXISTS (SELECT 1 FROM public.cupons c WHERE c.id = x.cupom_id)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_cupom_plataforma_resgatar(
    p_clinica_id UUID,
    p_codigo     TEXT,
    p_plano_id   UUID,
    p_ciclo      TEXT
) RETURNS JSONB AS $$
DECLARE
    c public.cupons%ROWTYPE;
BEGIN
    SELECT * INTO c FROM public.cupons
     WHERE upper(codigo) = upper(btrim(p_codigo))
     FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); END IF;
    IF NOT c.ativo THEN RETURN jsonb_build_object('ok', false, 'motivo', 'inativo'); END IF;
    IF c.validade IS NOT NULL AND c.validade < current_date THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'expirado');
    END IF;
    IF c.planos_ids IS NOT NULL AND cardinality(c.planos_ids) > 0 AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF c.ciclos IS NOT NULL AND cardinality(c.ciclos) > 0 AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    IF EXISTS (SELECT 1 FROM public.cupons_resgates r WHERE r.cupom_id = c.id AND r.clinica_id = p_clinica_id) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ja_usado');
    END IF;

    UPDATE public.cupons
       SET usos = usos + 1, atualizado_em = now()
     WHERE id = c.id AND (max_usos IS NULL OR usos < max_usos)
    RETURNING * INTO c;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'esgotado'); END IF;

    INSERT INTO public.cupons_resgates (cupom_id, clinica_id) VALUES (c.id, p_clinica_id);

    RETURN jsonb_build_object(
        'ok', true,
        'id', c.id,
        'codigo', c.codigo,
        'tipo', c.tipo,
        'valor', c.valor,
        'ativo', c.ativo,
        'validade', c.validade,
        'max_usos', c.max_usos,
        'usos', c.usos,
        'duracao_cobrancas', c.duracao_cobrancas,
        'planos_ids', to_jsonb(c.planos_ids),
        'ciclos', to_jsonb(c.ciclos)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_cupom_plataforma_devolver(
    p_clinica_id UUID,
    p_cupom_id   UUID
) RETURNS VOID AS $$
BEGIN
    DELETE FROM public.cupons_resgates WHERE cupom_id = p_cupom_id AND clinica_id = p_clinica_id;
    IF FOUND THEN
        UPDATE public.cupons SET usos = GREATEST(usos - 1, 0), atualizado_em = now() WHERE id = p_cupom_id;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_cupom_plataforma_resgatar(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_cupom_plataforma_devolver(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_plataforma_resgatar(UUID, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_cupom_plataforma_devolver(UUID, UUID) TO service_role;
