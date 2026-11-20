-- ============================================================================
-- FASE 1 — Blindar dinheiro e privilégios
-- ----------------------------------------------------------------------------
-- Falhas fechadas aqui:
--   A. Qualquer usuário trocava o próprio perfis.tipo (ex.: para super_admin),
--      e o admin de uma clínica podia fazer o mesmo com clientes e membros.
--   B. O cliente editava qualquer coluna do próprio agendamento (pago,
--      valor_pago, valor_total, status...).
--   C. O cliente criava agendamento já pago, com o preço que quisesse, ou
--      apontando para o contrato de pacote de outra pessoa.
--   D. O cliente criava/editava o próprio contrato de pacote (valor, sessões,
--      pago), e as sessões herdavam o "pago".
--   E. O desconto de fidelidade era calculado no navegador e aceito pelo
--      process-payment.
--
-- Como as travas funcionam: os triggers de guarda são SECURITY INVOKER e só
-- agem quando quem executa é 'authenticated' ou 'anon' (requisição direta do
-- app). RPCs SECURITY DEFINER (rodam como o dono das funções), Edge Functions
-- (service_role) e triggers internos passam livres: são código nosso.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Novas colunas
-- ----------------------------------------------------------------------------
ALTER TABLE public.configuracoes_clinica
    ADD COLUMN IF NOT EXISTS prazo_cancelamento_horas INT NOT NULL DEFAULT 24
        CHECK (prazo_cancelamento_horas BETWEEN 0 AND 720);
COMMENT ON COLUMN public.configuracoes_clinica.prazo_cancelamento_horas IS
    'Antecedência mínima (h) para o cliente cancelar/reagendar sozinho. 0 = até o horário.';

ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS reembolso_pendente BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.agendamentos.reembolso_pendente IS
    'Cancelado pelo cliente depois de pagar (total ou sinal): a clínica precisa reembolsar.';

-- Quem está executando é o app (requisição direta), e não código do servidor?
CREATE OR REPLACE FUNCTION public.fn_requisicao_do_app()
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT current_user IN ('authenticated', 'anon'); $$;

-- ----------------------------------------------------------------------------
-- 1. Preço vigente (fonte única de verdade, igual ao isServicePromo do front)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_promo_vigente(
    p_preco NUMERIC, p_promo NUMERIC, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ
) RETURNS NUMERIC
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_promo IS NOT NULL AND p_promo < p_preco
         AND (p_inicio IS NULL OR p_inicio <= now())
         AND (p_fim IS NULL OR (p_fim AT TIME ZONE 'America/Sao_Paulo')::date
                               >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
        THEN p_promo
        ELSE p_preco
    END;
$$;

CREATE OR REPLACE FUNCTION public.fn_preco_vigente_servico(p_servico UUID)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.fn_promo_vigente(s.preco, s.preco_promocional, s.data_inicio_promocao, s.data_fim_promocao)
      FROM public.servicos s WHERE s.id = p_servico;
$$;

-- ----------------------------------------------------------------------------
-- 2. perfis: ninguém muda o próprio papel; tipo só por super_admin ou servidor
-- ----------------------------------------------------------------------------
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_perfil ON public.perfis;
CREATE TRIGGER trg_aa_guard_perfil
    BEFORE INSERT OR UPDATE ON public.perfis
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_perfil();

-- O tipo passa a acompanhar o vínculo com a clínica (antes era o front que
-- atualizava perfis.tipo). Mesmas regras de src/repositories/clinicas.ts:
-- super_admin nunca muda; admin não vira profissional; cliente sobe de papel.
CREATE OR REPLACE FUNCTION public.fn_sync_tipo_por_vinculo()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_atual TEXT;
    v_novo  TEXT;
BEGIN
    IF NOT NEW.ativo OR NEW.papel NOT IN ('admin', 'profissional') THEN
        RETURN NEW;
    END IF;
    SELECT tipo INTO v_atual FROM public.perfis WHERE id = NEW.profissional_id;
    IF v_atual IS NULL OR v_atual = 'super_admin' THEN RETURN NEW; END IF;
    IF v_atual = 'admin' AND NEW.papel = 'profissional' THEN RETURN NEW; END IF;
    v_novo := NEW.papel;
    IF v_atual IS DISTINCT FROM v_novo THEN
        UPDATE public.perfis SET tipo = v_novo WHERE id = NEW.profissional_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tipo_por_vinculo ON public.profissional_clinicas;
CREATE TRIGGER trg_sync_tipo_por_vinculo
    AFTER INSERT OR UPDATE OF papel, ativo ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_sync_tipo_por_vinculo();

-- ----------------------------------------------------------------------------
-- 3. agendamentos
-- ----------------------------------------------------------------------------
-- Cliente não edita mais agendamento por UPDATE direto: cancelar e reagendar
-- passam pelas RPCs abaixo. Equipe da clínica continua editando.
DROP POLICY IF EXISTS "Ag: dono/clínica atualiza" ON public.agendamentos;
DROP POLICY IF EXISTS "Ag: clínica atualiza" ON public.agendamentos;
CREATE POLICY "Ag: clínica atualiza" ON public.agendamentos
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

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

    -- Equipe sem a permissão "caixa": muda status e dados do atendimento, mas
    -- os campos de dinheiro ficam como estavam (Concluir não vira "pago").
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

    -- Daqui para baixo: cliente. Pela policy, ele só chega aqui num INSERT.
    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este agendamento.';
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.profissional_clinicas
         WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id AND ativo
    ) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.';
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION 'Pacote inválido para este agendamento.';
        END IF;
        NEW.valor_total := 0;   -- sessão de pacote: o valor está no contrato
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

-- "aa" no nome: triggers BEFORE rodam em ordem alfabética, e a guarda precisa
-- vir antes de herda_pag_pacote e recalcular_comissao.
DROP TRIGGER IF EXISTS trg_aa_guard_agendamento ON public.agendamentos;
CREATE TRIGGER trg_aa_guard_agendamento
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_agendamento();

-- ----------------------------------------------------------------------------
-- 4. Cancelar e reagendar pelo cliente (RPCs com prazo da clínica)
-- ----------------------------------------------------------------------------
-- Erros com mensagem fixa para o front traduzir:
--   nao_encontrado | sem_permissao | status_invalido | prazo_expirado |
--   data_invalida | horario_bloqueado
CREATE OR REPLACE FUNCTION public.fn_checar_prazo_cliente(p_agendamento UUID)
RETURNS public.agendamentos
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_prazo INT;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.status NOT IN ('pendente', 'confirmado') THEN RAISE EXCEPTION 'status_invalido'; END IF;

    SELECT prazo_cancelamento_horas INTO v_prazo
      FROM public.configuracoes_clinica WHERE clinica_id = a.clinica_id;
    v_prazo := COALESCE(v_prazo, 24);
    IF a.data_hora - make_interval(hours => v_prazo) <= now() OR a.data_hora <= now() THEN
        RAISE EXCEPTION 'prazo_expirado' USING DETAIL = v_prazo::text;
    END IF;
    RETURN a;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checar_prazo_cliente(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cliente_cancelar_agendamento(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a          public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);
    v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;

    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_reembolso
     WHERE id = a.id;

    RETURN jsonb_build_object('status', 'cancelado', 'reembolso_pendente', v_reembolso);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_cancelar_agendamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_agendamento(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cliente_reagendar_agendamento(p_agendamento UUID, p_nova_data TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
    IF p_nova_data IS NULL OR p_nova_data <= now() THEN RAISE EXCEPTION 'data_invalida'; END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);

    -- Bloqueios de agenda do profissional (dia todo ou faixa de horário).
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = a.servico_id;
    v_local := p_nova_data AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    IF EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = a.clinica_id
           AND (b.profissional_id = a.profissional_id OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    ) THEN
        RAISE EXCEPTION 'horario_bloqueado';
    END IF;

    -- Conflito com outro atendimento e almoço: os triggers existentes
    -- (trg_check_disponibilidade, trg_check_almoco) validam no UPDATE.
    UPDATE public.agendamentos SET data_hora = p_nova_data WHERE id = a.id;

    RETURN jsonb_build_object('status', a.status, 'data_hora', p_nova_data);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) TO authenticated;

-- Cancelar pelo link do lembrete segue as mesmas regras de prazo e reembolso.
CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF p_acao = 'confirmar' THEN
        IF a.status NOT IN ('pendente', 'confirmado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'confirmado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'confirmado');

    ELSIF p_acao = 'cancelar' THEN
        BEGIN
            a := public.fn_checar_prazo_cliente(a.id);
        EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. pacotes_contratados
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pcontr: admin/cliente atualiza" ON public.pacotes_contratados;
DROP POLICY IF EXISTS "Pcontr: admin atualiza" ON public.pacotes_contratados;
CREATE POLICY "Pcontr: admin atualiza" ON public.pacotes_contratados
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_guard_pacote_contratado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_tpl RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app()
       OR public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Cliente contratando: valores e sessões vêm do modelo do pacote.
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

DROP TRIGGER IF EXISTS trg_aa_guard_pacote_contratado ON public.pacotes_contratados;
CREATE TRIGGER trg_aa_guard_pacote_contratado
    BEFORE INSERT OR UPDATE ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_pacote_contratado();

-- ----------------------------------------------------------------------------
-- 6. Fidelidade: o desconto do resgate é gravado no agendamento pelo servidor
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;
        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
           OR COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            WHEN 'produto_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;
