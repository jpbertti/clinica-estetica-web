-- ============================================================================
-- Fase 5, item 5.2: NFS-e emitida pelo Asaas
-- ----------------------------------------------------------------------------
-- A clínica já usa o Asaas para receber; a mesma conta emite a nota de
-- serviço (dados fiscais e certificado ficam no painel do Asaas). A Edge
-- Function emitir-nfse manda a nota e o webhook do Asaas traz a resposta da
-- prefeitura.
--
-- 1. nfse_config: Asaas como provedor padrão, retenção de ISS e o serviço
--    municipal (id da lista do Asaas ou nome do serviço).
-- 2. nfse_notas: id da nota no Asaas (único) e link do XML.
-- 3. Uma nota viva por atendimento (a que deu erro ou foi cancelada libera
--    outra). Duplicadas antigas são canceladas antes do índice.
-- 4. Nota criada pelo app: só com o atendimento pago, com o valor pago e o
--    cliente do atendimento; o id e o XML do Asaas só a Edge Function grava.
-- Teste: supabase/tests/nfse_asaas.sql
-- ============================================================================

-- 1. Configuração -------------------------------------------------------------
ALTER TABLE public.nfse_config ALTER COLUMN provedor SET DEFAULT 'asaas';
ALTER TABLE public.nfse_config
    ADD COLUMN IF NOT EXISTS reter_iss              BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS servico_municipal_id   TEXT,
    ADD COLUMN IF NOT EXISTS servico_municipal_nome TEXT;

-- 2. Nota --------------------------------------------------------------------
ALTER TABLE public.nfse_notas
    ADD COLUMN IF NOT EXISTS externo_id TEXT,
    ADD COLUMN IF NOT EXISTS url_xml    TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_nfse_notas_externo
    ON public.nfse_notas (externo_id) WHERE externo_id IS NOT NULL;

-- 3. Uma nota viva por atendimento -------------------------------------------
-- Fica a emitida (ou, sem emitida, a mais nova); as outras viram canceladas.
WITH ordem AS (
    SELECT id,
           row_number() OVER (PARTITION BY agendamento_id
                              ORDER BY (status = 'emitida') DESC, criado_em DESC, id DESC) AS pos
      FROM public.nfse_notas
     WHERE agendamento_id IS NOT NULL AND status NOT IN ('erro', 'cancelada')
)
UPDATE public.nfse_notas n
   SET status = 'cancelada',
       mensagem = 'Duplicada: outra nota do mesmo atendimento ficou valendo.'
  FROM ordem
 WHERE ordem.id = n.id AND ordem.pos > 1;

CREATE UNIQUE INDEX IF NOT EXISTS ux_nfse_notas_agendamento_viva
    ON public.nfse_notas (agendamento_id)
 WHERE agendamento_id IS NOT NULL AND status NOT IN ('erro', 'cancelada');

-- 4. Nota nova pelo app ------------------------------------------------------
-- Roda como quem chama (não SECURITY DEFINER): current_user diz se veio do
-- app, e o atendimento só é achado se a pessoa enxerga ele (RLS).
CREATE OR REPLACE FUNCTION public.fn_guard_nfse_nota_nova()
RETURNS TRIGGER AS $$
DECLARE
    v_clinica UUID;
    v_cliente UUID;
    v_pago    BOOLEAN;
    v_valor   NUMERIC;
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_super_admin() THEN
        NEW.status := 'pendente';
        NEW.numero := NULL;
        NEW.codigo_verificacao := NULL;
        NEW.url_pdf := NULL;
        NEW.url_xml := NULL;
        NEW.externo_id := NULL;
        NEW.mensagem := NULL;
        NEW.criado_por := auth.uid();

        IF NEW.agendamento_id IS NOT NULL THEN
            SELECT a.clinica_id, a.cliente_id, COALESCE(a.pago, false),
                   COALESCE(NULLIF(a.valor_pago, 0), a.valor_total, 0)
              INTO v_clinica, v_cliente, v_pago, v_valor
              FROM public.agendamentos a
             WHERE a.id = NEW.agendamento_id;
            IF v_clinica IS NULL OR v_clinica <> NEW.clinica_id THEN
                RAISE EXCEPTION 'Atendimento não encontrado nesta clínica.' USING ERRCODE = '22023';
            END IF;
            IF NOT v_pago THEN
                RAISE EXCEPTION 'Só é possível emitir a NFS-e depois do pagamento.' USING ERRCODE = '22023';
            END IF;
            NEW.cliente_id := v_cliente;
            NEW.valor := v_valor;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
