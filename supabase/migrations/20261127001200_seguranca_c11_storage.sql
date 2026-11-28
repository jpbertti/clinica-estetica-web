-- ============================================================================
-- Segurança C11: políticas do storage
-- ----------------------------------------------------------------------------
-- As políticas genéricas "Storage: upload/update/delete autenticado" (baseline)
-- não olhavam bucket nem dono e se somavam às do antes-depois. Qualquer conta
-- logada apagava e trocava imagens públicas de todas as clínicas e gravava no
-- bucket privado antes-depois, até na pasta de outra clínica.
--
-- Agora, nos buckets públicos: enviar é de quem está logado; alterar e apagar,
-- só do dono do arquivo (ou super admin). O antes-depois fica só com as
-- políticas "Fotos AD: *" (equipe da clínica da pasta).
--
-- Teste: supabase/tests/seguranca_c11_storage.sql
-- ============================================================================

DROP POLICY IF EXISTS "Storage: upload autenticado" ON storage.objects;
CREATE POLICY "Storage: upload autenticado" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas'));

DROP POLICY IF EXISTS "Storage: update autenticado" ON storage.objects;
CREATE POLICY "Storage: update autenticado" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()))
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND (owner_id = auth.uid()::text OR public.is_super_admin()));

DROP POLICY IF EXISTS "Storage: delete autenticado" ON storage.objects;
CREATE POLICY "Storage: delete autenticado" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()));
