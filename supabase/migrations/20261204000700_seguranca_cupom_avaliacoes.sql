-- ============================================================================
-- Fase 2, itens 2.12 (Avaliação geral, H10) e 2.13 (H11)
-- ----------------------------------------------------------------------------
-- 2.12: validar_cupom era aberta a anônimos, sem limite e com um motivo para
--       cada caso (não existe, inativo, expirado, esgotado). Dava para testar
--       códigos à vontade e saber quais existem.
--       Agora: só com login, no máximo 10 tentativas a cada 15 minutos por
--       pessoa e resposta genérica ('invalido') para o código que não serve.
--       'plano' e 'ciclo' continuam: só aparecem para um código válido, e a
--       tela usa para dizer onde ele vale.
-- 2.13: get_clinic_reviews (pública) devolvia o nome completo de quem avaliou
--       e aceitava qualquer limite. Agora devolve "Maria S." e no máximo 50.
--
-- Teste: supabase/tests/seguranca_cupom_avaliacoes.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 2.12 Cupom
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cupom_tentativas (
    id         BIGSERIAL PRIMARY KEY,
    usuario_id UUID NOT NULL,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cupom_tentativas_usuario
    ON public.cupom_tentativas(usuario_id, criado_em DESC);
ALTER TABLE public.cupom_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cupom_tentativas FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cupom_tentativas_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text, p_plano_id uuid DEFAULT NULL, p_ciclo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c       RECORD;
    v_uid   UUID := auth.uid();
    v_tent  INT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'sem_login');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('cupom:' || v_uid::text, 0));
    SELECT count(*) INTO v_tent
      FROM public.cupom_tentativas t
     WHERE t.usuario_id = v_uid AND t.criado_em > now() - interval '15 minutes';
    IF v_tent >= 10 THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'muitas_tentativas');
    END IF;
    INSERT INTO public.cupom_tentativas (usuario_id) VALUES (v_uid);
    -- Limpeza do que já não conta.
    DELETE FROM public.cupom_tentativas t
     WHERE t.usuario_id = v_uid AND t.criado_em < now() - interval '1 day';

    SELECT * INTO c FROM public.cupons cu WHERE upper(cu.codigo) = upper(btrim(p_codigo)) LIMIT 1;
    IF NOT FOUND
       OR NOT c.ativo
       OR (c.validade IS NOT NULL AND c.validade < current_date)
       OR (c.max_usos IS NOT NULL AND c.usos >= c.max_usos) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'invalido');
    END IF;
    IF p_plano_id IS NOT NULL AND c.planos_ids IS NOT NULL AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF p_ciclo IS NOT NULL AND c.ciclos IS NOT NULL AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor,
                              'duracao', c.duracao_cobrancas);
END;
$$;
REVOKE ALL ON FUNCTION public.validar_cupom(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2.13 Avaliações públicas
-- ----------------------------------------------------------------------------
-- "Maria Silva Souza" → "Maria S."; "Maria" → "Maria".
CREATE OR REPLACE FUNCTION public.fn_nome_abreviado(p_nome TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    WITH n AS (SELECT regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g') AS v)
    SELECT CASE
        WHEN v = '' THEN NULL
        WHEN position(' ' IN v) = 0 THEN v
        ELSE split_part(v, ' ', 1) || ' ' || upper(left(regexp_replace(v, '^.* ', ''), 1)) || '.'
    END
    FROM n;
$$;

CREATE OR REPLACE FUNCTION public.get_clinic_reviews(
    p_clinica UUID,
    p_limit   INT DEFAULT 50
) RETURNS TABLE (
    id               UUID,
    nota             INT,
    comentario       TEXT,
    tags             JSONB,
    criado_em        TIMESTAMPTZ,
    cliente_nome     TEXT,
    cliente_avatar   TEXT,
    servico_nome     TEXT,
    profissional_nome TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        a.id, a.nota, a.comentario, a.tags, a.criado_em,
        public.fn_nome_abreviado(c.nome_completo), c.avatar_url,
        s.nome, p.nome_completo
    FROM public.avaliacoes a
    LEFT JOIN public.perfis       c  ON c.id  = a.cliente_id
    LEFT JOIN public.agendamentos ag ON ag.id = a.agendamento_id
    LEFT JOIN public.servicos     s  ON s.id  = ag.servico_id
    LEFT JOIN public.perfis       p  ON p.id  = a.profissional_id
    WHERE a.clinica_id = p_clinica
    ORDER BY a.criado_em DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 0), 50);
$$;
GRANT EXECUTE ON FUNCTION public.get_clinic_reviews(UUID, INT) TO anon, authenticated;
