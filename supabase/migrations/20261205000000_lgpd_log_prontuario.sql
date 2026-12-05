-- ============================================================================
-- Fase 4, item 4.3 (LGPD): log de acesso ao prontuário e retenção
-- Teste: supabase/tests/lgpd_log_prontuario.sql
-- ----------------------------------------------------------------------------
-- Ficha de anamnese, termo assinado e fotos antes/depois são dado de saúde
-- (dado sensível, art. 11 da LGPD). Agora fica registrado quem da equipe
-- abriu, criou, editou ou excluiu cada um, e quando:
--   * mudanças: trigger nas tabelas, sem depender da tela;
--   * leitura: o Postgres não tem trigger de SELECT, então a tela chama
--     registrar_acesso_prontuario com os ids que abriu. O banco confere de qual
--     clínica e de qual cliente é cada id e se quem chama é da equipe dela:
--     ninguém grava acesso em nome de outra clínica.
-- O próprio cliente mexendo no que é dele não entra (não é acesso de terceiro).
-- Edições e leituras repetidas do mesmo registro pela mesma pessoa contam uma
-- vez a cada 10 minutos, para o salvar automático não lotar o log.
--
-- O log só é gravado por essas funções: ninguém do app insere, altera ou
-- apaga. Leem o admin da clínica, o super admin e o próprio cliente.
-- Sem chave estrangeira em clínica e cliente de propósito: o histórico
-- continua mesmo depois de o registro, o cliente ou a clínica sumirem.
--
-- Retenção (limpar_dados_vencidos, todo dia às 00:17 de Brasília):
--   * log de acesso ao prontuário: 5 anos
--   * notificação já lida: 1 ano
--   * lembrete de WhatsApp enviado (telefone e texto): 1 ano
--   * evento de webhook do Asaas (só evita processar duas vezes): 1 ano
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.auditoria_acesso (
    id          BIGSERIAL PRIMARY KEY,
    clinica_id  UUID NOT NULL,
    cliente_id  UUID NOT NULL,
    usuario_id  UUID,
    recurso     TEXT NOT NULL CHECK (recurso IN ('ficha', 'termo', 'fotos')),
    recurso_id  UUID,
    acao        TEXT NOT NULL CHECK (acao IN ('ver', 'criar', 'editar', 'excluir')),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_cliente
    ON public.auditoria_acesso(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_recurso
    ON public.auditoria_acesso(recurso_id, usuario_id, acao, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_criado
    ON public.auditoria_acesso(criado_em);

ALTER TABLE public.auditoria_acesso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auditoria_acesso FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.auditoria_acesso TO authenticated;
REVOKE ALL ON SEQUENCE public.auditoria_acesso_id_seq FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Auditoria: ler" ON public.auditoria_acesso;
CREATE POLICY "Auditoria: ler" ON public.auditoria_acesso
    FOR SELECT TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR auth.uid() = cliente_id);

-- ----------------------------------------------------------------------------
-- Grava uma linha (uso interno). Ignora quem não está logado e o próprio
-- cliente; 'ver' e 'editar' repetidos em 10 minutos contam uma vez.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auditoria_acesso_gravar(
    p_clinica UUID, p_cliente UUID, p_recurso TEXT, p_recurso_id UUID, p_acao TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL OR p_clinica IS NULL OR p_cliente IS NULL OR v_uid = p_cliente THEN
        RETURN;
    END IF;
    IF p_acao IN ('ver', 'editar') AND EXISTS (
        SELECT 1 FROM public.auditoria_acesso
         WHERE recurso_id = p_recurso_id AND usuario_id = v_uid AND acao = p_acao
           AND criado_em > now() - interval '10 minutes'
    ) THEN
        RETURN;
    END IF;
    INSERT INTO public.auditoria_acesso (clinica_id, cliente_id, usuario_id, recurso, recurso_id, acao)
    VALUES (p_clinica, p_cliente, v_uid, p_recurso, p_recurso_id, p_acao);
END;
$$;
REVOKE ALL ON FUNCTION public.auditoria_acesso_gravar(UUID, UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Trigger: ficha, termo e álbum de fotos
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_auditoria_prontuario()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_recurso TEXT;
    v_acao    TEXT;
    v_linha   RECORD;
BEGIN
    v_recurso := CASE TG_TABLE_NAME
        WHEN 'fichas_anamnese'  THEN 'ficha'
        WHEN 'termos_assinados' THEN 'termo'
        WHEN 'fotos_sessoes'    THEN 'fotos'
    END;
    v_acao := CASE TG_OP WHEN 'INSERT' THEN 'criar' WHEN 'UPDATE' THEN 'editar' ELSE 'excluir' END;
    IF TG_OP = 'DELETE' THEN v_linha := OLD; ELSE v_linha := NEW; END IF;
    PERFORM public.auditoria_acesso_gravar(v_linha.clinica_id, v_linha.cliente_id, v_recurso, v_linha.id, v_acao);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_prontuario() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fichas_anamnese_auditoria ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

DROP TRIGGER IF EXISTS trg_termos_assinados_auditoria ON public.termos_assinados;
CREATE TRIGGER trg_termos_assinados_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.termos_assinados
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

DROP TRIGGER IF EXISTS trg_fotos_sessoes_auditoria ON public.fotos_sessoes;
CREATE TRIGGER trg_fotos_sessoes_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

-- Foto nova ou apagada conta como edição do álbum.
CREATE OR REPLACE FUNCTION public.trg_auditoria_fotos_arquivos()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_sessao UUID;
    v_clinica UUID;
    v_cliente UUID;
BEGIN
    v_sessao := CASE WHEN TG_OP = 'DELETE' THEN OLD.sessao_id ELSE NEW.sessao_id END;
    SELECT clinica_id, cliente_id INTO v_clinica, v_cliente FROM public.fotos_sessoes WHERE id = v_sessao;
    -- Álbum apagado inteiro: o 'excluir' do álbum já ficou no log.
    IF FOUND THEN
        PERFORM public.auditoria_acesso_gravar(v_clinica, v_cliente, 'fotos', v_sessao, 'editar');
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_fotos_arquivos() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fotos_arquivos_auditoria ON public.fotos_arquivos;
CREATE TRIGGER trg_fotos_arquivos_auditoria
    AFTER INSERT OR DELETE ON public.fotos_arquivos
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_fotos_arquivos();

-- ----------------------------------------------------------------------------
-- Leitura: a tela informa o que abriu; o banco confere e grava.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(p_recurso TEXT, p_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r RECORD;
BEGIN
    IF p_recurso NOT IN ('ficha', 'termo', 'fotos') THEN
        RAISE EXCEPTION 'Recurso inválido: %', p_recurso USING ERRCODE = '22023';
    END IF;
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN;
    END IF;
    IF cardinality(p_ids) > 200 THEN
        RAISE EXCEPTION 'Ids demais (máximo 200).' USING ERRCODE = '22023';
    END IF;

    FOR r IN EXECUTE format(
        'SELECT DISTINCT id, clinica_id, cliente_id FROM public.%I WHERE id = ANY($1)',
        CASE p_recurso WHEN 'ficha' THEN 'fichas_anamnese'
                       WHEN 'termo' THEN 'termos_assinados'
                       ELSE 'fotos_sessoes' END)
        USING p_ids
    LOOP
        IF public.is_clinic_member(r.clinica_id) OR public.is_super_admin() THEN
            PERFORM public.auditoria_acesso_gravar(r.clinica_id, r.cliente_id, p_recurso, r.id, 'ver');
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- Lista para o admin: quem acessou o prontuário do cliente, com o nome.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listar_acessos_prontuario(
    p_clinica UUID, p_cliente UUID, p_limite INT DEFAULT 100
) RETURNS TABLE (
    criado_em    TIMESTAMPTZ,
    usuario_id   UUID,
    usuario_nome TEXT,
    recurso      TEXT,
    recurso_id   UUID,
    acao         TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Só o administrador da clínica vê os acessos ao prontuário.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT a.criado_em, a.usuario_id, p.nome_completo, a.recurso, a.recurso_id, a.acao
      FROM public.auditoria_acesso a
      LEFT JOIN public.perfis p ON p.id = a.usuario_id
     WHERE a.clinica_id = p_clinica AND a.cliente_id = p_cliente
     ORDER BY a.criado_em DESC, a.id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limite, 100), 1), 500);
END;
$$;
REVOKE ALL ON FUNCTION public.listar_acessos_prontuario(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_acessos_prontuario(UUID, UUID, INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- Retenção
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.limpar_dados_vencidos()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    DELETE FROM public.auditoria_acesso      WHERE criado_em < now() - interval '5 years';
    DELETE FROM public.notificacoes          WHERE is_lida AND data_criacao < now() - interval '1 year';
    DELETE FROM public.lembretes_log         WHERE criado_em < now() - interval '1 year';
    DELETE FROM public.asaas_webhook_eventos WHERE recebido_em < now() - interval '1 year';
END;
$$;
REVOKE ALL ON FUNCTION public.limpar_dados_vencidos() FROM PUBLIC, anon, authenticated;

-- 03:17 UTC = 00:17 em Brasília.
SELECT cron.unschedule('limpar_dados_vencidos')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'limpar_dados_vencidos');
SELECT cron.schedule('limpar_dados_vencidos', '17 3 * * *', $$SELECT public.limpar_dados_vencidos();$$);
