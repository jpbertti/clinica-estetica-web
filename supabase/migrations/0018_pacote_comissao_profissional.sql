-- 0018_pacote_comissao_profissional.sql
-- A comissão da sessão de pacote passa a vir da COMISSÃO DO PROFISSIONAL
-- (perfis.comissao_agendamentos_percentual), e não mais de um valor por pacote.
-- (A coluna comissao_percentual do pacote deixa de ser usada para isso.)

CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF (OLD.status != 'concluido' AND NEW.status = 'concluido' AND NEW.pacote_contratado_id IS NOT NULL) THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Valor/sessões do contrato; o % vem do PROFISSIONAL que realizou a sessão.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;

        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND((v_valor / v_total) * v_pct / 100, 2)
            WHERE id = NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
