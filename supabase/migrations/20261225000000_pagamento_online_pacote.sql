-- ============================================================================
-- Pagamento online dos pacotes (Etapa 6, item 3, PR A) e selo de pago que
-- ninguém altera pelo app
-- ----------------------------------------------------------------------------
-- Antes: o pacote só era pago na clínica. O "pago" do agendamento podia ser
-- desmarcado por quem tem caixa mesmo quando o dinheiro tinha entrado pelo
-- Asaas, e o app deduzia o "pago online" de "pago e sem caixa".
--
-- Agora:
-- 1. A cliente escolhe na contratação: pagar online ou na clínica
--    (pacotes_contratados.pagamento_escolha). A escolha não muda depois.
-- 2. pagamentos_transacoes aceita o contrato do pacote. No máximo um Pix e
--    um cartão pendentes por contrato, como no agendamento.
-- 3. Registros do servidor, que só o pagamento online grava:
--    - agendamentos.valor_pago_online: quanto entrou pelo Asaas;
--    - pacotes_contratados.pago_online.
--    Fora de fn_pagamento_confirmar e fn_pagamento_estornar, ninguém (cliente,
--    equipe ou admin) muda esses campos.
-- 4. Pagamento online travado:
--    - agendamento todo pago online: pago, valor, forma, parcelas, data e
--      desconto não mudam;
--    - sinal pago online: dá para receber o resto na clínica, mas o valor pago
--      e o total não ficam abaixo do que entrou online;
--    - pacote pago online: pago, valor, forma, parcelas e data não mudam, e
--      as sessões dele não deixam de ser pagas.
--    Estorno ou chargeback desfazem (pelo servidor).
-- 5. fn_pagamento_confirmar e fn_pagamento_estornar tratam o contrato do
--    pacote: confirmam só contrato ativo e ainda não pago; o estorno desfaz o
--    pago, lança a saída no caixa e tira os pontos do pacote.
--
-- Selo para as telas: "Pago (online)" quando valor_pago_online cobre o total
-- (ou o contrato do pacote foi pago online); "Pago (parcial, N%)" quando só
-- parte entrou online.
-- Testes: supabase/tests/pagamento_online_pacote.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colunas
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.agendamentos.valor_pago_online IS
    'Quanto entrou pelo pagamento online (Asaas). Só o servidor grava.';

ALTER TABLE public.pacotes_contratados
    ADD COLUMN IF NOT EXISTS pago_online BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS pagamento_escolha TEXT NOT NULL DEFAULT 'clinica';
ALTER TABLE public.pacotes_contratados
    DROP CONSTRAINT IF EXISTS chk_pacotes_contratados_pagamento_escolha;
ALTER TABLE public.pacotes_contratados
    ADD CONSTRAINT chk_pacotes_contratados_pagamento_escolha
    CHECK (pagamento_escolha IN ('online', 'clinica'));
COMMENT ON COLUMN public.pacotes_contratados.pago_online IS
    'Pago pelo pagamento online (Asaas). Só o servidor grava.';
COMMENT ON COLUMN public.pacotes_contratados.pagamento_escolha IS
    'Como a cliente escolheu pagar na contratação: online ou na clínica.';

ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS pacote_contratado_id UUID
        REFERENCES public.pacotes_contratados(id) ON DELETE SET NULL;
ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pgtx_um_alvo;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pgtx_um_alvo
    CHECK (agendamento_id IS NULL OR pacote_contratado_id IS NULL);
CREATE INDEX IF NOT EXISTS idx_pgtx_pacote ON public.pagamentos_transacoes(pacote_contratado_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_pacote_um_pix_pendente
    ON public.pagamentos_transacoes(pacote_contratado_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND pacote_contratado_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_pacote_um_cartao_pendente
    ON public.pagamentos_transacoes(pacote_contratado_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND pacote_contratado_id IS NOT NULL;

-- O que já entrou online até hoje (antes da trava existir).
UPDATE public.agendamentos a
   SET valor_pago_online = t.total
  FROM (SELECT agendamento_id, SUM(valor) AS total
          FROM public.pagamentos_transacoes
         WHERE status = 'confirmado' AND agendamento_id IS NOT NULL
         GROUP BY agendamento_id) t
 WHERE a.id = t.agendamento_id AND t.total > 0;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('pagamento.online_travado', 'Este pagamento foi feito online e não pode ser alterado. Para desfazer, estorne pelo Asaas.'),
    ('pagamento.registro_do_servidor', 'O pagamento online só é registrado pelo servidor.'),
    ('pagamento.escolha_fixa', 'A forma de pagamento escolhida na contratação não muda.'),
    ('pagamento.transacao_nao_encontrada', 'Transação não encontrada.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- 2. Travas. Só fn_pagamento_confirmar e fn_pagamento_estornar ligam
--    app.pagamento_gateway, e só em volta das próprias gravações.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_pagamento_pelo_gateway()
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT COALESCE(current_setting('app.pagamento_gateway', true), '') = 'on'; $$;
REVOKE ALL ON FUNCTION public.fn_pagamento_pelo_gateway() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_pelo_gateway() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_pacote_online BOOLEAN := false;
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.valor_pago_online := 0;
        RETURN NEW;
    END IF;

    IF NEW.valor_pago_online IS DISTINCT FROM OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;

    IF OLD.pacote_contratado_id IS NOT NULL THEN
        SELECT pc.pago_online INTO v_pacote_online
          FROM public.pacotes_contratados pc WHERE pc.id = OLD.pacote_contratado_id;
        IF COALESCE(v_pacote_online, false) AND COALESCE(OLD.pago, false) AND NOT COALESCE(NEW.pago, false) THEN
            RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
        END IF;
    END IF;

    IF COALESCE(OLD.valor_pago_online, 0) <= 0 THEN
        RETURN NEW;
    END IF;

    -- Todo pago online: nada do pagamento muda.
    IF OLD.valor_pago_online >= COALESCE(OLD.valor_total, 0) THEN
        IF NEW.pago IS DISTINCT FROM OLD.pago
           OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
           OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
           OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
           OR NEW.data_pagamento IS DISTINCT FROM OLD.data_pagamento
           OR NEW.pagamento_tipo IS DISTINCT FROM OLD.pagamento_tipo
           OR NEW.valor_total IS DISTINCT FROM OLD.valor_total
           OR NEW.desconto_valor IS DISTINCT FROM OLD.desconto_valor THEN
            RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
        END IF;
        RETURN NEW;
    END IF;

    -- Sinal pago online: o resto pode ser recebido na clínica, sem descer
    -- abaixo do que entrou online.
    IF COALESCE(NEW.valor_pago, 0) < OLD.valor_pago_online
       OR COALESCE(NEW.valor_total, 0) < OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;

-- "ad": depois das guardas (aa, ab, ac), que zeram o pagamento de quem não
-- pode mexer nele.
DROP TRIGGER IF EXISTS trg_ad_trava_pagamento_online ON public.agendamentos;
CREATE TRIGGER trg_ad_trava_pagamento_online
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_pagamento_online_agendamento();

CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.pago_online := false;
        RETURN NEW;
    END IF;

    IF NEW.pago_online IS DISTINCT FROM OLD.pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;
    IF NEW.pagamento_escolha IS DISTINCT FROM OLD.pagamento_escolha THEN
        RAISE EXCEPTION '%', public.msg('pagamento.escolha_fixa');
    END IF;
    IF OLD.pago_online AND (
           NEW.pago IS DISTINCT FROM OLD.pago
        OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
        OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
        OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
        OR NEW.pago_em IS DISTINCT FROM OLD.pago_em) THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_agendamento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_pacote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ad_trava_pagamento_online ON public.pacotes_contratados;
CREATE TRIGGER trg_ad_trava_pagamento_online
    BEFORE INSERT OR UPDATE ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_pagamento_online_pacote();

-- ----------------------------------------------------------------------------
-- 3. Confirmar (agendamento ou contrato do pacote)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_pagamento_confirmar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx public.pagamentos_transacoes;
    v_ag public.agendamentos;
    v_pc public.pacotes_contratados;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;

    UPDATE public.pagamentos_transacoes SET status = 'confirmado'
     WHERE id = v_tx.id AND status <> 'confirmado';

    -- Contrato de pacote.
    IF v_tx.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados
         WHERE id = v_tx.pacote_contratado_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
        IF NOT FOUND THEN RETURN false; END IF;
        IF v_pc.pago_online THEN RETURN true; END IF;
        -- Cancelado ou já pago na clínica: não marca de novo; a clínica devolve.
        IF v_pc.status <> 'ativo' OR v_pc.pago THEN
            UPDATE public.pagamentos_transacoes
               SET mensagem = 'Pacote cancelado ou já pago quando o pagamento foi confirmado. Valor a devolver.'
             WHERE id = v_tx.id;
            RETURN false;
        END IF;
        PERFORM set_config('app.pagamento_gateway', 'on', true);
        UPDATE public.pacotes_contratados
           SET pago            = true,
               pago_online     = true,
               pago_em         = now(),
               forma_pagamento = v_tx.metodo,
               parcelas        = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END
         WHERE id = v_pc.id;
        PERFORM set_config('app.pagamento_gateway', 'off', true);
        RETURN true;
    END IF;

    IF v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;

    -- Já aplicado (reenvio do webhook ou chamada repetida).
    IF (v_tx.tipo = 'total' AND COALESCE(v_ag.pago, false))
       OR (v_tx.tipo = 'sinal' AND COALESCE(v_ag.valor_pago, 0) >= v_tx.valor) THEN
        RETURN true;
    END IF;

    -- Agendamento encerrado: não volta a confirmar; a clínica devolve o valor.
    IF v_ag.status NOT IN ('pendente', 'confirmado') THEN
        UPDATE public.agendamentos SET reembolso_pendente = true WHERE id = v_ag.id;
        UPDATE public.pagamentos_transacoes
           SET mensagem = 'Agendamento não estava ativo quando o pagamento foi confirmado. Valor a devolver.'
         WHERE id = v_tx.id;
        RETURN false;
    END IF;

    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos
       SET forma_pagamento   = v_tx.metodo,
           parcelas          = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
           data_pagamento    = now(),
           valor_pago        = v_tx.valor,
           valor_pago_online = COALESCE(valor_pago_online, 0) + v_tx.valor,
           pagamento_tipo    = v_tx.tipo,
           pago              = CASE WHEN v_tx.tipo = 'total' THEN true ELSE pago END,
           status            = CASE WHEN v_tx.tipo = 'total' THEN 'confirmado' ELSE status END
     WHERE id = v_ag.id;
    PERFORM set_config('app.pagamento_gateway', 'off', true);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_confirmar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_confirmar(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Estorno ou chargeback (agendamento ou contrato do pacote)
-- ----------------------------------------------------------------------------
-- Devolve true quando estornou agora; false se a transação já estava estornada.
CREATE OR REPLACE FUNCTION public.fn_pagamento_estornar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx       public.pagamentos_transacoes;
    v_ag       public.agendamentos;
    v_pc       public.pacotes_contratados;
    v_liquido  NUMERIC;
    v_estorno  NUMERIC;
    v_pontos   INT;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('pagamento.transacao_nao_encontrada'); END IF;
    IF v_tx.status = 'estornado' THEN RETURN false; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'estornado' WHERE id = v_tx.id;
    -- Só desfaz se o dinheiro tinha entrado.
    IF v_tx.status <> 'confirmado' THEN RETURN true; END IF;

    -- Contrato de pacote.
    IF v_tx.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados
         WHERE id = v_tx.pacote_contratado_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
        -- Só desfaz o que este pagamento online fez.
        IF NOT FOUND OR NOT v_pc.pago_online THEN RETURN true; END IF;

        PERFORM set_config('app.pagamento_gateway', 'on', true);
        UPDATE public.pacotes_contratados
           SET pago = false, pago_online = false, pago_em = NULL,
               forma_pagamento = NULL, parcelas = 1
         WHERE id = v_pc.id;
        -- Sessões que ficaram pagas pelo pacote.
        UPDATE public.agendamentos
           SET pago = false, data_pagamento = NULL
         WHERE pacote_contratado_id = v_pc.id
           AND pago
           AND COALESCE(valor_pago_online, 0) = 0
           AND caixa_id IS NULL;
        PERFORM set_config('app.pagamento_gateway', 'off', true);

        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
          INTO v_liquido
          FROM public.contas
         WHERE clinica_id = v_pc.clinica_id
           AND categoria IN ('pacote', 'estorno')
           AND (metadata ->> 'pacote_contratado_id') = v_pc.id::text;
        v_estorno := LEAST(v_tx.valor, v_liquido);
        IF v_estorno > 0 THEN
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Estorno de pagamento online',
                'Estorno ou chargeback do pacote no gateway de pagamento.',
                v_estorno, 'pagar', 'estorno',
                v_tx.metodo, 'pago', CURRENT_DATE, now(), v_pc.cliente_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'transacao_id', v_tx.id,
                                   'origem', 'estorno_gateway')
            );
        END IF;

        SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
          FROM public.fidelidade_transacoes
         WHERE origem = 'pacote' AND ref_id = v_pc.id;
        IF v_pontos > 0 THEN
            INSERT INTO public.fidelidade_transacoes
                (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
            VALUES (v_pc.clinica_id, v_pc.cliente_id, -v_pontos, 'ajuste', 'pacote', v_pc.id,
                    'Estorno do pagamento do pacote');
        END IF;
        RETURN true;
    END IF;

    IF v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN true; END IF;

    PERFORM set_config('app.pagamento_gateway', 'on', true);
    UPDATE public.agendamentos
       SET valor_pago         = GREATEST(COALESCE(valor_pago, 0) - v_tx.valor, 0),
           valor_pago_online  = GREATEST(COALESCE(valor_pago_online, 0) - v_tx.valor, 0),
           pago               = CASE WHEN v_tx.tipo = 'total' THEN false ELSE pago END,
           status             = CASE WHEN v_tx.tipo = 'total' AND status = 'confirmado'
                                     THEN 'pendente' ELSE status END,
           data_pagamento     = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE data_pagamento END,
           forma_pagamento    = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE forma_pagamento END,
           reembolso_pendente = false
     WHERE id = v_ag.id;
    PERFORM set_config('app.pagamento_gateway', 'off', true);

    -- Caixa: lança a saída do estorno até o que entrou por este agendamento.
    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
      INTO v_liquido
      FROM public.contas
     WHERE clinica_id = v_ag.clinica_id
       AND categoria IN ('procedimento', 'estorno')
       AND (metadata ->> 'agendamento_id') = v_ag.id::text;
    v_estorno := LEAST(v_tx.valor, v_liquido);
    IF v_estorno > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_ag.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback no gateway de pagamento.',
            v_estorno, 'pagar', 'estorno',
            v_tx.metodo, 'pago', CURRENT_DATE, now(), v_ag.cliente_id,
            jsonb_build_object('agendamento_id', v_ag.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    -- Fidelidade: tira os pontos que o atendimento deu.
    SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
      FROM public.fidelidade_transacoes
     WHERE agendamento_id = v_ag.id AND origem = 'agendamento';
    IF v_pontos > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, descricao)
        VALUES (v_ag.clinica_id, v_ag.cliente_id, -v_pontos, 'ajuste', 'agendamento', v_ag.id,
                'Estorno do pagamento do atendimento');
    END IF;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_estornar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_estornar(UUID) TO service_role;
