-- ============================================================================
-- Segurança C03, C34 e C35: agendamento criado ou alterado pela equipe
-- ----------------------------------------------------------------------------
-- O ramo da equipe no fn_guard_agendamento só zerava os campos de pagamento e
-- saía. Ficavam livres:
--   C03: status, valor e pacote no INSERT de quem não tem caixa. Ligando o
--        pacote pago de outro cliente, o gatilho de herança marcava o
--        atendimento como pago (e gerava comissão e pontos).
--   C34: profissional e serviço de outra clínica. Com a duração do serviço
--        esticada, a checagem de sobreposição (que olha todas as clínicas)
--        travava a agenda da outra clínica.
--   C35: pacote e cliente no UPDATE. O gatilho de sessões gastava uma sessão
--        do contrato a cada passagem para "concluido", sem olhar de quem era
--        o contrato e sem controle de repetição.
--
-- Correção:
-- 1. fn_guard_agendamento: para a equipe, serviço e profissional precisam ser
--    da clínica; pacote só do mesmo cliente e clínica, e ativo; o cliente do
--    atendimento não muda. Sem caixa, o INSERT nasce pendente/confirmado com o
--    preço vigente do serviço e sem comissão ou desconto.
-- 2. Herança do pago: só de contrato do mesmo cliente e clínica.
-- 3. Sessão do pacote: marca sessao_pacote_consumida no atendimento. Gasta uma
--    sessão quando entra em "concluido" (contrato certo, ativo e com saldo) e
--    devolve quando sai. Alternar o status não gasta de novo. De quebra,
--    concluir sessão com comissão parou de quebrar (ROUND com double).
-- 4. servicos.duracao_minutos entre 5 e 720.
-- Testes: supabase/tests/seguranca_c03_c34_c35_agendamento.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. fn_guard_agendamento
--    (corpo de 20261120000100_fase1_fix_vinculo.sql com o ramo da equipe novo)
-- ----------------------------------------------------------------------------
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

    IF v_staff THEN
        -- Serviço e profissional precisam ser desta clínica.
        IF TG_OP = 'INSERT' OR NEW.servico_id IS DISTINCT FROM OLD.servico_id THEN
            SELECT clinica_id INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
            IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
                RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
            END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id THEN
            IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
                RAISE EXCEPTION 'Profissional não atende nesta clínica.';
            END IF;
        END IF;

        -- O cliente do atendimento não muda depois de criado.
        IF TG_OP = 'UPDATE' THEN
            NEW.cliente_id := OLD.cliente_id;
        END IF;

        -- Pacote só do mesmo cliente e da mesma clínica, e ativo.
        IF NEW.pacote_contratado_id IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id) THEN
            SELECT cliente_id, clinica_id, status INTO v_ctr
              FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
            IF NOT FOUND OR v_ctr.cliente_id IS DISTINCT FROM NEW.cliente_id
               OR v_ctr.clinica_id IS DISTINCT FROM NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
                RAISE EXCEPTION 'Pacote inválido para este agendamento.';
            END IF;
        END IF;

        IF v_caixa THEN
            RETURN NEW;
        END IF;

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
            -- Sem caixa: o atendimento nasce aberto, com o preço do serviço.
            IF NEW.status IS NULL OR NEW.status NOT IN ('pendente', 'confirmado') THEN
                NEW.status := 'pendente';
            END IF;
            NEW.valor_total := CASE WHEN NEW.pacote_contratado_id IS NOT NULL THEN 0
                                    ELSE public.fn_preco_vigente_servico(NEW.servico_id) END;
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
        END IF;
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

-- ----------------------------------------------------------------------------
-- 2. Herança do pago: só de contrato do mesmo cliente e clínica
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_agendamento_herda_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_pago BOOLEAN;
BEGIN
    IF NEW.pacote_contratado_id IS NOT NULL AND (NEW.pago = false OR NEW.pago IS NULL) THEN
        SELECT pago INTO v_pago FROM public.pacotes_contratados
         WHERE id = NEW.pacote_contratado_id
           AND cliente_id = NEW.cliente_id
           AND clinica_id = NEW.clinica_id;
        IF v_pago THEN
            NEW.pago := true;
            NEW.data_pagamento := COALESCE(NEW.data_pagamento, now());
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 3. Sessão do pacote: uma por atendimento, devolvida ao desfazer
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS sessao_pacote_consumida BOOLEAN NOT NULL DEFAULT false;

-- Atendimentos já concluídos com pacote já gastaram a sessão. Os gatilhos
-- ficam desligados só nesta atualização (ela não muda nada além da marca).
ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
UPDATE public.agendamentos
   SET sessao_pacote_consumida = true
 WHERE status = 'concluido' AND pacote_contratado_id IS NOT NULL AND NOT sessao_pacote_consumida;
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;

-- Decide a marca (ninguém escreve nela direto). Roda depois da guarda (aa).
CREATE OR REPLACE FUNCTION public.fn_marcar_sessao_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.sessao_pacote_consumida := false;
        RETURN NEW;
    END IF;

    NEW.sessao_pacote_consumida := OLD.sessao_pacote_consumida;

    IF OLD.sessao_pacote_consumida THEN
        IF NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id THEN
            RAISE EXCEPTION 'Desfaça a conclusão antes de trocar o pacote deste atendimento.';
        END IF;
        IF NEW.status IS DISTINCT FROM 'concluido' THEN
            NEW.sessao_pacote_consumida := false;
        END IF;
    ELSIF NEW.status = 'concluido' AND OLD.status IS DISTINCT FROM 'concluido'
          AND NEW.pacote_contratado_id IS NOT NULL THEN
        NEW.sessao_pacote_consumida := EXISTS (
            SELECT 1 FROM public.pacotes_contratados
             WHERE id = NEW.pacote_contratado_id
               AND cliente_id = NEW.cliente_id
               AND clinica_id = NEW.clinica_id
               AND status = 'ativo'
               AND sessoes_realizadas < sessoes_totais
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ab_marcar_sessao_pacote ON public.agendamentos;
CREATE TRIGGER trg_ab_marcar_sessao_pacote
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_marcar_sessao_pacote();

-- Gasta ou devolve a sessão conforme a marca mudou.
CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF NEW.sessao_pacote_consumida AND NOT OLD.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa). O % vem do
        -- PROFISSIONAL que realizou a sessão (ver 0018), não do pacote.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;

        -- v_pct é double precision: sem o cast para numeric, o ROUND(x, 2)
        -- não existe e concluir a sessão quebrava sempre que havia comissão.
        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND(((v_valor / v_total) * v_pct / 100)::numeric, 2)
            WHERE id = NEW.id;
        END IF;
    ELSIF OLD.sessao_pacote_consumida AND NOT NEW.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = GREATEST(sessoes_realizadas - 1, 0),
            status = CASE WHEN status = 'finalizado' THEN 'ativo' ELSE status END
        WHERE id = OLD.pacote_contratado_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 4. Duração do serviço com limite (NOT VALID: não reprova dados antigos)
-- ----------------------------------------------------------------------------
ALTER TABLE public.servicos DROP CONSTRAINT IF EXISTS chk_servicos_duracao;
ALTER TABLE public.servicos
    ADD CONSTRAINT chk_servicos_duracao
    CHECK (duracao_minutos IS NULL OR duracao_minutos BETWEEN 5 AND 720) NOT VALID;
