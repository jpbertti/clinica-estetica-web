-- ============================================================================
-- MIGRAÇÃO — remove mapa_iframe + sincroniza endereço na tabela `clinicas`
-- ----------------------------------------------------------------------------
-- IDEMPOTENTE. Rode no SQL Editor do Supabase.
--   1. Remove a coluna `mapa_iframe` (não usada mais — botão "Abrir no Maps").
--   2. RPC update_clinic_address: permite o ADMIN da clínica gravar
--      endereco/cidade/uf na tabela `clinicas` (cuja escrita é restrita a
--      super_admin via RLS). Mantém a lista de clínicas em sincronia com o
--      endereço configurado pelo admin.
-- ============================================================================

-- 1. Remove coluna não utilizada
ALTER TABLE public.configuracoes_clinica DROP COLUMN IF EXISTS mapa_iframe;

-- 2. RPC de sincronização (SECURITY DEFINER + checagem de permissão interna)
CREATE OR REPLACE FUNCTION public.update_clinic_address(
    p_clinica  UUID,
    p_endereco TEXT,
    p_cidade   TEXT,
    p_uf       TEXT
) RETURNS void SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para atualizar o endereço desta clínica.';
    END IF;
    UPDATE public.clinicas
    SET endereco      = NULLIF(BTRIM(COALESCE(p_endereco, '')), ''),
        cidade        = NULLIF(BTRIM(COALESCE(p_cidade, '')), ''),
        uf            = NULLIF(UPPER(BTRIM(COALESCE(p_uf, ''))), ''),
        atualizado_em = now()
    WHERE id = p_clinica;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.update_clinic_address(UUID, TEXT, TEXT, TEXT) TO authenticated;
