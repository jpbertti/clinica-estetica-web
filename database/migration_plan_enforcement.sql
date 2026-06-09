-- ============================================================================
-- Migration: enforcement de limites de plano no BACKEND (P0.2)
-- ----------------------------------------------------------------------------
-- Hoje os limites/flags do plano existem só como colunas e gating client-side.
-- Esta migration adiciona a checagem no SERVIDOR (triggers + helpers), de forma
-- que mesmo chamadas diretas à API respeitem o plano da clínica:
--   1. Limite de profissionais e de administradores por plano.
--   2. Feature flags pagas (pacotes/produtos e NF-e) bloqueadas na criação.
--
-- Comportamento permissivo por segurança: se a clínica NÃO tem assinatura/plano
-- conhecido, nada é bloqueado (evita travar bases existentes). super_admin sempre
-- passa. Os erros usam tokens estáveis ("plan_limit_*", "plan_feature_required:*")
-- que o frontend mapeia para mensagens amigáveis.
--
-- Idempotente: pode rodar mais de uma vez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Coluna max_admins + seed (Starter 1 / Pro 3 / Empresarial 5)
-- ----------------------------------------------------------------------------
ALTER TABLE public.planos_assinatura
    ADD COLUMN IF NOT EXISTS max_admins INT;

UPDATE public.planos_assinatura SET max_admins = 1 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
UPDATE public.planos_assinatura SET max_admins = 3 WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
UPDATE public.planos_assinatura SET max_admins = 5 WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
-- Fallback por nome (caso os ids difiram em algum ambiente).
UPDATE public.planos_assinatura SET max_admins = 1 WHERE max_admins IS NULL AND lower(nome) = 'starter';
UPDATE public.planos_assinatura SET max_admins = 3 WHERE max_admins IS NULL AND lower(nome) = 'pro';
UPDATE public.planos_assinatura SET max_admins = 5 WHERE max_admins IS NULL AND lower(nome) = 'empresarial';

-- ----------------------------------------------------------------------------
-- 2. Helpers
-- ----------------------------------------------------------------------------

-- Normaliza um token: minúsculas + remove acentos (sem depender de unaccent).
CREATE OR REPLACE FUNCTION public.fn_norm_token(p TEXT)
RETURNS TEXT AS $$
    SELECT lower(translate(COALESCE(p, ''),
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'));
$$ LANGUAGE sql IMMUTABLE;

-- Limites do plano vigente de uma clínica. Sem assinatura/plano → linha vazia
-- (todos NULL = sem limite), o que mantém o comportamento permissivo.
CREATE OR REPLACE FUNCTION public.fn_clinic_plan_limits(p_clinica UUID)
RETURNS TABLE(max_profissionais INT, max_admins INT, recursos JSONB)
AS $$
    SELECT pa.max_profissionais, pa.max_admins, pa.recursos
    FROM public.assinaturas_clinicas ac
    JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
    WHERE ac.clinica_id = p_clinica
    LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- A clínica tem a feature paga? Espelha o catálogo do frontend
-- (src/features/flags/catalog.ts). "Acesso a todos os recursos" libera tudo.
-- Sem plano conhecido → TRUE (permissivo).
CREATE OR REPLACE FUNCTION public.fn_clinic_has_feature(p_clinica UUID, p_feature TEXT)
RETURNS BOOLEAN AS $$
DECLARE
    v_recursos JSONB;
    v_tokens   TEXT[];
    v_match    TEXT[];
    m          TEXT;
BEGIN
    SELECT pa.recursos INTO v_recursos
    FROM public.assinaturas_clinicas ac
    JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
    WHERE ac.clinica_id = p_clinica
    LIMIT 1;

    IF v_recursos IS NULL OR jsonb_array_length(v_recursos) = 0 THEN
        RETURN TRUE; -- sem plano conhecido → não bloqueia
    END IF;

    SELECT array_agg(public.fn_norm_token(value))
      INTO v_tokens
      FROM jsonb_array_elements_text(v_recursos) AS t(value);

    -- Plano com acesso total libera qualquer feature.
    IF EXISTS (SELECT 1 FROM unnest(v_tokens) x WHERE x LIKE '%acesso a todos os recursos%') THEN
        RETURN TRUE;
    END IF;

    v_match := CASE p_feature
        WHEN 'nfe'                 THEN ARRAY['nf-e', 'nfe', 'nota fiscal']
        WHEN 'pacotes_produtos'    THEN ARRAY['pacotes e produtos', 'pacotes', 'tudo do pro']
        WHEN 'promocoes_destaque'  THEN ARRAY['promocoes em destaque', 'promocoes', 'tudo do pro']
        WHEN 'relatorios_avancados' THEN ARRAY['relatorios avancados', 'relatorios completos', 'tudo do pro']
        ELSE ARRAY[]::TEXT[]
    END;

    FOREACH m IN ARRAY v_match LOOP
        IF EXISTS (SELECT 1 FROM unnest(v_tokens) x WHERE x LIKE '%' || public.fn_norm_token(m) || '%') THEN
            RETURN TRUE;
        END IF;
    END LOOP;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 3. Limite de equipe (profissionais / administradores)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_enforce_plan_team_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_lim   RECORD;
    v_count INT;
BEGIN
    -- Só conta vínculos ativos; super_admin nunca é bloqueado.
    IF NEW.ativo IS NOT TRUE OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_lim FROM public.fn_clinic_plan_limits(NEW.clinica_id);

    IF NEW.papel = 'admin' AND v_lim.max_admins IS NOT NULL THEN
        SELECT count(*) INTO v_count
        FROM public.profissional_clinicas
        WHERE clinica_id = NEW.clinica_id AND papel = 'admin' AND ativo
          AND profissional_id <> NEW.profissional_id;
        IF v_count >= v_lim.max_admins THEN
            RAISE EXCEPTION 'plan_limit_admins:%', v_lim.max_admins USING ERRCODE = 'check_violation';
        END IF;
    ELSIF NEW.papel = 'profissional' AND v_lim.max_profissionais IS NOT NULL THEN
        SELECT count(*) INTO v_count
        FROM public.profissional_clinicas
        WHERE clinica_id = NEW.clinica_id AND papel = 'profissional' AND ativo
          AND profissional_id <> NEW.profissional_id;
        IF v_count >= v_lim.max_profissionais THEN
            RAISE EXCEPTION 'plan_limit_profissionais:%', v_lim.max_profissionais USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_plan_team_limit ON public.profissional_clinicas;
CREATE TRIGGER trg_plan_team_limit
    BEFORE INSERT OR UPDATE OF papel, ativo ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_plan_team_limit();

-- ----------------------------------------------------------------------------
-- 4. Feature flags pagas — bloqueio na CRIAÇÃO
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_enforce_feature_pacotes_produtos()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_super_admin() THEN RETURN NEW; END IF;
    IF NOT public.fn_clinic_has_feature(NEW.clinica_id, 'pacotes_produtos') THEN
        RAISE EXCEPTION 'plan_feature_required:pacotes_produtos' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_feature_produtos ON public.produtos;
CREATE TRIGGER trg_feature_produtos
    BEFORE INSERT ON public.produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_pacotes_produtos();

DROP TRIGGER IF EXISTS trg_feature_pacotes ON public.pacotes_templates;
CREATE TRIGGER trg_feature_pacotes
    BEFORE INSERT ON public.pacotes_templates
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_pacotes_produtos();

CREATE OR REPLACE FUNCTION public.fn_enforce_feature_nfe()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_super_admin() THEN RETURN NEW; END IF;
    IF NOT public.fn_clinic_has_feature(NEW.clinica_id, 'nfe') THEN
        RAISE EXCEPTION 'plan_feature_required:nfe' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_feature_nfe ON public.nfse_notas;
CREATE TRIGGER trg_feature_nfe
    BEFORE INSERT ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_nfe();
