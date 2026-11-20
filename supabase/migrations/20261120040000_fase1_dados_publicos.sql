-- ============================================================================
-- Fase 1 — dados expostos (perfis, configurações da clínica, avaliações)
-- ----------------------------------------------------------------------------
-- 1. perfis: a policy "público vê profissionais ativos" deixava qualquer
--    visitante (anon) ler e-mail, telefone, CPF e comissão de toda a equipe de
--    todas as clínicas. "profissional vê clientes" deixava qualquer
--    profissional/admin de QUALQUER clínica ler todos os clientes da
--    plataforma.
--    • anon perde o acesso direto; vitrine usa perfis_publicos() (só nome,
--      foto, cargo).
--    • CPF, comissões e observações internas saem do SELECT do app (privilégio
--      por coluna); quem precisa lê via perfis_dados_internos() (o próprio,
--      super admin ou quem tem "caixa" numa clínica do profissional).
--    • cliente logado vê (nome/foto/e-mail/telefone) a equipe das clínicas
--      onde já tem agendamento, pacote ou lista de espera — mantém os embeds
--      profissional:profissional_id(...) das telas do cliente.
--    • busca de clientes da equipe: buscar_clientes() — clientes da clínica
--      por termo parcial; fora dela só por e-mail ou telefone exatos.
-- 2. configuracoes_clinica: taxas e desconto máximo saem da leitura pública;
--    membros leem via config_financeira().
-- 3. avaliacoes: leitura só de quem participa (cliente, profissional, equipe
--    da clínica); a vitrine continua em get_clinic_reviews(). Cliente só
--    avalia agendamento próprio da mesma clínica.
-- ============================================================================

-- ── 1. perfis ──────────────────────────────────────────────────────────────

-- Cliente tem vínculo com a clínica (agendamento, pacote ou lista de espera).
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL AND (
        EXISTS (SELECT 1 FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                 WHERE pc.clinica_id = p_clinica AND pc.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.lista_espera le
                 WHERE le.clinica_id = p_clinica AND le.cliente_id = COALESCE(p_cliente, auth.uid()))
    );
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- Profissional/admin pertence a alguma clínica onde quem chama é cliente.
CREATE OR REPLACE FUNCTION public.fn_equipe_do_meu_atendimento(p_prof UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
         WHERE pc.profissional_id = p_prof
           AND public.fn_cliente_da_clinica(pc.clinica_id)
    );
$$;
REVOKE ALL ON FUNCTION public.fn_equipe_do_meu_atendimento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_equipe_do_meu_atendimento(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Perfis: público vê profissionais ativos" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: profissional vê clientes" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: cliente vê a equipe das suas clínicas" ON public.perfis;
CREATE POLICY "Perfis: cliente vê a equipe das suas clínicas" ON public.perfis
    FOR SELECT TO authenticated
    USING (tipo IN ('profissional', 'admin') AND public.fn_equipe_do_meu_atendimento(id));

-- Colunas sensíveis fora do SELECT do app (INSERT/UPDATE continuam com a
-- guarda trg_aa_guard_perfil + RLS).
REVOKE ALL ON public.perfis FROM anon;
REVOKE SELECT ON public.perfis FROM authenticated;
-- anon fica sem nenhuma policy de leitura (zero linhas); o privilégio nas
-- colunas inofensivas só evita erro 42501 em embeds de telas públicas.
GRANT SELECT (id, nome_completo, tipo, cargo, avatar_url) ON public.perfis TO anon;
GRANT SELECT (id, nome_completo, email, telefone, tipo, cargo, avatar_url, ativo, criado_em)
    ON public.perfis TO authenticated;

-- Vitrine: equipe ativa de clínicas ativas, sem contato nem dados internos.
CREATE OR REPLACE FUNCTION public.perfis_publicos(p_ids UUID[])
RETURNS TABLE (id UUID, nome_completo TEXT, tipo TEXT, cargo TEXT, avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.nome_completo, p.tipo, p.cargo, p.avatar_url, p.ativo, p.criado_em
      FROM public.perfis p
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND p.tipo IN ('profissional', 'admin')
       AND p.ativo
       AND EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                     JOIN public.clinicas c ON c.id = pc.clinica_id
                    WHERE pc.profissional_id = p.id AND pc.ativo AND c.ativo)
     ORDER BY p.nome_completo
     LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.perfis_publicos(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.perfis_publicos(UUID[]) TO anon, authenticated, service_role;

-- Dados internos: o próprio, super admin, ou quem tem "caixa" (admin incluso)
-- numa clínica onde o perfil é da equipe. CPF só para o próprio/super admin.
CREATE OR REPLACE FUNCTION public.perfis_dados_internos(p_ids UUID[])
RETURNS TABLE (id UUID, cpf TEXT, comissao_produtos_percentual NUMERIC,
               comissao_agendamentos_percentual NUMERIC, observacoes_internas TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id,
           CASE WHEN p.id = auth.uid() OR public.is_super_admin() THEN p.cpf END,
           p.comissao_produtos_percentual,
           p.comissao_agendamentos_percentual,
           p.observacoes_internas
      FROM public.perfis p
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND auth.uid() IS NOT NULL
       AND (p.id = auth.uid()
            OR public.is_super_admin()
            OR EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                        WHERE pc.profissional_id = p.id
                          AND public.has_permissao(pc.clinica_id, 'caixa')));
$$;
REVOKE ALL ON FUNCTION public.perfis_dados_internos(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perfis_dados_internos(UUID[]) TO authenticated, service_role;

-- Busca de clientes pela equipe da clínica.
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.avatar_url, p.criado_em
      FROM public.perfis p
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (public.fn_cliente_da_clinica(p_clinica, p.id)
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo))
         OR (length(v_digitos) >= 10
             AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos))
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- ── 2. configuracoes_clinica ───────────────────────────────────────────────
REVOKE SELECT ON public.configuracoes_clinica FROM anon, authenticated;
GRANT SELECT (id, clinica_id, nome_comercial, endereco, cep, rua, numero, bairro, cidade, uf,
              sobre, comodidades, formas_pagamento, redes_sociais, telefone_fixo,
              telefone_fixo_ativo, whatsapp, email_contato, logo_url, descricao,
              atualizado_em, prazo_cancelamento_horas)
    ON public.configuracoes_clinica TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.config_financeira(p_clinica UUID)
RETURNS TABLE (taxa_debito NUMERIC, taxa_credito NUMERIC, taxa_credito_parcelado NUMERIC,
               taxa_pix NUMERIC, desconto_maximo_percentual NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.taxa_debito, c.taxa_credito, c.taxa_credito_parcelado, c.taxa_pix,
           c.desconto_maximo_percentual
      FROM public.configuracoes_clinica c
     WHERE c.clinica_id = p_clinica
       AND (public.is_clinic_member(p_clinica) OR public.is_super_admin());
$$;
REVOKE ALL ON FUNCTION public.config_financeira(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.config_financeira(UUID) TO authenticated, service_role;

-- ── 3. avaliacoes ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Av: público lê" ON public.avaliacoes;
DROP POLICY IF EXISTS "Av: participantes leem" ON public.avaliacoes;
CREATE POLICY "Av: participantes leem" ON public.avaliacoes
    FOR SELECT TO authenticated
    USING (cliente_id = auth.uid()
           OR profissional_id = auth.uid()
           OR public.is_clinic_member(clinica_id)
           OR public.is_super_admin());

-- Agendamento é do cliente e da mesma clínica.
CREATE OR REPLACE FUNCTION public.fn_avaliacao_valida(p_agendamento UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.agendamentos a
                    WHERE a.id = p_agendamento
                      AND a.cliente_id = auth.uid()
                      AND a.clinica_id = p_clinica);
$$;
REVOKE ALL ON FUNCTION public.fn_avaliacao_valida(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_avaliacao_valida(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Av: cliente cria" ON public.avaliacoes;
CREATE POLICY "Av: cliente cria" ON public.avaliacoes
    FOR INSERT TO authenticated
    WITH CHECK (cliente_id = auth.uid() AND public.fn_avaliacao_valida(agendamento_id, clinica_id));

DROP POLICY IF EXISTS "Av: cliente atualiza" ON public.avaliacoes;
CREATE POLICY "Av: cliente atualiza" ON public.avaliacoes
    FOR UPDATE TO authenticated
    USING (cliente_id = auth.uid())
    WITH CHECK (cliente_id = auth.uid() AND public.fn_avaliacao_valida(agendamento_id, clinica_id));

-- anon: sem policy de leitura (zero linhas); escrita fechada.
REVOKE INSERT, UPDATE, DELETE ON public.avaliacoes FROM anon;
