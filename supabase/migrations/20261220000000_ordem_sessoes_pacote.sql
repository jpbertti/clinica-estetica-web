-- ============================================================================
-- Ordem das sessões do pacote: a sessão N fica num dia DEPOIS da sessão N-1
-- (nem antes, nem no mesmo dia) e num dia ANTES da sessão N+1. Vale para cada
-- serviço do contrato (pacote com dois serviços tem duas sequências). Sessão
-- cancelada não conta. Vale para qualquer tela: cliente, equipe e remarcação.
--
-- O dia é o de São Paulo. A checagem só roda quando muda o que importa
-- (data, status, sessão, serviço ou contrato): atendimento antigo fora de
-- ordem continua aceitando outras mudanças.
--
-- Teste: supabase/tests/ordem_sessoes_pacote.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('agenda.sessao_depois_da_anterior',
     'A sessão % precisa ser depois da sessão % (%), em outro dia. Escolha a partir de %.'),
    ('agenda.sessao_antes_da_seguinte',
     'A sessão % precisa ser antes da sessão % (%), em outro dia.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_ordem_sessao_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_dia   DATE;
    v_outro RECORD;
BEGIN
    IF NEW.pacote_contratado_id IS NULL OR NEW.sessao_numero IS NULL OR NEW.status = 'cancelado' THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.data_hora IS NOT DISTINCT FROM OLD.data_hora
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.sessao_numero IS NOT DISTINCT FROM OLD.sessao_numero
       AND NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id
       AND NEW.pacote_contratado_id IS NOT DISTINCT FROM OLD.pacote_contratado_id THEN
        RETURN NEW;
    END IF;

    v_dia := (NEW.data_hora AT TIME ZONE 'America/Sao_Paulo')::date;

    -- Sessão anterior no mesmo dia ou depois: a mais tardia delas.
    SELECT a.sessao_numero, (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      INTO v_outro
      FROM public.agendamentos a
     WHERE a.pacote_contratado_id = NEW.pacote_contratado_id
       AND a.servico_id = NEW.servico_id
       AND a.id <> NEW.id
       AND a.status <> 'cancelado'
       AND a.sessao_numero < NEW.sessao_numero
       AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date >= v_dia
     ORDER BY a.data_hora DESC
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('agenda.sessao_depois_da_anterior',
            NEW.sessao_numero::text, v_outro.sessao_numero::text,
            to_char(v_outro.dia, 'DD/MM/YYYY'), to_char(v_outro.dia + 1, 'DD/MM/YYYY'))
            USING ERRCODE = 'check_violation';
    END IF;

    -- Sessão seguinte no mesmo dia ou antes: a mais cedo delas.
    SELECT a.sessao_numero, (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      INTO v_outro
      FROM public.agendamentos a
     WHERE a.pacote_contratado_id = NEW.pacote_contratado_id
       AND a.servico_id = NEW.servico_id
       AND a.id <> NEW.id
       AND a.status <> 'cancelado'
       AND a.sessao_numero > NEW.sessao_numero
       AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date <= v_dia
     ORDER BY a.data_hora ASC
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('agenda.sessao_antes_da_seguinte',
            NEW.sessao_numero::text, v_outro.sessao_numero::text, to_char(v_outro.dia, 'DD/MM/YYYY'))
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_ordem_sessao_pacote() FROM PUBLIC, anon, authenticated;

-- "ac": depois das guardas aa/ab, antes da checagem de horário.
DROP TRIGGER IF EXISTS trg_ac_ordem_sessao_pacote ON public.agendamentos;
CREATE TRIGGER trg_ac_ordem_sessao_pacote
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_ordem_sessao_pacote();

CREATE INDEX IF NOT EXISTS idx_agendamentos_pacote_sessao
    ON public.agendamentos (pacote_contratado_id, servico_id, sessao_numero)
    WHERE pacote_contratado_id IS NOT NULL;
