-- ============================================================================
-- Pagamento online × comissão.
--
-- Problema: a comissão do profissional (`agendamentos.valor_comissao`) só era
-- recalculada quando `valor_total` mudava. Um pagamento online (que só altera
-- `pago`, `forma_pagamento`, `data_pagamento`, `valor_pago`) não recalculava a
-- comissão — então, se o % do profissional fosse definido depois da criação do
-- agendamento, a comissão ficava em 0 e não aparecia em "comissões a repassar".
--
-- Correção: recalcular a comissão também quando o agendamento passa a PAGO ou a
-- CONCLUÍDO. Assim, todo agendamento pago (online ou na clínica) carrega a
-- comissão correta no momento do pagamento.
--
-- Observação sobre caixa: pagamento online NÃO tem caixa físico — fica com
-- `caixa_id = NULL` e é lançado em `contas` (faturamento) pela trigger
-- `trg_venda_agendamento_financeiro` mesmo assim. Aparece nos relatórios pela
-- data de pagamento (origem "online"), apenas não entra no fechamento de um
-- caixa físico. Isso é intencional.
--
-- Idempotente.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_recalcular_comissao_agendamento()
RETURNS TRIGGER AS $$
DECLARE v_pct DECIMAL(5,2);
BEGIN
    IF NEW.status = 'cancelado' OR NEW.valor_total IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT'
       OR (TG_OP = 'UPDATE' AND (
              COALESCE(OLD.valor_total, -1) IS DISTINCT FROM COALESCE(NEW.valor_total, -1)
              OR (NEW.pago = true AND COALESCE(OLD.pago, false) = false)
              OR (NEW.status = 'concluido' AND COALESCE(OLD.status, '') <> 'concluido')
          )) THEN
        SELECT comissao_agendamentos_percentual INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;
        NEW.valor_comissao := ROUND((NEW.valor_total * COALESCE(v_pct, 0) / 100)::numeric, 2);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
