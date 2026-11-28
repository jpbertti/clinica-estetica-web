-- ============================================================================
-- Segurança: brechas deixadas para depois na auditoria
-- ----------------------------------------------------------------------------
-- G: a autoedição travava comissão, status e observações internas só para
--    tipo cliente/profissional. Quem tem tipo global 'admin' (o tipo não muda
--    quando a pessoa é rebaixada numa clínica) mudava a própria comissão e se
--    reativava. Agora vale para qualquer tipo: isso só muda por outra pessoa
--    da clínica (admin) ou pelo super admin.
-- A: clinicas.cpf_cnpj e produtos.preco_custo/comissao_percentual ficavam
--    legíveis para visitante sem login e para qualquer cliente logado.
--    - clinicas: SELECT por coluna, sem cpf_cnpj (só as Edge Functions, com a
--      service role, usam o documento para a cobrança).
--    - produtos: só a equipe da clínica lê a tabela; o cliente vê as próprias
--      compras pela RPC minhas_compras_produtos (sem custo nem comissão).
-- Teste: supabase/tests/seguranca_brechas_perfil_dados_anon.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- G. Autoedição do perfil (corpo de 20261127000800; muda só a condição)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.tipo := 'cliente';
        NEW.ativo := true;
        NEW.observacoes_internas := NULL;
        NEW.comissao_produtos_percentual := 0;
        NEW.comissao_agendamentos_percentual := 0;
        RETURN NEW;
    END IF;

    NEW.id   := OLD.id;
    NEW.tipo := OLD.tipo;

    -- Ninguém mexe na própria comissão, status ou nas observações internas da
    -- clínica, seja qual for o tipo global.
    IF OLD.id = auth.uid() THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION 'Este telefone já está em uso em outra conta.' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- A1. clinicas: leitura pública sem o CPF/CNPJ
-- ----------------------------------------------------------------------------
REVOKE SELECT ON public.clinicas FROM anon, authenticated;
GRANT SELECT (id, nome_comercial, slug, endereco, cidade, uf, telefone, whatsapp,
              email_contato, descricao, logo_url, capa_url, ativo, criado_em, atualizado_em)
    ON public.clinicas TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- A2. produtos: só a equipe da clínica
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Prod: público vê ativos" ON public.produtos;
DROP POLICY IF EXISTS "Prod: equipe vê" ON public.produtos;
CREATE POLICY "Prod: equipe vê" ON public.produtos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
REVOKE ALL ON public.produtos FROM anon;

-- Compras do próprio cliente, com o nome do produto e de quem vendeu.
CREATE OR REPLACE FUNCTION public.minhas_compras_produtos()
RETURNS TABLE (
    id                 UUID,
    clinica_id         UUID,
    produto_id         UUID,
    produto_nome       TEXT,
    produto_imagem_url TEXT,
    quantidade         INT,
    valor_unitario     NUMERIC,
    valor_total        NUMERIC,
    forma_pagamento    TEXT,
    parcelas           INT,
    criado_em          TIMESTAMPTZ,
    profissional_id    UUID,
    profissional_nome  TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT v.id, v.clinica_id, v.produto_id, p.nome, p.imagem_url,
           v.quantidade, v.valor_unitario, v.valor_total, v.forma_pagamento, v.parcelas,
           v.criado_em, v.profissional_id, pf.nome_completo
      FROM public.vendas_produtos v
      JOIN public.produtos p ON p.id = v.produto_id
      LEFT JOIN public.perfis pf ON pf.id = v.profissional_id
     WHERE auth.uid() IS NOT NULL
       AND v.cliente_id = auth.uid()
     ORDER BY v.criado_em DESC;
$$;
REVOKE ALL ON FUNCTION public.minhas_compras_produtos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_compras_produtos() TO authenticated, service_role;
