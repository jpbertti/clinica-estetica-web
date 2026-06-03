-- 0016_permissoes_enforce.sql
-- Enforce das permissões do profissional NO BACKEND (RLS), além do gating de frontend.
-- Usa profissional_clinicas.permissoes (0015). Admin da clínica e super_admin SEMPRE passam.
--
-- IMPORTANTE (não quebra o que já existe):
--  - Pagamento de atendimento pelo profissional continua: ele LÊ o caixa aberto
--    (SELECT em caixas segue por membro) e os lançamentos em `contas` são feitos por
--    triggers SECURITY DEFINER (ignoram RLS). Só ABRIR/FECHAR/SANGRIA exige a flag.
--  - 'clientes' permanece com gating de frontend (perfis tem RLS ampla + criação via RPC).

-- ---------------------------------------------------------------------------
-- Helper: tem a permissão? (admin/super sempre true)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas
        WHERE profissional_id = auth.uid()
          AND clinica_id = p_clinica
          AND ativo = true
          AND COALESCE((permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ---------------------------------------------------------------------------
-- CAIXAS: ler = membro (mantém pagamento de atendimento); abrir/fechar/sangria = flag
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Caixa: membro gerencia" ON public.caixas;
DROP POLICY IF EXISTS "Caixa: membro lê" ON public.caixas;
DROP POLICY IF EXISTS "Caixa: permissao insere" ON public.caixas;
DROP POLICY IF EXISTS "Caixa: permissao atualiza" ON public.caixas;
DROP POLICY IF EXISTS "Caixa: permissao exclui" ON public.caixas;

CREATE POLICY "Caixa: membro lê" ON public.caixas
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Caixa: permissao insere" ON public.caixas
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));
CREATE POLICY "Caixa: permissao atualiza" ON public.caixas
    FOR UPDATE TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'))
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));
CREATE POLICY "Caixa: permissao exclui" ON public.caixas
    FOR DELETE TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'));

-- ---------------------------------------------------------------------------
-- CONTAS: leitura para quem tem 'caixa' (além de admin/super/dono); gestão
-- (sangria/entrada manual) exige 'caixa'. Lançamentos automáticos são via trigger.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Conta: admin da clínica lê" ON public.contas;
DROP POLICY IF EXISTS "Conta: admin da clínica gerencia" ON public.contas;
DROP POLICY IF EXISTS "Conta: leitura" ON public.contas;
DROP POLICY IF EXISTS "Conta: gerencia" ON public.contas;

CREATE POLICY "Conta: leitura" ON public.contas
    FOR SELECT TO authenticated
    USING (
        public.is_clinic_admin(clinica_id)
        OR public.is_super_admin()
        OR auth.uid() = profissional_id
        OR public.has_permissao(clinica_id, 'caixa')
    );
CREATE POLICY "Conta: gerencia" ON public.contas
    FOR ALL TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'))
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));

-- ---------------------------------------------------------------------------
-- VENDAS DE PRODUTO: inserir exige 'vender_produtos'
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Venda: membro insere" ON public.vendas_produtos;
DROP POLICY IF EXISTS "Venda: permissao insere" ON public.vendas_produtos;
CREATE POLICY "Venda: permissao insere" ON public.vendas_produtos
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'vender_produtos'));

-- ---------------------------------------------------------------------------
-- LISTA DE ESPERA: gestão pela equipe exige 'lista_espera' (cliente vê/cria o próprio)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "ListaEspera: ver" ON public.lista_espera;
CREATE POLICY "ListaEspera: ver" ON public.lista_espera
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera') OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: criar" ON public.lista_espera;
CREATE POLICY "ListaEspera: criar" ON public.lista_espera
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'lista_espera') OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: atualizar" ON public.lista_espera;
CREATE POLICY "ListaEspera: atualizar" ON public.lista_espera
    FOR UPDATE TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera'))
    WITH CHECK (public.has_permissao(clinica_id, 'lista_espera'));
DROP POLICY IF EXISTS "ListaEspera: excluir" ON public.lista_espera;
CREATE POLICY "ListaEspera: excluir" ON public.lista_espera
    FOR DELETE TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera'));
