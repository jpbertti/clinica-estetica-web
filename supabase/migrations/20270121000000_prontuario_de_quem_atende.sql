-- ============================================================================
-- Auditoria de dezembro, P-07: quem vê o prontuário
-- ----------------------------------------------------------------------------
-- Antes, qualquer pessoa da equipe (recepção, financeiro, outro profissional)
-- abria ficha de anamnese, evolução, termo assinado e fotos de qualquer
-- cliente da clínica, e o dono da plataforma também.
-- Decisão do dono do produto (25/12): só quem atende a paciente e o admin da
-- clínica. A cliente continua vendo o que é dela.
--
-- "Atende" = tem agendamento com ela nesta clínica (marcado ou já feito;
-- cancelado e falta não contam) ou registrou a evolução dela.
--
-- Teste: supabase/tests/prontuario_de_quem_atende.sql
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_agendamentos_quem_atende
    ON public.agendamentos (clinica_id, cliente_id, profissional_id);

CREATE OR REPLACE FUNCTION public.pode_ver_prontuario(p_clinica UUID, p_cliente UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL OR p_cliente IS NULL THEN
        RETURN false;
    END IF;
    IF public.is_clinic_admin(p_clinica) THEN
        RETURN true;
    END IF;
    RETURN public.is_clinic_member(p_clinica) AND (
        EXISTS (SELECT 1 FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.cliente_id = p_cliente AND a.profissional_id = auth.uid()
                   AND a.status NOT IN ('cancelado', 'ausente', 'no_show'))
        OR EXISTS (SELECT 1 FROM public.evolucoes e
                    WHERE e.clinica_id = p_clinica AND e.cliente_id = p_cliente AND e.profissional_id = auth.uid()));
END;
$$;
REVOKE ALL ON FUNCTION public.pode_ver_prontuario(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_prontuario(UUID, UUID) TO authenticated, service_role;

-- Fotos no storage: <clinica>/<cliente>/<sessao>/arquivo. Caminho fora do
-- formato não é de ninguém.
CREATE OR REPLACE FUNCTION public.fn_pasta_prontuario(p_nome TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_partes TEXT[] := string_to_array(p_nome, '/');
BEGIN
    RETURN public.pode_ver_prontuario(v_partes[1]::uuid, v_partes[2]::uuid);
EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pasta_prontuario(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pasta_prontuario(TEXT) TO authenticated, service_role;

-- ── Fichas de anamnese ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Fichas: ver" ON public.fichas_anamnese;
CREATE POLICY "Fichas: ver" ON public.fichas_anamnese FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "Fichas: criar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: criar" ON public.fichas_anamnese FOR INSERT TO authenticated
    WITH CHECK (public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "Fichas: atualizar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: atualizar" ON public.fichas_anamnese FOR UPDATE TO authenticated
    USING (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id))
    WITH CHECK (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "Fichas: excluir" ON public.fichas_anamnese;
CREATE POLICY "Fichas: excluir" ON public.fichas_anamnese FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id));

-- ── Termos assinados ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Termos: ver" ON public.termos_assinados;
CREATE POLICY "Termos: ver" ON public.termos_assinados FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "Termos: criar" ON public.termos_assinados;
CREATE POLICY "Termos: criar" ON public.termos_assinados FOR INSERT TO authenticated
    WITH CHECK (public.pode_ver_prontuario(clinica_id, cliente_id));

-- ── Evoluções ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Evolucoes: ver" ON public.evolucoes;
CREATE POLICY "Evolucoes: ver" ON public.evolucoes FOR SELECT TO authenticated
    USING (public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "EvolucaoProdutos: ver" ON public.evolucao_produtos;
CREATE POLICY "EvolucaoProdutos: ver" ON public.evolucao_produtos FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.evolucoes e
                    WHERE e.id = evolucao_id AND public.pode_ver_prontuario(e.clinica_id, e.cliente_id)));
DROP POLICY IF EXISTS "EvolucaoAdendos: ver" ON public.evolucao_adendos;
CREATE POLICY "EvolucaoAdendos: ver" ON public.evolucao_adendos FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.evolucoes e
                    WHERE e.id = evolucao_id AND public.pode_ver_prontuario(e.clinica_id, e.cliente_id)));

-- ── Fotos antes e depois ────────────────────────────────────────────────────
DROP POLICY IF EXISTS "FotosSessoes: ver" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: ver" ON public.fotos_sessoes FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "FotosSessoes: criar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: criar" ON public.fotos_sessoes FOR INSERT TO authenticated
    WITH CHECK (public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "FotosSessoes: atualizar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: atualizar" ON public.fotos_sessoes FOR UPDATE TO authenticated
    USING (public.pode_ver_prontuario(clinica_id, cliente_id))
    WITH CHECK (public.pode_ver_prontuario(clinica_id, cliente_id));
DROP POLICY IF EXISTS "FotosSessoes: excluir" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: excluir" ON public.fotos_sessoes FOR DELETE TO authenticated
    USING (public.pode_ver_prontuario(clinica_id, cliente_id));

DROP POLICY IF EXISTS "FotosArquivos: ver" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: ver" ON public.fotos_arquivos FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.fotos_sessoes s WHERE s.id = sessao_id
                    AND (auth.uid() = s.cliente_id OR public.pode_ver_prontuario(s.clinica_id, s.cliente_id))));
DROP POLICY IF EXISTS "FotosArquivos: criar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: criar" ON public.fotos_arquivos FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.fotos_sessoes s WHERE s.id = sessao_id
                         AND public.pode_ver_prontuario(s.clinica_id, s.cliente_id)));
DROP POLICY IF EXISTS "FotosArquivos: atualizar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: atualizar" ON public.fotos_arquivos FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.fotos_sessoes s WHERE s.id = sessao_id
                    AND public.pode_ver_prontuario(s.clinica_id, s.cliente_id)));
DROP POLICY IF EXISTS "FotosArquivos: excluir" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: excluir" ON public.fotos_arquivos FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.fotos_sessoes s WHERE s.id = sessao_id
                    AND public.pode_ver_prontuario(s.clinica_id, s.cliente_id)));

DROP POLICY IF EXISTS "Fotos AD: ver" ON storage.objects;
CREATE POLICY "Fotos AD: ver" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'antes-depois'
           AND ((auth.uid())::text = (storage.foldername(name))[2] OR public.fn_pasta_prontuario(name)));
DROP POLICY IF EXISTS "Fotos AD: upload" ON storage.objects;
CREATE POLICY "Fotos AD: upload" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'antes-depois' AND public.fn_pasta_prontuario(name));
DROP POLICY IF EXISTS "Fotos AD: excluir" ON storage.objects;
CREATE POLICY "Fotos AD: excluir" ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'antes-depois' AND public.fn_pasta_prontuario(name));

-- ── Funções que olham o prontuário por dentro ───────────────────────────────
CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(p_recurso text, p_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    r RECORD;
BEGIN
    IF p_recurso NOT IN ('ficha', 'termo', 'fotos', 'evolucao') THEN
        RAISE EXCEPTION '%', public.msg('prontuario.recurso_invalido', p_recurso) USING ERRCODE = '22023';
    END IF;
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN;
    END IF;
    IF cardinality(p_ids) > 200 THEN
        RAISE EXCEPTION '%', public.msg('prontuario.ids_demais') USING ERRCODE = '22023';
    END IF;

    FOR r IN EXECUTE format(
        'SELECT DISTINCT id, clinica_id, cliente_id FROM public.%I WHERE id = ANY($1)',
        CASE p_recurso WHEN 'ficha'    THEN 'fichas_anamnese'
                       WHEN 'termo'    THEN 'termos_assinados'
                       WHEN 'evolucao' THEN 'evolucoes'
                       ELSE 'fotos_sessoes' END)
        USING p_ids
    LOOP
        IF public.pode_ver_prontuario(r.clinica_id, r.cliente_id) THEN
            PERFORM public.auditoria_acesso_gravar(r.clinica_id, r.cliente_id, p_recurso, r.id, 'ver');
        END IF;
    END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.invalidar_termo_assinado(p_termo uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_clinica  UUID;
    v_inval    TIMESTAMPTZ;
    v_motivo   TEXT := NULLIF(btrim(COALESCE(p_motivo, '')), '');
BEGIN
    SELECT t.clinica_id, t.invalidado_em INTO v_clinica, v_inval
      FROM public.termos_assinados t WHERE t.id = p_termo;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('termo.nao_encontrado') USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.is_clinic_admin(v_clinica) THEN
        RAISE EXCEPTION '%', public.msg('termo.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF v_inval IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('termo.ja_invalidado') USING ERRCODE = 'P0001';
    END IF;
    IF v_motivo IS NULL OR length(v_motivo) > 500 THEN
        RAISE EXCEPTION '%', public.msg('termo.motivo_obrigatorio') USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.termos_assinados t
       SET invalidado_em = now(), invalidado_por = auth.uid(), motivo_invalidacao = v_motivo
     WHERE t.id = p_termo;
END;
$function$;

CREATE OR REPLACE FUNCTION public.buscar_lote(p_clinica uuid, p_lote text)
 RETURNS TABLE(evolucao_id uuid, cliente_id uuid, cliente_nome text, data_atendimento timestamp with time zone, profissional_nome text, produto text, lote text, validade date, quantidade numeric, unidade text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_lote TEXT := upper(btrim(COALESCE(p_lote, '')));
    r      RECORD;
BEGIN
    IF NOT public.is_clinic_admin(p_clinica) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.so_admin') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF char_length(v_lote) < 3 OR char_length(v_lote) > 60 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.lote_curto') USING ERRCODE = 'check_violation';
    END IF;
    v_lote := replace(replace(replace(v_lote, '\', '\\'), '%', '\%'), '_', '\_');

    FOR r IN
        SELECT e.id AS ev, e.cliente_id AS cli, cl.nome_completo AS cli_nome, e.data_atendimento AS dt,
               pr.nome_completo AS prof_nome, p.produto AS prod, p.lote AS lt, p.validade AS val,
               p.quantidade AS qtd, p.unidade AS un
          FROM public.evolucao_produtos p
          JOIN public.evolucoes e ON e.id = p.evolucao_id
          LEFT JOIN public.perfis cl ON cl.id = e.cliente_id
          LEFT JOIN public.perfis pr ON pr.id = e.profissional_id
         WHERE p.clinica_id = p_clinica
           AND p.lote IS NOT NULL
           AND upper(p.lote) LIKE v_lote || '%'
         ORDER BY e.data_atendimento DESC, p.ordem
         LIMIT 500
    LOOP
        PERFORM public.auditoria_acesso_gravar(p_clinica, r.cli, 'evolucao', r.ev, 'ver');
        evolucao_id := r.ev; cliente_id := r.cli; cliente_nome := r.cli_nome; data_atendimento := r.dt;
        profissional_nome := r.prof_nome; produto := r.prod; lote := r.lt; validade := r.val;
        quantidade := r.qtd; unidade := r.un;
        RETURN NEXT;
    END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.adicionar_adendo_evolucao(p_evolucao uuid, p_texto text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_ev public.evolucoes;
    v_id UUID;
BEGIN
    SELECT * INTO v_ev FROM public.evolucoes WHERE id = p_evolucao;
    IF NOT FOUND OR NOT public.pode_ver_prontuario(v_ev.clinica_id, v_ev.cliente_id) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ev.clinica_id)
            OR (auth.uid() = v_ev.profissional_id AND public.is_clinic_member(v_ev.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ev.fecha_em > now() THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_cedo') USING ERRCODE = 'check_violation';
    END IF;
    IF public.fn_texto_ou_nulo(p_texto) IS NULL OR char_length(btrim(p_texto)) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.evolucao_adendos (evolucao_id, clinica_id, autor_id, texto)
    VALUES (v_ev.id, v_ev.clinica_id, auth.uid(), btrim(p_texto))
    RETURNING id INTO v_id;
    PERFORM public.auditoria_acesso_gravar(v_ev.clinica_id, v_ev.cliente_id, 'evolucao', v_ev.id, 'adendo');
    RETURN v_id;
END;
$function$;
