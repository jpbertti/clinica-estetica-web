-- ============================================================================
-- CPF e data de nascimento entram uma vez só (24/12)
-- ----------------------------------------------------------------------------
-- A própria pessoa preenche o CPF e a data de nascimento quando estão vazios;
-- depois de gravados, pelo app eles não mudam mais (o perfil avisa antes de
-- salvar a data). A equipe já não mudava os de outra pessoa (20270109000000).
-- Quem corrige um erro é o suporte (super admin) ou o servidor: as funções
-- SECURITY DEFINER (anamnese, preencher_nascimento_cliente, importação,
-- exclusão de conta) não passam por esta regra, como antes.
--
-- fn_guard_perfil (versão de 20270109000000) com o bloco do CPF e da data
-- ampliado; o resto é igual.
-- ============================================================================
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

    -- Ninguém mexe pelo app no status da conta nem na comissão e nas
    -- observações do perfil: esses dados são do vínculo com cada clínica.
    NEW.ativo := OLD.ativo;
    NEW.observacoes_internas := OLD.observacoes_internas;
    NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
    NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;

    -- E-mail é do login: muda só pela troca confirmada em auth.users.
    -- CPF e data de nascimento de outra pessoa a equipe não altera; os da
    -- própria pessoa entram uma vez só (vazio -> preenchido) e depois ficam.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
        NEW.data_nascimento := OLD.data_nascimento;
    ELSE
        IF NULLIF(OLD.cpf, '') IS NOT NULL THEN
            NEW.cpf := OLD.cpf;
        END IF;
        IF OLD.data_nascimento IS NOT NULL THEN
            NEW.data_nascimento := OLD.data_nascimento;
        END IF;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;
