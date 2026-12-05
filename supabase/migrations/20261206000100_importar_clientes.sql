-- ============================================================================
-- Fase 5, item 5.4: importar clientes por planilha
-- ----------------------------------------------------------------------------
-- importar_clientes(clínica, linhas): o admin manda até 50 linhas por vez (a
-- tela divide a planilha) e recebe o resultado de cada uma:
--   criado          cliente nova, já vinculada à clínica
--   ja_cliente      já era cliente da clínica (mesmo e-mail, telefone ou CPF)
--   pedido_enviado  já tem conta no app por outra clínica (mesmo e-mail ou
--                   telefone): recebe o pedido de vínculo, como no cadastro
--                   manual, e a clínica não vê o id dela
--   erro            com o motivo
-- O banco confere tudo de novo (não confia na tela). Sem e-mail, a cliente é
-- criada com um e-mail interno (sem-email.<id>@importado.invalid): não recebe
-- nada e não entra no app até a clínica pôr o e-mail real com
-- definir_email_cliente (decisão de 06/12).
-- Teste: supabase/tests/importar_clientes.sql
-- ============================================================================

-- E-mail interno de cliente importada sem e-mail.
CREATE OR REPLACE FUNCTION public.fn_email_importado(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT COALESCE(lower(btrim(p_email)) LIKE '%@importado.invalid', false);
$$;

-- CPF com dígitos verificadores certos (igual a isValidCpf em src/utils/format.ts).
CREATE OR REPLACE FUNCTION public.fn_cpf_valido(p_cpf TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    d TEXT := regexp_replace(COALESCE(p_cpf, ''), '\D', '', 'g');
    s INT;
    r INT;
BEGIN
    IF length(d) <> 11 OR d = repeat(substr(d, 1, 1), 11) THEN
        RETURN false;
    END IF;
    s := 0;
    FOR i IN 1..9 LOOP
        s := s + substr(d, i, 1)::int * (11 - i);
    END LOOP;
    r := (s * 10) % 11;
    IF r = 10 THEN r := 0; END IF;
    IF r <> substr(d, 10, 1)::int THEN
        RETURN false;
    END IF;
    s := 0;
    FOR i IN 1..10 LOOP
        s := s + substr(d, i, 1)::int * (12 - i);
    END LOOP;
    r := (s * 10) % 11;
    IF r = 10 THEN r := 0; END IF;
    RETURN r = substr(d, 11, 1)::int;
END;
$$;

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
        RAISE EXCEPTION 'Só o administrador da clínica importa clientes.' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_linhas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_linhas) > 50 THEN
        RAISE EXCEPTION 'Envie até 50 linhas por vez.' USING ERRCODE = '22023';
    END IF;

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

-- A clínica põe o e-mail real de quem foi importada sem e-mail. Só troca o
-- interno: e-mail de verdade só a própria cliente muda.
CREATE OR REPLACE FUNCTION public.definir_email_cliente(p_clinica UUID, p_cliente UUID, p_email TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão nesta clínica.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                    WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Cliente não encontrado nesta clínica.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.perfis
                    WHERE id = p_cliente AND public.fn_email_importado(email)) THEN
        RAISE EXCEPTION 'Este cliente já tem e-mail. Só ele mesmo pode trocar.' USING ERRCODE = '22023';
    END IF;
    IF length(v_email) > 254 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'
       OR public.fn_email_importado(v_email) THEN
        RAISE EXCEPTION 'E-mail inválido.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.' USING ERRCODE = '23505';
    END IF;

    UPDATE auth.users SET email = v_email, updated_at = now() WHERE id = p_cliente;
    UPDATE auth.identities
       SET identity_data = identity_data || jsonb_build_object('email', v_email),
           provider_id = v_email,
           updated_at = now()
     WHERE user_id = p_cliente AND provider = 'email';
    UPDATE public.perfis SET email = v_email WHERE id = p_cliente;
END;
$$;
REVOKE ALL ON FUNCTION public.definir_email_cliente(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_email_cliente(UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_email_importado(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_email_importado(TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.fn_cpf_valido(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cpf_valido(TEXT) TO authenticated, service_role;
