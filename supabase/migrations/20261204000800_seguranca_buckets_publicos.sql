-- ============================================================================
-- Fase 2, item 2.7 (Avaliação geral, H5): buckets públicos
-- ----------------------------------------------------------------------------
-- Antes (C11), qualquer conta logada enviava qualquer arquivo, de qualquer
-- tamanho e tipo, em qualquer caminho dos buckets públicos: dava para hospedar
-- HTML ou SVG com script na URL pública do projeto, ou encher o storage.
--
-- Agora:
--   - cada bucket público aceita só JPG, PNG, WebP e GIF de até 5 MB (o
--     storage recusa o resto antes de gravar);
--   - o primeiro nível do caminho diz de quem é o arquivo:
--       {clinica_id}/...  imagens da clínica; só a equipe dela envia;
--       {user_id}/...     avatar e fotos de avaliação da própria pessoa;
--     'avaliacoes' só aceita a pasta da pessoa; 'perfis' aceita as duas;
--     'servicos', 'produtos', 'promocoes' e 'clinicas', só a da clínica.
--   - alterar e apagar seguem só do dono do arquivo (C11), e o arquivo não
--     pode ser movido para uma pasta onde a pessoa não poderia enviar.
-- Arquivos antigos (sem pasta) continuam públicos e nos mesmos lugares.
--
-- Teste: supabase/tests/seguranca_c11_storage.sql
-- ============================================================================

UPDATE storage.buckets
   SET file_size_limit    = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
 WHERE id IN ('perfis', 'servicos', 'produtos', 'promocoes', 'avaliacoes', 'clinicas');

-- A pessoa logada pode gravar `p_nome` no bucket público `p_bucket`?
CREATE OR REPLACE FUNCTION public.fn_pasta_upload_permitida(p_bucket TEXT, p_nome TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_txt   TEXT;
    v_pasta UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    IF public.is_super_admin() THEN
        RETURN true;
    END IF;
    IF p_nome IS NULL OR position('/' IN p_nome) = 0 THEN
        RETURN false;
    END IF;
    v_txt := split_part(p_nome, '/', 1);
    IF v_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN false;
    END IF;
    v_pasta := v_txt::uuid;

    RETURN CASE p_bucket
        WHEN 'avaliacoes' THEN v_pasta = auth.uid()
        WHEN 'perfis'     THEN v_pasta = auth.uid() OR public.is_clinic_member(v_pasta)
        WHEN 'servicos'   THEN public.is_clinic_member(v_pasta)
        WHEN 'produtos'   THEN public.is_clinic_member(v_pasta)
        WHEN 'promocoes'  THEN public.is_clinic_member(v_pasta)
        WHEN 'clinicas'   THEN public.is_clinic_member(v_pasta)
        ELSE false
    END;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pasta_upload_permitida(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pasta_upload_permitida(TEXT, TEXT) TO authenticated;

DROP POLICY IF EXISTS "Storage: upload autenticado" ON storage.objects;
CREATE POLICY "Storage: upload autenticado" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND public.fn_pasta_upload_permitida(bucket_id, name));

DROP POLICY IF EXISTS "Storage: update autenticado" ON storage.objects;
CREATE POLICY "Storage: update autenticado" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()))
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND (owner_id = auth.uid()::text OR public.is_super_admin())
                AND public.fn_pasta_upload_permitida(bucket_id, name));
