-- ============================================================================
-- Segurança C01: vínculo fabricado dava poder sobre o perfil de outra clínica
-- ----------------------------------------------------------------------------
-- Qualquer pessoa cria uma clínica pelo register_clinic_owner. Como admin dela,
-- podia:
--   * inserir em profissional_clinicas um vínculo para um usuário existente de
--     outra clínica (até com papel 'parceiro' e ativo = false, que não passa
--     pelos gatilhos de limite de plano nem de tipo); ou
--   * agendar um cliente qualquer.
-- Qualquer um dos dois satisfazia a policy "Perfis: admin atualiza membros e
-- clientes", e o fn_guard_perfil só travava id e tipo. Resultado: o admin
-- editava o perfil global da vítima (ativo, comissão, telefone, e-mail, CPF).
--
-- Correção:
-- 1. Vínculo novo em profissional_clinicas só pelo servidor (register_user_as_admin,
--    register_clinic_owner) ou pelo super admin. No UPDATE vindo do app, a pessoa
--    e a clínica do vínculo ficam travadas (o admin continua mudando papel,
--    permissões e ativo).
-- 2. O admin só edita o perfil de quem tem vínculo ATIVO com a clínica dele.
--    Agendamento deixa de dar esse poder (o app não edita perfil de cliente).
-- 3. E-mail e CPF são da própria pessoa: ninguém além dela e do super admin muda.
-- Testes: supabase/tests/seguranca_c01_vinculo.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. profissional_clinicas: sem vínculo criado pelo app
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_profissional_clinicas()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'Para incluir alguém na equipe, use o cadastro de profissional.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    NEW.profissional_id := OLD.profissional_id;
    NEW.clinica_id      := OLD.clinica_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_profissional_clinicas ON public.profissional_clinicas;
CREATE TRIGGER trg_aa_guard_profissional_clinicas
    BEFORE INSERT OR UPDATE ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_profissional_clinicas();

-- ----------------------------------------------------------------------------
-- 2. perfis: admin edita só membro ativo da própria clínica
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Perfis: admin atualiza membros e clientes" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: admin atualiza membros da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin atualiza membros da clínica" ON public.perfis
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND pc.ativo
              AND public.is_clinic_admin(pc.clinica_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND pc.ativo
              AND public.is_clinic_admin(pc.clinica_id)
        )
    );

-- ----------------------------------------------------------------------------
-- 3. fn_guard_perfil: e-mail e CPF só pela própria pessoa
--    (mesmo corpo de 20261120000000_fase1_blindar.sql, mais o bloco novo)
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- Editando o perfil de outra pessoa (admin da clínica): e-mail e CPF são
    -- dados de identidade da pessoa, valem em todas as clínicas.
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.email := OLD.email;
        NEW.cpf   := OLD.cpf;
    END IF;
    RETURN NEW;
END;
$$;
