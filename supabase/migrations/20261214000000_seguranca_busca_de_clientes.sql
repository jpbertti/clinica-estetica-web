-- ============================================================================
-- Auditoria 12/12, V2: a busca de clientes não serve para varrer a base
-- ----------------------------------------------------------------------------
-- Antes, qualquer membro de clínica (e qualquer pessoa cria uma clínica de
-- graça) recebia o nome completo de qualquer cliente ao buscar um telefone ou
-- e-mail exato, sem limite. Agora:
-- 1. Quem não é cliente da clínica vem só com o nome abreviado ("Mariana V."),
--    sem e-mail, telefone, foto nem data de cadastro. O id continua vindo, para
--    o botão "pedir vínculo".
-- 2. Busca por e-mail ou telefone exatos (a única que acha gente de fora) tem
--    limite de 60 por clínica por hora. A que só acha cliente da própria
--    clínica não conta. Passado o limite, as clientes da clínica continuam
--    aparecendo e as de fora não; se não sobrar nenhuma, a busca é recusada.
-- 3. As buscas que contam ficam registradas (clínica, quem buscou, se achou
--    alguém de fora), por 30 dias. O termo buscado não é guardado.
-- O super admin não tem limite nem abreviação.
--
-- Teste: supabase/tests/seguranca_v2_busca_clientes.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('busca_clientes.sem_permissao', 'Sem permissão para buscar clientes desta clínica.'),
    ('busca_clientes.limite', 'Muitas buscas por e-mail ou telefone na última hora. Tente de novo mais tarde ou busque pelo nome.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- "Mariana Vasconcelos" vira "Mariana V."; um nome só fica como está.
CREATE OR REPLACE FUNCTION public.fn_nome_abreviado(p_nome TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
             WHEN p_nome IS NULL OR btrim(p_nome) = '' THEN NULL
             WHEN array_length(partes, 1) = 1 THEN initcap(partes[1])
             ELSE initcap(partes[1]) || ' ' || upper(left(partes[array_length(partes, 1)], 1)) || '.'
           END
      FROM (SELECT regexp_split_to_array(btrim(p_nome), '\s+') AS partes) x;
$$;
GRANT EXECUTE ON FUNCTION public.fn_nome_abreviado(TEXT) TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.busca_clientes_registro (
    id             BIGSERIAL PRIMARY KEY,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    usuario_id     UUID NOT NULL,
    achou_de_fora  BOOLEAN NOT NULL,
    criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_busca_clientes_registro_clinica
    ON public.busca_clientes_registro(clinica_id, criado_em DESC);
ALTER TABLE public.busca_clientes_registro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.busca_clientes_registro FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.busca_clientes_registro_id_seq FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.busca_clientes_registro TO service_role;

-- Corpo de 20261204000000, com abreviação e limite. VOLATILE: grava o registro.
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ, vinculado BOOLEAN)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo    TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos  TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super    BOOLEAN := public.is_super_admin();
    v_por_contato BOOLEAN;
    v_de_fora  BOOLEAN := false;
    v_meu      BOOLEAN := false;
    v_usadas   INT;
    v_mostra_fora BOOLEAN := true;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION '%', public.msg('busca_clientes.sem_permissao') USING ERRCODE = '42501';
    END IF;

    -- Só e-mail ou telefone exatos acham gente de fora; é isso que conta.
    v_por_contato := NOT v_super AND (
        (v_termo IS NOT NULL AND position('@' IN v_termo) > 0)
        OR length(v_digitos) >= 10);

    IF v_por_contato THEN
        SELECT bool_or(NOT x.vinculo), bool_or(x.vinculo)
          INTO v_de_fora, v_meu
          FROM (
              SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo
                FROM public.perfis p
               WHERE p.tipo = 'cliente' AND p.ativo
                 AND ((v_termo IS NOT NULL AND lower(p.email) = lower(v_termo))
                      OR (length(v_digitos) >= 10
                          AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)))
          ) x;
        v_de_fora := COALESCE(v_de_fora, false);
        v_meu := COALESCE(v_meu, false);

        -- Achar só cliente da própria clínica não conta.
        IF v_de_fora OR NOT v_meu THEN
            PERFORM pg_advisory_xact_lock(hashtextextended('busca_clientes:' || p_clinica::text, 0));
            SELECT count(*) INTO v_usadas
              FROM public.busca_clientes_registro r
             WHERE r.clinica_id = p_clinica AND r.criado_em > now() - interval '1 hour';
            IF v_usadas >= 60 THEN
                v_mostra_fora := false;
                -- Sem nenhuma cliente da clínica no resultado, recusa com o aviso.
                IF NOT EXISTS (
                    SELECT 1 FROM public.perfis p
                     WHERE p.tipo = 'cliente' AND p.ativo
                       AND public.fn_cliente_da_clinica(p_clinica, p.id)
                       AND (p.nome_completo ILIKE '%' || v_termo || '%'
                            OR p.email ILIKE '%' || v_termo || '%'
                            OR (length(v_digitos) >= 3
                                AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%'))
                ) THEN
                    RAISE EXCEPTION '%', public.msg('busca_clientes.limite') USING ERRCODE = 'P0001';
                END IF;
            ELSE
                INSERT INTO public.busca_clientes_registro (clinica_id, usuario_id, achou_de_fora)
                VALUES (p_clinica, auth.uid(), v_de_fora);
                DELETE FROM public.busca_clientes_registro r
                 WHERE r.clinica_id = p_clinica AND r.criado_em < now() - interval '30 days';
            END IF;
        END IF;
    END IF;

    RETURN QUERY
    SELECT p.id,
           CASE WHEN m.vinculo OR v_super THEN p.nome_completo
                ELSE public.fn_nome_abreviado(p.nome_completo) END,
           CASE WHEN m.vinculo OR v_super THEN p.email END,
           CASE WHEN m.vinculo OR v_super THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           CASE WHEN m.vinculo OR v_super THEN p.criado_em END,
           m.vinculo
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR (v_mostra_fora AND (m.por_email OR m.por_telefone))
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;
