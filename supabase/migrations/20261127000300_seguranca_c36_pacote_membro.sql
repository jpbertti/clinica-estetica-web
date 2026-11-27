-- ============================================================================
-- Segurança C36: membro sem caixa não cria contrato de pacote pago
-- ----------------------------------------------------------------------------
-- A policy "Pcontr: cliente contrata" deixa qualquer pessoa gravar contrato
-- para si mesma. A guarda deixava qualquer membro da clínica passar direto:
-- um profissional sem caixa gravava para si um contrato já pago, com valor e
-- sessões à vontade. A fidelidade dava pontos pelo valor (resgatáveis em
-- recompensas da clínica) e nada entrava no caixa, que só lança no UPDATE.
--
-- Correção:
-- 1. Só quem tem caixa (o admin tem) fica livre do modelo do pacote no
--    INSERT. Os demais, membros ou clientes, seguem o modelo: valor, sessões
--    e comissão vêm dele.
-- 2. Nenhum contrato nasce pago pelo app. O pagamento é registrado depois
--    (UPDATE do admin), o que gera o lançamento no caixa.
-- Testes: supabase/tests/seguranca_c36_pacote_membro.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_guard_pacote_contratado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_tpl RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Quem tem caixa (inclui o admin) define valores; o pagamento, não.
    IF public.has_permissao(NEW.clinica_id, 'caixa') THEN
        IF TG_OP = 'INSERT' THEN
            NEW.pago     := false;
            NEW.pago_em  := NULL;
            NEW.caixa_id := NULL;
        END IF;
        RETURN NEW;
    END IF;

    -- Os demais (cliente ou membro sem caixa): só contratar para si, pelo modelo.
    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este contrato.';
    END IF;

    SELECT clinica_id, ativo, valor_total, valor_promocional, data_inicio_promocao,
           data_fim_promocao, quantidade_sessoes, comissao_percentual
      INTO v_tpl
      FROM public.pacotes_templates WHERE id = NEW.template_id;
    IF NOT FOUND OR v_tpl.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_tpl.ativo THEN
        RAISE EXCEPTION 'Pacote indisponível nesta clínica.';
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
