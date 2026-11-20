-- A guarda de agendamentos roda como o cliente (SECURITY INVOKER) e o RLS
-- esconde profissional_clinicas dele: todo agendamento de cliente era recusado.
-- A checagem do vínculo passa por uma função SECURITY DEFINER.

CREATE OR REPLACE FUNCTION public.fn_profissional_atende(p_profissional UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profissional_clinicas
         WHERE profissional_id = p_profissional AND clinica_id = p_clinica AND ativo
    );
$$;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION 'Não é permitido mover um agendamento para outra clínica.';
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff AND NOT v_caixa THEN
        IF TG_OP = 'UPDATE' THEN
            NEW.pago                  := OLD.pago;
            NEW.valor_pago            := OLD.valor_pago;
            NEW.data_pagamento        := OLD.data_pagamento;
            NEW.forma_pagamento       := OLD.forma_pagamento;
            NEW.parcelas              := OLD.parcelas;
            NEW.convenio_nome         := OLD.convenio_nome;
            NEW.pagamento_tipo        := OLD.pagamento_tipo;
            NEW.caixa_id              := OLD.caixa_id;
            NEW.valor_total           := OLD.valor_total;
            NEW.valor_original        := OLD.valor_original;
            NEW.valor_comissao        := OLD.valor_comissao;
            NEW.desconto_valor        := OLD.desconto_valor;
            NEW.desconto_tipo         := OLD.desconto_tipo;
            NEW.desconto_motivo       := OLD.desconto_motivo;
            NEW.desconto_aplicado_por := OLD.desconto_aplicado_por;
            NEW.desconto_aplicado_em  := OLD.desconto_aplicado_em;
        ELSE
            NEW.pago := false; NEW.valor_pago := 0; NEW.data_pagamento := NULL;
            NEW.caixa_id := NULL; NEW.pagamento_tipo := NULL;
        END IF;
        RETURN NEW;
    END IF;

    IF v_staff THEN
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este agendamento.';
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.';
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION 'Pacote inválido para este agendamento.';
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW.pago                  := false;
    NEW.valor_pago            := 0;
    NEW.data_pagamento        := NULL;
    NEW.forma_pagamento       := NULL;
    NEW.parcelas              := 1;
    NEW.convenio_nome         := NULL;
    NEW.caixa_id              := NULL;
    NEW.pagamento_tipo        := NULL;
    NEW.valor_original        := NULL;
    NEW.valor_comissao        := 0;
    NEW.desconto_valor        := 0;
    NEW.desconto_tipo         := NULL;
    NEW.desconto_motivo       := NULL;
    NEW.desconto_aplicado_por := NULL;
    NEW.desconto_aplicado_em  := NULL;
    NEW.reembolso_pendente    := false;
    RETURN NEW;
END;
$$;
