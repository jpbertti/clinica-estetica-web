-- Observações da clínica sobre a cliente (decisão de 07/12/2026).
-- Antes, o cadastro e a importação gravavam em perfis.observacoes_internas:
-- a equipe não lia (perfis_dados_internos só abre o perfil de profissional),
-- a própria cliente lia (p.id = auth.uid()) e, como o perfil é um só, a
-- anotação de uma clínica valia para todas. Agora cada clínica tem a sua, numa
-- tabela que só a equipe dela lê. Não fica em clinica_clientes porque a
-- cliente lê o próprio vínculo.

CREATE TABLE IF NOT EXISTS public.clinica_cliente_notas (
    clinica_id     UUID NOT NULL,
    cliente_id     UUID NOT NULL,
    observacoes    TEXT NOT NULL CHECK (char_length(observacoes) <= 5000),
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    PRIMARY KEY (clinica_id, cliente_id),
    FOREIGN KEY (clinica_id, cliente_id)
        REFERENCES public.clinica_clientes(clinica_id, cliente_id) ON DELETE CASCADE
);

ALTER TABLE public.clinica_cliente_notas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_cliente_notas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_cliente_notas TO authenticated;
GRANT ALL ON public.clinica_cliente_notas TO service_role;

-- Só a equipe da clínica lê. A cliente não: são anotações internas.
DROP POLICY IF EXISTS "Notas da cliente: equipe da clínica lê" ON public.clinica_cliente_notas;
CREATE POLICY "Notas da cliente: equipe da clínica lê" ON public.clinica_cliente_notas
    FOR SELECT TO authenticated USING (
        public.is_clinic_member(clinica_id) OR public.is_super_admin()
    );

-- Grava (ou apaga, com texto vazio) a observação da clínica sobre a cliente.
CREATE OR REPLACE FUNCTION public.salvar_observacoes_cliente(
    p_clinica UUID,
    p_cliente UUID,
    p_texto   TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_texto TEXT := NULLIF(btrim(COALESCE(p_texto, '')), '');
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                    WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'cliente_nao_vinculada' USING ERRCODE = '42501';
    END IF;
    IF char_length(COALESCE(v_texto, '')) > 5000 THEN
        RAISE EXCEPTION 'texto_longo' USING ERRCODE = '22001';
    END IF;

    IF v_texto IS NULL THEN
        DELETE FROM public.clinica_cliente_notas
         WHERE clinica_id = p_clinica AND cliente_id = p_cliente;
        RETURN;
    END IF;

    INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes, atualizado_em, atualizado_por)
    VALUES (p_clinica, p_cliente, v_texto, now(), auth.uid())
    ON CONFLICT (clinica_id, cliente_id) DO UPDATE
       SET observacoes = EXCLUDED.observacoes,
           atualizado_em = EXCLUDED.atualizado_em,
           atualizado_por = EXCLUDED.atualizado_por;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_observacoes_cliente(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_observacoes_cliente(UUID, UUID, TEXT) TO authenticated, service_role;

-- Cadastro manual e importação: a observação vai para a clínica que cadastrou,
-- não para o perfil.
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
    v_obs   TEXT := NULLIF(left(btrim(COALESCE(p_observacoes, '')), 5000), '');
BEGIN
    IF v_email IS NULL THEN
        v_email := 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid';
    END IF;

    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        v_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, NULL, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    IF v_obs IS NOT NULL THEN
        INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes, atualizado_por)
        VALUES (p_clinica, v_id, v_obs, auth.uid())
        ON CONFLICT (clinica_id, cliente_id) DO UPDATE SET observacoes = EXCLUDED.observacoes;
    END IF;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- O que já existe: a observação da cliente vai para a clínica que a cadastrou.
-- Sem esse vínculo, só quando ela é de uma clínica só (não dá para saber de
-- qual clínica é a anotação). O perfil é limpo só onde a nota foi copiada.
WITH destino AS (
    SELECT cc.clinica_id, p.id AS cliente_id, left(btrim(p.observacoes_internas), 5000) AS texto
      FROM public.perfis p
      JOIN public.clinica_clientes cc ON cc.cliente_id = p.id
     WHERE p.tipo = 'cliente'
       AND NULLIF(btrim(COALESCE(p.observacoes_internas, '')), '') IS NOT NULL
       AND (cc.origem = 'cadastro_clinica'
            OR (NOT EXISTS (SELECT 1 FROM public.clinica_clientes x
                             WHERE x.cliente_id = p.id AND x.origem = 'cadastro_clinica')
                AND (SELECT count(*) FROM public.clinica_clientes x WHERE x.cliente_id = p.id) = 1))
)
INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes)
SELECT clinica_id, cliente_id, texto FROM destino
ON CONFLICT (clinica_id, cliente_id) DO NOTHING;

UPDATE public.perfis p
   SET observacoes_internas = NULL
 WHERE p.tipo = 'cliente'
   AND p.observacoes_internas IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.clinica_cliente_notas n WHERE n.cliente_id = p.id);
