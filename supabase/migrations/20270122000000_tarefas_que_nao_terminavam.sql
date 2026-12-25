-- ============================================================================
-- Teste de uso real de dezembro: T-02 (pacote pela equipe) e T-06 (plano)
-- ----------------------------------------------------------------------------
-- T-02  Só a própria cliente podia criar o contrato do pacote. A equipe escolhia
--       o pacote no Novo agendamento e a gravação era recusada no fim. Agora a
--       equipe contrata por uma cliente vinculada; valor, sessões e comissão vêm
--       sempre do modelo, e o contrato nasce sem pagamento.
-- T-06  A profissional não lê assinaturas_clinicas (tem valores e cobrança), então
--       o app achava que a clínica dela não tinha plano. plano_da_clinica devolve
--       só o nome e os recursos, para quem é da equipe.
--
-- Teste: supabase/tests/tarefas_que_nao_terminavam.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('pacote.sem_permissao', 'Sem permissão para alterar este contrato.'),
    ('pacote.indisponivel', 'Pacote indisponível nesta clínica.'),
    ('pacote.profissional_nao_atende', 'Este profissional não atende nesta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ---------- T-02 ----------
DROP POLICY IF EXISTS "Pcontr: equipe contrata" ON public.pacotes_contratados;
CREATE POLICY "Pcontr: equipe contrata" ON public.pacotes_contratados
    FOR INSERT TO authenticated
    WITH CHECK (clinica_id IN (SELECT public.minhas_clinicas()));

CREATE OR REPLACE FUNCTION public.fn_guard_pacote_contratado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_tpl    RECORD;
    v_equipe BOOLEAN;
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- A equipe contratando por uma cliente (o vínculo dela é conferido em
    -- fn_guard_cliente_vinculado).
    v_equipe := TG_OP = 'INSERT'
            AND NEW.cliente_id IS DISTINCT FROM auth.uid()
            AND public.is_clinic_member(NEW.clinica_id);

    -- Quem tem caixa (inclui o admin) define valores; o pagamento, não.
    IF NOT v_equipe AND public.has_permissao(NEW.clinica_id, 'caixa') THEN
        IF TG_OP = 'INSERT' THEN
            NEW.pago     := false;
            NEW.pago_em  := NULL;
            NEW.caixa_id := NULL;
        END IF;
        RETURN NEW;
    END IF;

    -- Os demais (cliente ou membro sem caixa): só contratar para si, pelo modelo.
    IF TG_OP <> 'INSERT' OR NOT (v_equipe OR NEW.cliente_id IS NOT DISTINCT FROM auth.uid()) THEN
        RAISE EXCEPTION '%', public.msg('pacote.sem_permissao');
    END IF;

    SELECT clinica_id, ativo, valor_total, valor_promocional, data_inicio_promocao,
           data_fim_promocao, quantidade_sessoes, comissao_percentual
      INTO v_tpl
      FROM public.pacotes_templates WHERE id = NEW.template_id;
    IF NOT FOUND OR v_tpl.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_tpl.ativo THEN
        RAISE EXCEPTION '%', public.msg('pacote.indisponivel');
    END IF;
    IF v_equipe AND NEW.profissional_id IS NOT NULL
       AND NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('pacote.profissional_nao_atende');
    END IF;

    IF v_equipe THEN
        NEW.pagamento_escolha := 'clinica';
    END IF;
    NEW.valor_pago          := public.fn_promo_vigente(v_tpl.valor_total, v_tpl.valor_promocional,
                                                       v_tpl.data_inicio_promocao, v_tpl.data_fim_promocao);
    NEW.sessoes_totais      := v_tpl.quantidade_sessoes;
    NEW.sessoes_realizadas  := 0;
    NEW.status              := 'ativo';
    NEW.pago                := false;
    NEW.pago_em             := NULL;
    NEW.caixa_id            := NULL;
    NEW.forma_pagamento     := NULL;
    NEW.parcelas            := 1;
    NEW.comissao_percentual := COALESCE(v_tpl.comissao_percentual, 0);
    RETURN NEW;
END;
$$;

-- ---------- T-06 ----------
CREATE OR REPLACE FUNCTION public.plano_da_clinica(p_clinica UUID)
RETURNS TABLE (nome TEXT, recursos_codigos TEXT[])
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT pa.nome::TEXT, pa.recursos_codigos
      FROM public.assinaturas_clinicas ac
      JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
     WHERE ac.clinica_id = p_clinica
       AND (public.is_clinic_member(p_clinica) OR public.is_super_admin());
$$;
REVOKE ALL ON FUNCTION public.plano_da_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plano_da_clinica(UUID) TO authenticated, service_role;
