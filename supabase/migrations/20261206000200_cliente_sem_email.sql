-- Cadastro manual de cliente sem e-mail (decisão de 06/12/2026).
-- Muita cliente só passa o telefone. Sem e-mail, a conta nasce com o mesmo
-- e-mail interno da importação por planilha (sem-email.<id>@importado.invalid),
-- que o app esconde; a equipe põe o e-mail real depois na ficha
-- (definir_email_cliente).
CREATE OR REPLACE FUNCTION public.cadastrar_cliente_clinica(
    p_clinica     UUID,
    p_email       TEXT,
    p_password    TEXT,
    p_nome        TEXT,
    p_telefone    TEXT DEFAULT NULL,
    p_avatar_url  TEXT DEFAULT NULL,
    p_observacoes TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id    UUID;
    v_email TEXT := NULLIF(btrim(COALESCE(p_email, '')), '');
BEGIN
    IF v_email IS NULL THEN
        v_email := 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid';
    END IF;

    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        v_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, p_observacoes, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
