-- ============================================================================
-- Auditoria 12/12, V7, V8, V9 e V13: reforços no banco
-- ----------------------------------------------------------------------------
-- V7: registrar_consentimento sem login aceitava qualquer e-mail de conta
--     criada há menos de 1 hora (forjar o aceite e testar se um e-mail acabou
--     de se cadastrar). Agora só com login, para a própria conta. Os dois
--     cadastros já gravam logados; o aceite do contrato da clínica é gravado
--     pela Edge Function cadastrar-clinica.
-- V8: o admin apagava um termo de consentimento assinado. Agora o termo não é
--     apagado: invalidar_termo_assinado marca quando, quem e por quê.
-- V9: a policy de leitura dos buckets públicos também liberava a listagem.
--     O arquivo público é servido sem ela; a leitura pela API fica só para o
--     dono do arquivo (a tela lista as próprias fotos para apagar ao excluir
--     a conta).
-- V13: sem TRUNCATE para anon e authenticated (a RLS não vale para TRUNCATE),
--     também nas tabelas criadas depois; o link do lembrete vale até o
--     horário do atendimento.
--
-- Teste: supabase/tests/seguranca_v7_v13_reforcos.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('consentimento.invalido', 'Não foi possível registrar o aceite.'),
    ('termo.sem_permissao', 'Só o admin da clínica invalida um termo assinado.'),
    ('termo.nao_encontrado', 'Termo não encontrado.'),
    ('termo.ja_invalidado', 'Este termo já foi invalidado.'),
    ('termo.motivo_obrigatorio', 'Diga o motivo da invalidação (até 500 caracteres).')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- V7: registrar_consentimento (corpo de 20261127001100, sem o caminho anônimo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_id  UUID;
BEGIN
    -- Só o aceite do cadastro. Outros registros (ex.: exclusao_conta) são do servidor.
    IF v_uid IS NULL
       OR p_documento IS DISTINCT FROM 'privacidade_termos'
       OR p_contexto IS NULL OR p_contexto NOT IN ('cadastro_cliente', 'cadastro_clinica')
       OR p_versao IS NULL OR length(btrim(p_versao)) = 0 OR length(p_versao) > 20
       OR NOT EXISTS (SELECT 1 FROM public.perfis p
                       WHERE p.id = v_uid AND lower(btrim(p.email)) = lower(btrim(p_email))) THEN
        RAISE EXCEPTION '%', public.msg('consentimento.invalido') USING ERRCODE = 'P0001';
    END IF;

    SELECT c.id INTO v_id FROM public.consentimentos c
     WHERE c.user_id = v_uid AND c.documento = p_documento AND c.versao = p_versao
     LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, lower(btrim(p_email)), p_documento, p_versao, p_contexto, left(p_user_agent, 400))
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- V8: termo assinado é invalidado, não apagado
-- ----------------------------------------------------------------------------
ALTER TABLE public.termos_assinados
    ADD COLUMN IF NOT EXISTS invalidado_em      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS invalidado_por     UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS motivo_invalidacao TEXT;
DO $$ BEGIN
    ALTER TABLE public.termos_assinados
        ADD CONSTRAINT chk_termo_motivo_invalidacao
        CHECK (motivo_invalidacao IS NULL OR length(motivo_invalidacao) <= 500);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Termos: excluir" ON public.termos_assinados;
REVOKE DELETE ON public.termos_assinados FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.invalidar_termo_assinado(p_termo UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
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
    IF NOT (public.is_clinic_admin(v_clinica) OR public.is_super_admin()) THEN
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
$$;
REVOKE ALL ON FUNCTION public.invalidar_termo_assinado(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invalidar_termo_assinado(UUID, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- V9: buckets públicos sem listagem
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Storage: leitura pública" ON storage.objects;
DROP POLICY IF EXISTS "Storage: dono lê os próprios arquivos" ON storage.objects;
CREATE POLICY "Storage: dono lê os próprios arquivos" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()));

-- ----------------------------------------------------------------------------
-- V13: sem TRUNCATE para o app
-- ----------------------------------------------------------------------------
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- V13: link do lembrete vale até o horário do atendimento
--      (corpos de 20261119000000 e 20261120000000_fase1_blindar)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.agendamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v        JSONB;
    v_quando TIMESTAMPTZ;
BEGIN
    SELECT a.data_hora,
           jsonb_build_object(
               'cliente_nome',      c.nome_completo,
               'servico_nome',      s.nome,
               'profissional_nome', p.nome_completo,
               'data_hora',         a.data_hora,
               'status',            a.status,
               'clinica_nome',      cl.nome_comercial,
               'clinica_whatsapp',  COALESCE(cfg.whatsapp, cl.whatsapp))
      INTO v_quando, v
      FROM public.agendamentos a
      JOIN public.perfis c        ON c.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis p   ON p.id = a.profissional_id
      JOIN public.clinicas cl     ON cl.id = a.clinica_id
      LEFT JOIN public.configuracoes_clinica cfg ON cfg.clinica_id = a.clinica_id
     WHERE a.acao_token = p_token;

    IF v IS NULL THEN
        RETURN jsonb_build_object('erro', 'nao_encontrado');
    END IF;
    IF v_quando <= now() THEN
        RETURN jsonb_build_object('erro', 'expirado');
    END IF;
    RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.agendamento_por_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agendamento_por_token(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;
    IF a.data_hora <= now() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'expirado', 'status', a.status);
    END IF;

    IF p_acao = 'confirmar' THEN
        IF a.status NOT IN ('pendente', 'confirmado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'confirmado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'confirmado');

    ELSIF p_acao = 'cancelar' THEN
        BEGIN
            a := public.fn_checar_prazo_cliente(a.id);
        EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.agendamento_acao_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated, service_role;
