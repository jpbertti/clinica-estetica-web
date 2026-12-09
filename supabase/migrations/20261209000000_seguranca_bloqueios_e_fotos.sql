-- ============================================================================
-- Segurança: bloqueios da agenda e fotos de antes e depois
-- ----------------------------------------------------------------------------
-- 1. bloqueios_agenda: qualquer pessoa precisa saber QUANDO a agenda está
--    fechada (para montar os horários livres), mas o MOTIVO ("consulta
--    médica", "férias") e quem bloqueou são assuntos internos da clínica.
--    - anon e authenticated leem direto só data, horário e de quem é a agenda;
--    - a função bloqueios_agenda_periodo devolve a linha inteira para a equipe
--      da clínica e, para os outros, com motivo, usuario_id e criado_por nulos.
-- 2. bucket 'antes-depois': até 10 MB por arquivo e só JPEG, PNG ou WebP (o app
--    já comprime para WebP ou JPEG antes de enviar).
--
-- Teste: supabase/tests/seguranca_bloqueios_fotos.sql
-- ============================================================================

-- ── 1. bloqueios_agenda ────────────────────────────────────────────────────
REVOKE SELECT ON public.bloqueios_agenda FROM anon, authenticated;
GRANT SELECT (id, clinica_id, profissional_id, data, dia_todo, hora_inicio, hora_fim)
    ON public.bloqueios_agenda TO anon, authenticated;

-- Bloqueios da clínica de p_desde até p_ate (sem p_ate: daí em diante).
CREATE OR REPLACE FUNCTION public.bloqueios_agenda_periodo(p_clinica UUID, p_desde DATE, p_ate DATE DEFAULT NULL)
RETURNS SETOF public.bloqueios_agenda
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH equipe AS (
        SELECT (auth.uid() IS NOT NULL
                AND (public.is_clinic_member(p_clinica)
                     OR public.is_clinic_admin(p_clinica)
                     OR public.is_super_admin())) AS ok
    )
    SELECT b.id, b.clinica_id, b.profissional_id,
           CASE WHEN e.ok THEN b.usuario_id END,
           CASE WHEN e.ok THEN b.criado_por END,
           b.data, b.hora_inicio, b.hora_fim, b.dia_todo,
           CASE WHEN e.ok THEN b.motivo END,
           b.criado_em
      FROM public.bloqueios_agenda b CROSS JOIN equipe e
     WHERE b.clinica_id = p_clinica
       AND b.data >= p_desde
       AND (p_ate IS NULL OR b.data <= p_ate)
     ORDER BY b.data, b.hora_inicio NULLS FIRST;
$$;
REVOKE ALL ON FUNCTION public.bloqueios_agenda_periodo(UUID, DATE, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bloqueios_agenda_periodo(UUID, DATE, DATE)
    TO anon, authenticated, service_role;

-- ── 2. bucket antes-depois ─────────────────────────────────────────────────
UPDATE storage.buckets
   SET file_size_limit    = 10485760,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
 WHERE id = 'antes-depois';
