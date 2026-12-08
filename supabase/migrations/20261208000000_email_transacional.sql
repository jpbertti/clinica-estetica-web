-- ============================================================================
-- Item 5.1: e-mails transacionais que o banco dispara
-- ----------------------------------------------------------------------------
-- Os dois chamam a Edge Function send-email pelo invoke_edge_function (Vault:
-- functions_url, anon_key e cron_secret). A função lê os dados de novo e manda
-- pelo Resend; sem RESEND_API_KEY ela responde 503 e nada sai.
--
--   * trg_email_agendamento_confirmado: o status vira 'confirmado' (ou o
--     horário muda já confirmado) num horário futuro → e-mail para a cliente.
--     O pg_net só chama depois do COMMIT; falha nunca bloqueia o agendamento.
--   * cron email_trial_acabando, 1x por dia → aviso de fim do teste (3 e 1 dia
--     antes), para os admins de quem ainda não escolheu plano.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_confirmado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'confirmado'
       AND NEW.data_hora > now()
       AND (TG_OP = 'INSERT'
            OR OLD.status IS DISTINCT FROM 'confirmado'
            OR OLD.data_hora IS DISTINCT FROM NEW.data_hora) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_confirmado',
                'agendamentoId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_confirmado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_confirmado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_agendamento_confirmado ON public.agendamentos;
CREATE TRIGGER trg_email_agendamento_confirmado
    AFTER INSERT OR UPDATE OF status, data_hora ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_agendamento_confirmado();

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email_trial_acabando') THEN
        PERFORM cron.unschedule('email_trial_acabando');
    END IF;
END $$;

-- 12:00 UTC = 09:00 em Brasília.
SELECT cron.schedule('email_trial_acabando', '0 12 * * *',
    $$SELECT public.invoke_edge_function('send-email', '{"tarefa":"trial_acabando"}'::jsonb);$$);

-- ----------------------------------------------------------------------------
-- Boas-vindas da clínica à cliente nova: trg_email_boas_vindas_cliente em
-- clinica_clientes, quando a equipe cadastra a cliente ('cadastro_clinica') ou
-- ela aceita o pedido de vínculo ('convite'). Quem entrou sozinha e agendou
-- ('proprio') já recebeu a boas-vindas ao Lembrê (fim do arquivo) e a
-- confirmação do agendamento. 'legado' e 'servidor' não mandam.
--
-- A importação por planilha também passa por cadastrar_cliente_clinica, mas não
-- pode mandar centenas de e-mails de uma vez (o plano grátis do Resend manda
-- 100 por dia). importar_clientes liga lembre.importando_clientes só na
-- transação dela, e o trigger pula. A função foi redefinida igual à de
-- 20261206000100, com os dois textos de erro em mensagens_sistema (7.7).
-- ----------------------------------------------------------------------------

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('clientes.importar_so_admin', 'Só o administrador da clínica importa clientes.'),
    ('clientes.importar_limite_linhas', 'Envie até 50 linhas por vez.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.importar_clientes(p_clinica UUID, p_linhas JSONB)
RETURNS TABLE (linha INT, resultado TEXT, motivo TEXT, cliente_id UUID)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
    r       JSONB;
    v_nome  TEXT;
    v_email TEXT;
    v_tel   TEXT;
    v_cpf   TEXT;
    v_obs   TEXT;
    v_id    UUID;
    v_tipo  TEXT;
    v_qtd   INT;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('clientes.importar_so_admin') USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_linhas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_linhas) > 50 THEN
        RAISE EXCEPTION '%', public.msg('clientes.importar_limite_linhas') USING ERRCODE = '22023';
    END IF;

    -- Só nesta transação: as clientes importadas não recebem boas-vindas.
    PERFORM set_config('lembre.importando_clientes', 'on', true);

    FOR r IN SELECT value FROM jsonb_array_elements(p_linhas) LOOP
        linha := CASE WHEN COALESCE(r->>'linha', '') ~ '^\d{1,7}$' THEN (r->>'linha')::int END;
        resultado := 'erro';
        motivo := NULL;
        cliente_id := NULL;
        v_id := NULL;

        v_nome  := left(btrim(regexp_replace(COALESCE(r->>'nome', ''), '\s+', ' ', 'g')), 150);
        v_email := NULLIF(lower(btrim(COALESCE(r->>'email', ''))), '');
        v_tel   := regexp_replace(COALESCE(r->>'telefone', ''), '\D', '', 'g');
        IF length(v_tel) IN (12, 13) AND v_tel LIKE '55%' THEN
            v_tel := substr(v_tel, 3);
        END IF;
        v_tel   := NULLIF(v_tel, '');
        v_cpf   := NULLIF(regexp_replace(COALESCE(r->>'cpf', ''), '\D', '', 'g'), '');
        v_obs   := NULLIF(left(btrim(COALESCE(r->>'observacoes', '')), 2000), '');

        -- Conferência de cada campo.
        IF length(v_nome) < 2 THEN
            motivo := 'Nome vazio ou muito curto.';
        ELSIF v_email IS NOT NULL
              AND (length(v_email) > 254
                   OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'
                   OR public.fn_email_importado(v_email)) THEN
            motivo := 'E-mail inválido.';
        ELSIF v_tel IS NOT NULL AND length(v_tel) NOT IN (10, 11) THEN
            motivo := 'Telefone inválido: use DDD e número.';
        ELSIF v_cpf IS NOT NULL AND NOT public.fn_cpf_valido(v_cpf) THEN
            motivo := 'CPF inválido.';
        ELSIF v_email IS NULL AND v_tel IS NULL THEN
            motivo := 'Informe telefone ou e-mail.';
        END IF;
        IF motivo IS NOT NULL THEN
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Já é cliente da clínica (inclusive uma linha anterior desta planilha).
        SELECT p.id INTO v_id
          FROM public.clinica_clientes cc
          JOIN public.perfis p ON p.id = cc.cliente_id
         WHERE cc.clinica_id = p_clinica
           AND ((v_email IS NOT NULL AND lower(btrim(p.email)) = v_email)
                OR (v_tel IS NOT NULL
                    AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_tel, '55' || v_tel))
                OR (v_cpf IS NOT NULL AND regexp_replace(COALESCE(p.cpf, ''), '\D', '', 'g') = v_cpf))
         LIMIT 1;
        IF v_id IS NOT NULL THEN
            resultado := 'ja_cliente';
            cliente_id := v_id;
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Conta de outra clínica: só por e-mail ou telefone exatos (como a busca).
        SELECT p.id, p.tipo, count(*) OVER () INTO v_id, v_tipo, v_qtd
          FROM public.perfis p
         WHERE (v_email IS NOT NULL AND lower(btrim(p.email)) = v_email)
            OR (v_tel IS NOT NULL
                AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_tel, '55' || v_tel))
         LIMIT 1;
        IF v_id IS NOT NULL THEN
            IF v_qtd > 1 OR v_tipo <> 'cliente' THEN
                motivo := 'E-mail ou telefone já usado por outra conta. Cadastre pela busca de clientes.';
            ELSE
                BEGIN
                    PERFORM public.solicitar_vinculo_cliente(p_clinica, v_id);
                    resultado := 'pedido_enviado';
                EXCEPTION WHEN OTHERS THEN
                    motivo := SQLERRM;
                END;
            END IF;
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Cliente nova. Senha aleatória: ela entra pelo "Esqueci a senha".
        BEGIN
            v_id := public.cadastrar_cliente_clinica(
                p_clinica,
                COALESCE(v_email, 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid'),
                gen_random_uuid()::text || gen_random_uuid()::text,
                v_nome, v_tel, NULL, v_obs);
            IF v_cpf IS NOT NULL THEN
                UPDATE public.perfis SET cpf = v_cpf WHERE id = v_id;
            END IF;
            resultado := 'criado';
            cliente_id := v_id;
        EXCEPTION WHEN OTHERS THEN
            motivo := SQLERRM;
        END;
        RETURN NEXT;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.importar_clientes(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_clientes(UUID, JSONB) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(current_setting('lembre.importando_clientes', true), '') <> 'on' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_cliente',
                'clinicaId', NEW.clinica_id,
                'clienteId', NEW.cliente_id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_cliente: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_cliente() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_boas_vindas_cliente ON public.clinica_clientes;
CREATE TRIGGER trg_email_boas_vindas_cliente
    AFTER INSERT ON public.clinica_clientes
    FOR EACH ROW
    WHEN (NEW.origem IN ('cadastro_clinica', 'convite'))
    EXECUTE FUNCTION public.fn_email_boas_vindas_cliente();

-- ----------------------------------------------------------------------------
-- Boas-vindas ao Lembrê: trg_email_boas_vindas_conta em auth.users, para a
-- cliente que criou a conta sozinha pelo app. Fala do sistema (conhecer as
-- clínicas, fazer o primeiro agendamento), não de uma clínica.
--
-- Só conta criada pelo servidor de Auth (signUp, login com Google), que grava
-- como supabase_auth_admin. As contas que a clínica cria, a do dono no
-- cadastro de clínica e as importadas nascem no banco por
-- fn_criar_usuario_auth, chamada pelas RPCs, e não entram aqui.
-- Sai quando o e-mail está confirmado: na hora, enquanto a confirmação não é
-- obrigatória; depois, quando ela clica no link.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF session_user = 'supabase_auth_admin'
       AND NEW.email_confirmed_at IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_conta',
                'usuarioId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_conta: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_conta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_boas_vindas_conta ON auth.users;
CREATE TRIGGER trg_email_boas_vindas_conta
    AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_boas_vindas_conta();
