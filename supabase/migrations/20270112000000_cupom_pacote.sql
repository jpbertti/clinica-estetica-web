-- ============================================================================
-- Cupom da clínica no pacote e antes de finalizar (complemento do item 12.8).
--
-- Antes, a cliente só digitava o cupom na tela de pagamento online: na
-- clínica sem pagamento online não havia onde digitar. Agora o campo fica na
-- confirmação (do agendamento e da compra do pacote), antes de existir o
-- agendamento ou o contrato. Por isso:
--   * previa_cupom_clinica confere o código pelo serviço ou pelo pacote, com o
--     preço vigente do servidor, sem gravar nada;
--   * o cupom passa a dizer onde vale: serviço avulso, pacote ou os dois
--     (vale_avulso, vale_pacote) e, no pacote, em quais (pacotes_ids, nulo =
--     todos). Os cupons que já existem continuam só no avulso;
--   * aplicar_cupom_pacote grava o desconto no contrato novo: o valor_pago
--     (o preço do contrato) cai para o total com desconto. O pagamento online
--     (process-payment) e o caixa já cobram o valor do contrato, então nenhuma
--     Edge Function muda;
--   * o uso no pacote fica em cupons_clinica_usos.pacote_contratado_id. Volta
--     quando o pacote é cancelado sem pagamento. Com o cupom, o valor do
--     contrato não muda pelo app (gatilho trg_ae_trava_cupom_pacote).
-- Regras do pacote: contrato ativo, da própria cliente (ou de quem tem
-- caixa), sem pagamento, sem sessão concluída, sem cobrança online pendente,
-- fora de orçamento e sem outro cupom. Os limites do cupom (período, usos,
-- por cliente, primeira visita, cliente só) valem igual; a lista de serviços
-- vale só no avulso.
--
-- Teste: supabase/tests/cupom_pacote.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.cupons_clinica
    ADD COLUMN IF NOT EXISTS vale_avulso BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS vale_pacote BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS pacotes_ids UUID[];
ALTER TABLE public.cupons_clinica DROP CONSTRAINT IF EXISTS chk_cupons_clinica_onde;
ALTER TABLE public.cupons_clinica
    ADD CONSTRAINT chk_cupons_clinica_onde CHECK (vale_avulso OR vale_pacote);
ALTER TABLE public.cupons_clinica DROP CONSTRAINT IF EXISTS chk_cupons_clinica_pacotes;
ALTER TABLE public.cupons_clinica
    ADD CONSTRAINT chk_cupons_clinica_pacotes
    CHECK (pacotes_ids IS NULL OR (vale_pacote AND cardinality(pacotes_ids) BETWEEN 1 AND 200));
COMMENT ON COLUMN public.cupons_clinica.pacotes_ids IS
    'Pacotes (modelos) em que o cupom vale. Nulo = todos, quando vale_pacote.';

ALTER TABLE public.cupons_clinica_usos ALTER COLUMN agendamento_id DROP NOT NULL;
ALTER TABLE public.cupons_clinica_usos
    ADD COLUMN IF NOT EXISTS pacote_contratado_id UUID
        REFERENCES public.pacotes_contratados(id) ON DELETE CASCADE;
ALTER TABLE public.cupons_clinica_usos DROP CONSTRAINT IF EXISTS chk_cupons_clinica_usos_alvo;
ALTER TABLE public.cupons_clinica_usos
    ADD CONSTRAINT chk_cupons_clinica_usos_alvo CHECK (num_nonnulls(agendamento_id, pacote_contratado_id) = 1);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cupons_clinica_usos_pacote
    ON public.cupons_clinica_usos (pacote_contratado_id) WHERE devolvido_em IS NULL AND pacote_contratado_id IS NOT NULL;

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('cupom.so_pacote', 'Este cupom vale só para pacotes.'),
    ('cupom.so_avulso', 'Este cupom não vale para pacotes.'),
    ('cupom.outro_pacote', 'Este cupom não vale para este pacote.'),
    ('cupom.pacote_invalido', 'O cupom vale para pacote ativo, sem pagamento, sem sessão feita e fora de orçamento.'),
    ('cupom.pacote_com_cupom', 'Este pacote já tem um cupom. Os descontos não se somam.'),
    ('cupom.pacote_travado', 'Este pacote tem um cupom. O valor do contrato não muda.'),
    ('cupom.pacote_lista_invalida', 'Escolha pacotes desta clínica (até 200).'),
    ('cupom.onde_invalido', 'Escolha onde o cupom vale: serviço avulso, pacote ou os dois.'),
    ('cupom.alvo_invalido', 'Informe o serviço ou o pacote para conferir o cupom.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Regras do cupom (comuns ao avulso e ao pacote) ───────────────────────
-- Uso interno. p_template nulo = avulso (p_servico); preenchido = pacote.
-- p_ignorar_ag: o agendamento que está sendo conferido (não conta como visita).
-- Devolve {motivo} ou {cupom_id, codigo, tipo, valor, valor_original,
-- desconto, total}.
CREATE OR REPLACE FUNCTION public.fn_cupom_clinica_regras(
    p_cupom      public.cupons_clinica,
    p_clinica    UUID,
    p_cliente    UUID,
    p_servico    UUID,
    p_template   UUID,
    p_base       NUMERIC,
    p_ignorar_ag UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje     DATE := public.fn_hoje_sp();
    v_base     NUMERIC := COALESCE(p_base, 0);
    v_pacote   BOOLEAN := p_template IS NOT NULL;
    v_desconto NUMERIC;
BEGIN
    -- Cupom de outra cliente responde como não encontrado.
    IF p_cupom.id IS NULL OR p_cupom.clinica_id <> p_clinica
       OR (p_cupom.cliente_id IS NOT NULL AND p_cupom.cliente_id <> p_cliente) THEN
        RETURN jsonb_build_object('motivo', 'nao_encontrado');
    END IF;
    IF NOT p_cupom.ativo THEN
        RETURN jsonb_build_object('motivo', 'inativo');
    END IF;
    IF v_hoje < p_cupom.inicio THEN
        RETURN jsonb_build_object('motivo', 'ainda_nao_vale');
    END IF;
    IF p_cupom.fim IS NOT NULL AND v_hoje > p_cupom.fim THEN
        RETURN jsonb_build_object('motivo', 'vencido');
    END IF;
    IF NOT v_pacote AND NOT p_cupom.vale_avulso THEN
        RETURN jsonb_build_object('motivo', 'so_pacote');
    END IF;
    IF v_pacote AND NOT p_cupom.vale_pacote THEN
        RETURN jsonb_build_object('motivo', 'so_avulso');
    END IF;
    IF v_pacote AND p_cupom.pacotes_ids IS NOT NULL AND NOT (p_template = ANY (p_cupom.pacotes_ids)) THEN
        RETURN jsonb_build_object('motivo', 'outro_pacote');
    END IF;
    IF NOT v_pacote AND p_cupom.servicos_ids IS NOT NULL
       AND (p_servico IS NULL OR NOT (p_servico = ANY (p_cupom.servicos_ids))) THEN
        RETURN jsonb_build_object('motivo', 'outro_servico');
    END IF;
    IF p_cupom.primeira_visita AND EXISTS (
        SELECT 1 FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id = p_cliente
           AND a.status = 'concluido' AND a.id IS DISTINCT FROM p_ignorar_ag) THEN
        RETURN jsonb_build_object('motivo', 'so_primeira_visita');
    END IF;
    IF p_cupom.max_usos IS NOT NULL AND (
        SELECT count(*) FROM public.cupons_clinica_usos u
         WHERE u.cupom_id = p_cupom.id AND u.devolvido_em IS NULL) >= p_cupom.max_usos THEN
        RETURN jsonb_build_object('motivo', 'esgotado');
    END IF;
    IF p_cupom.max_por_cliente IS NOT NULL AND (
        SELECT count(*) FROM public.cupons_clinica_usos u
         WHERE u.cupom_id = p_cupom.id AND u.cliente_id = p_cliente
           AND u.devolvido_em IS NULL) >= p_cupom.max_por_cliente THEN
        RETURN jsonb_build_object('motivo', 'ja_usado');
    END IF;

    v_desconto := CASE WHEN p_cupom.tipo = 'percentual' THEN round(v_base * p_cupom.valor / 100, 2)
                       ELSE p_cupom.valor END;
    v_desconto := LEAST(v_desconto, v_base);
    IF v_desconto < 0.01 THEN
        RETURN jsonb_build_object('motivo', CASE WHEN v_pacote THEN 'pacote_invalido' ELSE 'agendamento_invalido' END);
    END IF;
    RETURN jsonb_build_object('cupom_id', p_cupom.id, 'codigo', p_cupom.codigo, 'tipo', p_cupom.tipo,
                              'valor', p_cupom.valor, 'valor_original', v_base, 'desconto', v_desconto,
                              'total', v_base - v_desconto);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_cupom_clinica_regras(public.cupons_clinica, UUID, UUID, UUID, UUID, NUMERIC, UUID)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_clinica_regras(public.cupons_clinica, UUID, UUID, UUID, UUID, NUMERIC, UUID)
    TO service_role;

-- O agendamento primeiro (assim a resposta não diz se o código existe), depois
-- as regras do cupom. Mesmas respostas de antes, mais so_pacote.
CREATE OR REPLACE FUNCTION public.fn_cupom_clinica_checar(p_ag public.agendamentos, p_cupom public.cupons_clinica)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_ag.status NOT IN ('pendente', 'confirmado', 'concluido')
       OR p_ag.pacote_contratado_id IS NOT NULL OR COALESCE(p_ag.valor_total, 0) < 0.01 THEN
        RETURN jsonb_build_object('motivo', 'agendamento_invalido');
    END IF;
    IF COALESCE(p_ag.pago, false) OR COALESCE(p_ag.valor_pago, 0) > 0
       OR COALESCE(p_ag.valor_pago_online, 0) > 0 THEN
        RETURN jsonb_build_object('motivo', 'agendamento_pago');
    END IF;
    IF COALESCE(p_ag.desconto_valor, 0) > 0 THEN
        RETURN jsonb_build_object('motivo', 'outro_desconto');
    END IF;
    IF EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                WHERE t.agendamento_id = p_ag.id AND t.status = 'pendente') THEN
        RETURN jsonb_build_object('motivo', 'cobranca_pendente');
    END IF;
    IF EXISTS (SELECT 1 FROM public.cobranca_avulsa_itens i
                 JOIN public.cobrancas_avulsas c ON c.id = i.cobranca_id
                WHERE i.agendamento_id = p_ag.id AND c.status = 'aberta') THEN
        RETURN jsonb_build_object('motivo', 'em_link');
    END IF;
    RETURN public.fn_cupom_clinica_regras(p_cupom, p_ag.clinica_id, p_ag.cliente_id, p_ag.servico_id,
                                          NULL, p_ag.valor_total, p_ag.id);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_cupom_clinica_checar(public.agendamentos, public.cupons_clinica)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_clinica_checar(public.agendamentos, public.cupons_clinica) TO service_role;

-- ── 4. Prévia antes de agendar ou contratar ─────────────────────────────────
-- Para a própria cliente, na confirmação. Informe p_servico (avulso) ou
-- p_pacote (modelo do pacote). A base é o preço vigente do servidor. Não grava.
-- {ok: true, codigo, tipo, valor, valor_original, desconto, total} ou
-- {ok: false, motivo}.
CREATE OR REPLACE FUNCTION public.previa_cupom_clinica(
    p_clinica UUID,
    p_codigo  TEXT,
    p_servico UUID DEFAULT NULL,
    p_pacote  UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cupom public.cupons_clinica;
    v_base  NUMERIC;
    v_res   JSONB;
BEGIN
    IF auth.uid() IS NULL OR num_nonnulls(p_servico, p_pacote) <> 1 THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'alvo_invalido');
    END IF;
    IF p_pacote IS NOT NULL THEN
        SELECT public.fn_promo_vigente(t.valor_total, t.valor_promocional, t.data_inicio_promocao, t.data_fim_promocao)
          INTO v_base
          FROM public.pacotes_templates t
         WHERE t.id = p_pacote AND t.clinica_id = p_clinica AND t.ativo;
        IF NOT FOUND OR COALESCE(v_base, 0) < 0.01 THEN
            RETURN jsonb_build_object('ok', false, 'motivo', 'pacote_invalido');
        END IF;
    ELSE
        SELECT public.fn_preco_vigente_servico(s.id) INTO v_base
          FROM public.servicos s
         WHERE s.id = p_servico AND s.clinica_id = p_clinica AND s.ativo;
        IF NOT FOUND OR COALESCE(v_base, 0) < 0.01 THEN
            RETURN jsonb_build_object('ok', false, 'motivo', 'agendamento_invalido');
        END IF;
    END IF;
    SELECT * INTO v_cupom FROM public.cupons_clinica
     WHERE clinica_id = p_clinica AND codigo = upper(btrim(COALESCE(p_codigo, '')));
    v_res := public.fn_cupom_clinica_regras(v_cupom, p_clinica, auth.uid(), p_servico, p_pacote, v_base, NULL);
    IF v_res ? 'motivo' THEN
        RETURN jsonb_build_object('ok', false, 'motivo', v_res ->> 'motivo');
    END IF;
    RETURN (v_res - 'cupom_id') || jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.previa_cupom_clinica(UUID, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.previa_cupom_clinica(UUID, TEXT, UUID, UUID) TO authenticated, service_role;

-- ── 5. Aplicar no pacote ────────────────────────────────────────────────────
-- Grava o desconto no contrato (valor_pago = total) e o uso. Devolve o mesmo
-- que a prévia. A cliente do contrato ou quem tem caixa.
CREATE OR REPLACE FUNCTION public.aplicar_cupom_pacote(p_contrato UUID, p_codigo TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pc     public.pacotes_contratados;
    v_cupom  public.cupons_clinica;
    v_res    JSONB;
    v_codigo TEXT;
BEGIN
    SELECT * INTO v_pc FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR auth.uid() IS NULL
       OR NOT (v_pc.cliente_id = auth.uid() OR public.has_permissao(v_pc.clinica_id, 'caixa')) THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_pc.status <> 'ativo' OR v_pc.template_id IS NULL OR v_pc.sessoes_realizadas > 0
       OR COALESCE(v_pc.valor_pago, 0) < 0.01
       OR EXISTS (SELECT 1 FROM public.orcamentos o WHERE o.pacote_contratado_id = v_pc.id) THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_pc.pago OR v_pc.pago_online OR COALESCE(v_pc.valor_pago_online, 0) > 0 THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                WHERE t.pacote_contratado_id = v_pc.id AND t.status = 'pendente') THEN
        RAISE EXCEPTION '%', public.msg('cupom.cobranca_pendente') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cupons_clinica_usos u
                WHERE u.pacote_contratado_id = v_pc.id AND u.devolvido_em IS NULL) THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_com_cupom') USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_cupom FROM public.cupons_clinica
     WHERE clinica_id = v_pc.clinica_id AND codigo = upper(btrim(COALESCE(p_codigo, '')))
       FOR UPDATE;
    v_res := public.fn_cupom_clinica_regras(v_cupom, v_pc.clinica_id, v_pc.cliente_id, NULL,
                                            v_pc.template_id, v_pc.valor_pago, NULL);
    IF v_res ? 'motivo' THEN
        v_codigo := 'cupom.' || (v_res ->> 'motivo');
        RAISE EXCEPTION '%', public.msg(v_codigo) USING ERRCODE = 'check_violation';
    END IF;

    PERFORM set_config('app.cupom_clinica', 'on', true);
    UPDATE public.pacotes_contratados
       SET valor_pago = (v_res ->> 'total')::numeric
     WHERE id = v_pc.id;
    PERFORM set_config('app.cupom_clinica', 'off', true);

    INSERT INTO public.cupons_clinica_usos (cupom_id, clinica_id, cliente_id, pacote_contratado_id, codigo,
                                            valor_original, desconto, aplicado_por)
    VALUES (v_cupom.id, v_pc.clinica_id, v_pc.cliente_id, v_pc.id, v_cupom.codigo,
            (v_res ->> 'valor_original')::numeric, (v_res ->> 'desconto')::numeric, auth.uid());
    RETURN (v_res - 'cupom_id') || jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.aplicar_cupom_pacote(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aplicar_cupom_pacote(UUID, TEXT) TO authenticated, service_role;

-- ── 6. Gatilhos no contrato ─────────────────────────────────────────────────
-- Com o cupom, o valor do contrato só muda pelas funções daqui (nenhuma outra
-- função do servidor grava o valor_pago de um contrato que já existe).
CREATE OR REPLACE FUNCTION public.trg_ae_trava_cupom_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(current_setting('app.cupom_clinica', true), '') = 'on' THEN
        RETURN NEW;
    END IF;
    IF NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
       AND EXISTS (SELECT 1 FROM public.cupons_clinica_usos u
                    WHERE u.pacote_contratado_id = OLD.id AND u.devolvido_em IS NULL) THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_travado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_ae_trava_cupom_pacote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ae_trava_cupom_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_ae_trava_cupom_pacote
    BEFORE UPDATE OF valor_pago ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.trg_ae_trava_cupom_pacote();

-- Pacote cancelado sem pagamento: o uso volta.
CREATE OR REPLACE FUNCTION public.trg_cupom_pacote_devolver()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.cupons_clinica_usos
       SET devolvido_em = now(), devolvido_motivo = 'cancelado'
     WHERE pacote_contratado_id = NEW.id AND devolvido_em IS NULL;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_cupom_pacote_devolver() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cupom_pacote_devolver ON public.pacotes_contratados;
CREATE TRIGGER trg_cupom_pacote_devolver
    AFTER UPDATE OF status, pago ON public.pacotes_contratados
    FOR EACH ROW
    WHEN (NEW.status = 'cancelado' AND NOT NEW.pago AND NOT NEW.pago_online
          AND COALESCE(NEW.valor_pago_online, 0) = 0)
    EXECUTE FUNCTION public.trg_cupom_pacote_devolver();

-- ── 7. Criar e editar: onde vale ────────────────────────────────────────────
-- Três parâmetros novos no fim (com padrão): quem chama sem eles mantém o
-- cupom só no avulso.
DROP FUNCTION IF EXISTS public.salvar_cupom_clinica(UUID, UUID, TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, TEXT, BOOLEAN);
CREATE OR REPLACE FUNCTION public.salvar_cupom_clinica(
    p_clinica         UUID,
    p_id              UUID DEFAULT NULL,
    p_codigo          TEXT DEFAULT NULL,
    p_tipo            TEXT DEFAULT 'percentual',
    p_valor           NUMERIC DEFAULT NULL,
    p_inicio          DATE DEFAULT NULL,
    p_fim             DATE DEFAULT NULL,
    p_max_usos        INT DEFAULT NULL,
    p_max_por_cliente INT DEFAULT 1,
    p_primeira_visita BOOLEAN DEFAULT false,
    p_servicos        UUID[] DEFAULT NULL,
    p_cliente         UUID DEFAULT NULL,
    p_descricao       TEXT DEFAULT NULL,
    p_ativo           BOOLEAN DEFAULT true,
    p_vale_avulso     BOOLEAN DEFAULT true,
    p_vale_pacote     BOOLEAN DEFAULT false,
    p_pacotes         UUID[] DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_codigo   TEXT := upper(btrim(COALESCE(p_codigo, '')));
    v_inicio   DATE := COALESCE(p_inicio, public.fn_hoje_sp());
    v_avulso   BOOLEAN := COALESCE(p_vale_avulso, true);
    v_pacote   BOOLEAN := COALESCE(p_vale_pacote, false);
    v_servicos UUID[] := CASE WHEN cardinality(p_servicos) > 0
                              THEN ARRAY(SELECT DISTINCT unnest(p_servicos)) END;
    v_pacotes  UUID[] := CASE WHEN COALESCE(p_vale_pacote, false) AND cardinality(p_pacotes) > 0
                              THEN ARRAY(SELECT DISTINCT unnest(p_pacotes)) END;
    v_atual    public.cupons_clinica;
    v_id       UUID;
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('cupom.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_codigo !~ '^[A-Z0-9]{3,20}$' THEN
        RAISE EXCEPTION '%', public.msg('cupom.codigo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF p_tipo IS NULL OR p_tipo NOT IN ('percentual', 'reais') OR p_valor IS NULL
       OR round(p_valor, 2) < 0.01 OR round(p_valor, 2) > 99999.99
       OR (p_tipo = 'percentual' AND p_valor > 100) THEN
        RAISE EXCEPTION '%', public.msg('cupom.valor_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF p_fim IS NOT NULL AND p_fim < v_inicio THEN
        RAISE EXCEPTION '%', public.msg('cupom.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF (p_max_usos IS NOT NULL AND (p_max_usos < 1 OR p_max_usos > 100000))
       OR (p_max_por_cliente IS NOT NULL AND (p_max_por_cliente < 1 OR p_max_por_cliente > 1000)) THEN
        RAISE EXCEPTION '%', public.msg('cupom.limite_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF NOT (v_avulso OR v_pacote) THEN
        RAISE EXCEPTION '%', public.msg('cupom.onde_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_servicos IS NOT NULL AND (cardinality(v_servicos) > 200 OR EXISTS (
        SELECT 1 FROM unnest(v_servicos) s(id)
         WHERE NOT EXISTS (SELECT 1 FROM public.servicos sv WHERE sv.id = s.id AND sv.clinica_id = p_clinica))) THEN
        RAISE EXCEPTION '%', public.msg('cupom.servico_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_pacotes IS NOT NULL AND (cardinality(v_pacotes) > 200 OR EXISTS (
        SELECT 1 FROM unnest(v_pacotes) p(id)
         WHERE NOT EXISTS (SELECT 1 FROM public.pacotes_templates t WHERE t.id = p.id AND t.clinica_id = p_clinica))) THEN
        RAISE EXCEPTION '%', public.msg('cupom.pacote_lista_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_cliente IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.clinica_clientes cc WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
        RAISE EXCEPTION '%', public.msg('cupom.cliente_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF char_length(COALESCE(p_descricao, '')) > 200 THEN
        RAISE EXCEPTION '%', public.msg('cupom.textos_longos') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cupons_clinica c
                WHERE c.clinica_id = p_clinica AND c.codigo = v_codigo AND c.id IS DISTINCT FROM p_id) THEN
        RAISE EXCEPTION '%', public.msg('cupom.codigo_repetido') USING ERRCODE = 'unique_violation';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.cupons_clinica (clinica_id, codigo, descricao, tipo, valor, inicio, fim, max_usos,
                                           max_por_cliente, primeira_visita, servicos_ids, cliente_id, ativo,
                                           criado_por, vale_avulso, vale_pacote, pacotes_ids)
        VALUES (p_clinica, v_codigo, public.fn_texto_ou_nulo(p_descricao), p_tipo, round(p_valor, 2), v_inicio,
                p_fim, p_max_usos, p_max_por_cliente, COALESCE(p_primeira_visita, false), v_servicos, p_cliente,
                COALESCE(p_ativo, true), auth.uid(), v_avulso, v_pacote, v_pacotes)
        RETURNING id INTO v_id;
        RETURN v_id;
    END IF;

    SELECT * INTO v_atual FROM public.cupons_clinica WHERE id = p_id AND clinica_id = p_clinica FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('cupom.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF (v_atual.codigo <> v_codigo OR v_atual.tipo <> p_tipo OR v_atual.valor <> round(p_valor, 2))
       AND EXISTS (SELECT 1 FROM public.cupons_clinica_usos u WHERE u.cupom_id = p_id) THEN
        RAISE EXCEPTION '%', public.msg('cupom.uso_trava') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.cupons_clinica
       SET codigo = v_codigo, descricao = public.fn_texto_ou_nulo(p_descricao), tipo = p_tipo,
           valor = round(p_valor, 2), inicio = v_inicio, fim = p_fim, max_usos = p_max_usos,
           max_por_cliente = p_max_por_cliente, primeira_visita = COALESCE(p_primeira_visita, false),
           servicos_ids = v_servicos, cliente_id = p_cliente, ativo = COALESCE(p_ativo, true),
           vale_avulso = v_avulso, vale_pacote = v_pacote, pacotes_ids = v_pacotes,
           atualizado_em = now()
     WHERE id = p_id;
    RETURN p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_cupom_clinica(UUID, UUID, TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, UUID[])
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_cupom_clinica(UUID, UUID, TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, UUID[])
    TO authenticated, service_role;

-- ── 8. Resumo: o faturado soma os pacotes ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.cupons_clinica_resumo(p_clinica UUID)
RETURNS TABLE (cupom_id UUID, usos INT, desconto NUMERIC, faturado NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('cupom.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN QUERY
    SELECT c.id,
           count(u.id)::INT,
           COALESCE(sum(u.desconto), 0)::NUMERIC,
           (COALESCE(sum(a.valor_total) FILTER (WHERE a.status <> 'cancelado'), 0)
            + COALESCE(sum(pc.valor_pago) FILTER (WHERE pc.status <> 'cancelado'), 0))::NUMERIC
      FROM public.cupons_clinica c
      LEFT JOIN public.cupons_clinica_usos u ON u.cupom_id = c.id AND u.devolvido_em IS NULL
      LEFT JOIN public.agendamentos a ON a.id = u.agendamento_id
      LEFT JOIN public.pacotes_contratados pc ON pc.id = u.pacote_contratado_id
     WHERE c.clinica_id = p_clinica
     GROUP BY c.id;
END;
$$;
REVOKE ALL ON FUNCTION public.cupons_clinica_resumo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cupons_clinica_resumo(UUID) TO authenticated, service_role;
