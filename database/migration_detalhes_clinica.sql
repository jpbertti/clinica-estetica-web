-- ============================================================================
-- MIGRAÇÃO — Detalhes da clínica (aba "Detalhes" + Profissionais + Avaliações)
-- ----------------------------------------------------------------------------
-- IDEMPOTENTE. Rode no SQL Editor do Supabase. NÃO apaga dados.
--   1. Novas colunas em configuracoes_clinica:
--        sobre            TEXT
--        comodidades      JSONB  {"wifi":bool,"estacionamento":bool,
--                                 "acessibilidade":bool,"atendimento_crianca":bool}
--        formas_pagamento JSONB  {"pix":bool,"debito":bool,"credito":bool,"dinheiro":bool}
--        redes_sociais    JSONB  [{"rede":"instagram","handle":"sua.clinica"}, ...]
--   2. RPC get_clinic_reviews      — avaliações + nome/avatar do cliente (público)
--   3. RPC get_clinic_professionals — profissionais ativos da clínica (público)
-- ============================================================================

ALTER TABLE public.configuracoes_clinica
    ADD COLUMN IF NOT EXISTS sobre            TEXT,
    ADD COLUMN IF NOT EXISTS comodidades      JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS formas_pagamento JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS redes_sociais    JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ----------------------------------------------------------------------------
-- RPC: avaliações de uma clínica com nome/avatar do cliente.
-- SECURITY DEFINER porque perfis de clientes não são públicos via RLS, mas é
-- seguro expor nome + avatar + avaliação na vitrine pública da clínica.
-- ----------------------------------------------------------------------------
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
) SECURITY DEFINER SET search_path = public AS $$
    SELECT
        a.id, a.nota, a.comentario, a.tags, a.criado_em,
        c.nome_completo, c.avatar_url,
        s.nome, p.nome_completo
    FROM public.avaliacoes a
    LEFT JOIN public.perfis       c  ON c.id  = a.cliente_id
    LEFT JOIN public.agendamentos ag ON ag.id = a.agendamento_id
    LEFT JOIN public.servicos     s  ON s.id  = ag.servico_id
    LEFT JOIN public.perfis       p  ON p.id  = a.profissional_id
    WHERE a.clinica_id = p_clinica
    ORDER BY a.criado_em DESC
    LIMIT GREATEST(p_limit, 0);
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_clinic_reviews(UUID, INT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- RPC: profissionais ativos de uma clínica (papel 'profissional').
-- SECURITY DEFINER porque profissional_clinicas não é público via RLS.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_clinic_professionals(
    p_clinica UUID
) RETURNS TABLE (
    id          UUID,
    nome        TEXT,
    avatar_url  TEXT,
    cargo       TEXT
) SECURITY DEFINER SET search_path = public AS $$
    SELECT p.id, p.nome_completo, p.avatar_url, p.cargo
    FROM public.profissional_clinicas pc
    JOIN public.perfis p ON p.id = pc.profissional_id
    WHERE pc.clinica_id = p_clinica
      AND pc.ativo = true
      AND pc.papel = 'profissional'
      AND p.ativo = true
    ORDER BY p.nome_completo;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_clinic_professionals(UUID) TO anon, authenticated;
