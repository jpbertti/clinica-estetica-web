-- ============================================================================
-- Teste de uso real de dezembro, bloco de conexão e perda de dados: T-22 e T-70
-- ----------------------------------------------------------------------------
-- T-22  Em duas abas, a mesma sessão do pacote era marcada em dois horários.
--       Agora cada sessão (contrato, serviço e número) tem um só agendamento de
--       pé. Quem faltou pode remarcar. O que já estava em dobro não é mexido.
-- T-70  Com a confirmação de e-mail ligada, o aceite dos termos no cadastro da
--       cliente não era gravado: ainda não há login, e registrar_consentimento
--       só atende quem entrou. O aceite passa a ser gravado junto com a conta.
--
-- Teste: supabase/tests/conexao_e_perda_de_dados.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('agenda.sessao_ja_marcada',
     'A sessão % deste pacote já está marcada para %. Para mudar o horário, remarque o agendamento.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ---------- T-22: um agendamento de pé por sessão do pacote ----------
CREATE OR REPLACE FUNCTION public.fn_sessao_pacote_unica()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_quando TIMESTAMPTZ;
BEGIN
    IF NEW.pacote_contratado_id IS NULL OR NEW.sessao_numero IS NULL
       OR NEW.status IN ('cancelado', 'ausente', 'no_show') THEN
        RETURN NEW;
    END IF;
    -- Só quando a linha passa a ocupar a sessão: remarcar, concluir ou pagar seguem livres.
    IF TG_OP = 'UPDATE'
       AND OLD.status NOT IN ('cancelado', 'ausente', 'no_show')
       AND NEW.sessao_numero IS NOT DISTINCT FROM OLD.sessao_numero
       AND NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id
       AND NEW.pacote_contratado_id IS NOT DISTINCT FROM OLD.pacote_contratado_id THEN
        RETURN NEW;
    END IF;

    -- Duas abas ao mesmo tempo: a segunda espera a primeira terminar e a enxerga.
    PERFORM pg_advisory_xact_lock(hashtextextended(
        'sessao_pacote:' || NEW.pacote_contratado_id::text || ':' ||
        COALESCE(NEW.servico_id::text, '') || ':' || NEW.sessao_numero::text, 0));

    SELECT a.data_hora INTO v_quando
      FROM public.agendamentos a
     WHERE a.pacote_contratado_id = NEW.pacote_contratado_id
       AND a.servico_id IS NOT DISTINCT FROM NEW.servico_id
       AND a.sessao_numero = NEW.sessao_numero
       AND a.id <> NEW.id
       AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
     ORDER BY a.data_hora
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('agenda.sessao_ja_marcada', NEW.sessao_numero::text,
            to_char(v_quando AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'))
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sessao_pacote_unica() FROM PUBLIC, anon, authenticated;

-- "ac": junto da ordem das sessões, antes da checagem de horário.
DROP TRIGGER IF EXISTS trg_ac_sessao_pacote_unica ON public.agendamentos;
CREATE TRIGGER trg_ac_sessao_pacote_unica
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_sessao_pacote_unica();

-- ---------- T-70: aceite dos termos gravado com a conta ----------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    -- Tipo nunca vem do cadastro: toda conta nova é cliente.
    INSERT INTO public.perfis (id, nome_completo, email, tipo, avatar_url, telefone, cargo, ativo, data_nascimento)
    VALUES (
        NEW.id,
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name',
                              NEW.raw_user_meta_data->>'nome_completo', 'Usuário Novo')), ''),
        NEW.email,
        'cliente',
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'telefone',
                              NEW.raw_user_meta_data->>'phone', NEW.phone, '')), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'cargo'), ''),
        true,
        public.fn_nascimento_de_texto(NEW.raw_user_meta_data->>'data_nascimento')
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        data_nascimento = COALESCE(public.perfis.data_nascimento, EXCLUDED.data_nascimento);

    -- O aceite vem no cadastro (versão dos termos). Se falhar, a conta nasce do mesmo jeito.
    BEGIN
        IF NEW.raw_user_meta_data->>'aceite_termos' ~ '^\d{4}-\d{2}-\d{2}$' THEN
            INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
            VALUES (NEW.id, lower(btrim(NEW.email)), 'privacidade_termos',
                    NEW.raw_user_meta_data->>'aceite_termos', 'cadastro_cliente');
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'handle_new_user (aceite): %', SQLERRM;
    END;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Com login, o app ainda chama a função: ela só completa o navegador do aceite já gravado.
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
    IF v_id IS NOT NULL THEN
        UPDATE public.consentimentos c SET user_agent = left(p_user_agent, 400)
         WHERE c.id = v_id AND c.user_agent IS NULL;
        RETURN v_id;
    END IF;

    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, lower(btrim(p_email)), p_documento, p_versao, p_contexto, left(p_user_agent, 400))
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
