-- ============================================================================
-- Item 12.8, PR A: cupom da clínica para as clientes (banco).
--
-- A clínica cria um cupom com código (ex.: VERAO10) e a cliente usa no
-- agendamento de um serviço avulso, antes de pagar (online ou na clínica). A
-- clínica também aplica no caixa. O desconto vai para os campos de desconto
-- do agendamento, como a recompensa da fidelidade: o process-payment cobra o
-- valor_total já com desconto e a comissão sai do valor com desconto. Nenhuma
-- Edge Function muda.
--
-- Regras (escopo aprovado em 20/12/2026):
--   * criam, editam e excluem o admin e quem tem a permissão "financeiro";
--     sem trava de plano;
--   * vale só no agendamento de serviço avulso (sem pacote), não pago, sem
--     valor pago e sem outro desconto (não soma com a fidelidade);
--   * aplica a própria cliente ou quem tem a permissão "caixa";
--   * sem cobrança online pendente e fora de link de pagamento aberto (os dois
--     guardam o valor de antes);
--   * limites: validade (de/até, dia de Brasília), usos no total, usos por
--     cliente (padrão 1), só para a primeira visita, serviços e uma cliente só;
--   * depois do primeiro uso, código, tipo e valor não mudam;
--   * o uso volta quando o agendamento fica cancelado sem valor pago (também
--     quando o estorno zera o valor de um cancelado) e quando o cupom é tirado;
--   * com o cupom aplicado, o desconto do agendamento só muda pelas funções
--     daqui (gatilho trg_ae_trava_cupom_clinica).
--
-- Teste: supabase/tests/cupom_clinica.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cupons_clinica (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id       UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    codigo           TEXT NOT NULL CHECK (codigo ~ '^[A-Z0-9]{3,20}$'),
    descricao        TEXT CHECK (descricao IS NULL OR char_length(descricao) <= 200),
    tipo             TEXT NOT NULL CHECK (tipo IN ('percentual', 'reais')),
    valor            NUMERIC(10,2) NOT NULL CHECK (valor > 0),
    inicio           DATE NOT NULL,
    fim              DATE,
    max_usos         INT CHECK (max_usos IS NULL OR max_usos BETWEEN 1 AND 100000),
    max_por_cliente  INT DEFAULT 1 CHECK (max_por_cliente IS NULL OR max_por_cliente BETWEEN 1 AND 1000),
    primeira_visita  BOOLEAN NOT NULL DEFAULT false,
    servicos_ids     UUID[] CHECK (servicos_ids IS NULL OR cardinality(servicos_ids) BETWEEN 1 AND 200),
    cliente_id       UUID REFERENCES public.perfis(id) ON DELETE CASCADE,
    ativo            BOOLEAN NOT NULL DEFAULT true,
    criado_por       UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_cupons_clinica_valor CHECK (tipo = 'reais' OR valor <= 100),
    CONSTRAINT chk_cupons_clinica_periodo CHECK (fim IS NULL OR fim >= inicio)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cupons_clinica_codigo ON public.cupons_clinica (clinica_id, codigo);
CREATE INDEX IF NOT EXISTS idx_cupons_clinica_lista ON public.cupons_clinica (clinica_id, ativo, criado_em DESC);

-- Uma linha por uso. devolvido_em marca o uso que voltou (agendamento
-- cancelado ou cupom tirado); a linha fica para o histórico.
CREATE TABLE IF NOT EXISTS public.cupons_clinica_usos (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cupom_id         UUID NOT NULL REFERENCES public.cupons_clinica(id) ON DELETE CASCADE,
    clinica_id       UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id       UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    agendamento_id   UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    codigo           TEXT NOT NULL,
    valor_original   NUMERIC(10,2) NOT NULL CHECK (valor_original > 0),
    desconto         NUMERIC(10,2) NOT NULL CHECK (desconto > 0),
    aplicado_por     UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    devolvido_em     TIMESTAMPTZ,
    devolvido_motivo TEXT CHECK (devolvido_motivo IS NULL OR devolvido_motivo IN ('cancelado', 'removido')),
    CONSTRAINT chk_cupons_clinica_usos_devolvido CHECK ((devolvido_em IS NULL) = (devolvido_motivo IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cupons_clinica_usos_agendamento
    ON public.cupons_clinica_usos (agendamento_id) WHERE devolvido_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_cupons_clinica_usos_cupom
    ON public.cupons_clinica_usos (cupom_id, cliente_id) WHERE devolvido_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_cupons_clinica_usos_lista
    ON public.cupons_clinica_usos (cupom_id, criado_em DESC);

-- ── 2. Quem lê ──────────────────────────────────────────────────────────────
-- A escrita é só pelas funções. A cliente não lê os cupons da clínica (só
-- usa pelo código); lê os próprios usos, para a tela mostrar o cupom aplicado.
ALTER TABLE public.cupons_clinica      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupons_clinica_usos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cupons_clinica, public.cupons_clinica_usos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cupons_clinica, public.cupons_clinica_usos TO authenticated;
GRANT ALL ON public.cupons_clinica, public.cupons_clinica_usos TO service_role;

DROP POLICY IF EXISTS "CuponsClinica: ver" ON public.cupons_clinica;
CREATE POLICY "CuponsClinica: ver" ON public.cupons_clinica
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'financeiro'));

DROP POLICY IF EXISTS "CuponsClinicaUsos: ver" ON public.cupons_clinica_usos;
CREATE POLICY "CuponsClinicaUsos: ver" ON public.cupons_clinica_usos
    FOR SELECT TO authenticated
    USING (cliente_id = auth.uid()
           OR public.has_permissao(clinica_id, 'financeiro')
           OR public.has_permissao(clinica_id, 'caixa'));

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('cupom.sem_permissao', 'Só o admin e quem tem a permissão Financeiro criam e editam cupons.'),
    ('cupom.nao_encontrado', 'Cupom não encontrado. Confira o código.'),
    ('cupom.codigo_invalido', 'O código vai de 3 a 20 letras ou números, sem espaço.'),
    ('cupom.codigo_repetido', 'Já existe um cupom com este código na clínica.'),
    ('cupom.valor_invalido', 'O desconto vai de 0,01% a 100% ou de R$ 0,01 a R$ 99.999,99.'),
    ('cupom.periodo_invalido', 'Confira as datas: o fim não pode ser antes do início.'),
    ('cupom.limite_invalido', 'Confira os limites: usos no total de 1 a 100.000 e por cliente de 1 a 1.000.'),
    ('cupom.servico_invalido', 'Escolha serviços desta clínica (até 200).'),
    ('cupom.cliente_invalida', 'Escolha uma cliente desta clínica.'),
    ('cupom.textos_longos', 'A descrição vai até 200 letras.'),
    ('cupom.uso_trava', 'Este cupom já foi usado: o código, o tipo e o valor não mudam. Crie outro cupom.'),
    ('cupom.exclui_com_uso', 'Este cupom tem usos. Desative em vez de excluir.'),
    ('cupom.inativo', 'Este cupom não está ativo.'),
    ('cupom.ainda_nao_vale', 'Este cupom ainda não começou a valer.'),
    ('cupom.vencido', 'Este cupom venceu.'),
    ('cupom.esgotado', 'Este cupom já atingiu o limite de usos.'),
    ('cupom.ja_usado', 'Você já usou este cupom o número de vezes permitido.'),
    ('cupom.so_primeira_visita', 'Este cupom é só para a primeira visita à clínica.'),
    ('cupom.outro_servico', 'Este cupom não vale para este serviço.'),
    ('cupom.agendamento_invalido', 'O cupom vale para agendamento de serviço avulso, marcado ou concluído e com valor a pagar.'),
    ('cupom.agendamento_pago', 'Este agendamento já tem pagamento. O cupom só entra antes de pagar.'),
    ('cupom.outro_desconto', 'Este agendamento já tem um desconto. Os descontos não se somam.'),
    ('cupom.cobranca_pendente', 'Há uma cobrança online em aberto para este agendamento. Troque a forma de pagamento antes de mexer no cupom.'),
    ('cupom.em_link', 'Este agendamento está num link de pagamento aberto. Cancele o link antes de mexer no cupom.'),
    ('cupom.sem_cupom', 'Este agendamento não tem cupom.'),
    ('cupom.desconto_travado', 'Este agendamento tem um cupom. Tire o cupom antes de mudar o desconto ou o valor.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Criar e editar ───────────────────────────────────────────────────────
-- p_id nulo cria. Devolve o id. O código é guardado em maiúsculas.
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
    p_ativo           BOOLEAN DEFAULT true
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_codigo   TEXT := upper(btrim(COALESCE(p_codigo, '')));
    v_inicio   DATE := COALESCE(p_inicio, public.fn_hoje_sp());
    v_servicos UUID[] := CASE WHEN cardinality(p_servicos) > 0
                              THEN ARRAY(SELECT DISTINCT unnest(p_servicos)) END;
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
    IF v_servicos IS NOT NULL AND (cardinality(v_servicos) > 200 OR EXISTS (
        SELECT 1 FROM unnest(v_servicos) s(id)
         WHERE NOT EXISTS (SELECT 1 FROM public.servicos sv WHERE sv.id = s.id AND sv.clinica_id = p_clinica))) THEN
        RAISE EXCEPTION '%', public.msg('cupom.servico_invalido') USING ERRCODE = 'check_violation';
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
                                           criado_por)
        VALUES (p_clinica, v_codigo, public.fn_texto_ou_nulo(p_descricao), p_tipo, round(p_valor, 2), v_inicio,
                p_fim, p_max_usos, p_max_por_cliente, COALESCE(p_primeira_visita, false), v_servicos, p_cliente,
                COALESCE(p_ativo, true), auth.uid())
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
           atualizado_em = now()
     WHERE id = p_id;
    RETURN p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_cupom_clinica(UUID, UUID, TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, TEXT, BOOLEAN)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_cupom_clinica(UUID, UUID, TEXT, TEXT, NUMERIC, DATE, DATE, INT, INT, BOOLEAN, UUID[], UUID, TEXT, BOOLEAN)
    TO authenticated, service_role;

-- Excluir só sem uso ativo (os devolvidos vão junto). Com uso, desative.
CREATE OR REPLACE FUNCTION public.excluir_cupom_clinica(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.cupons_clinica;
BEGIN
    SELECT * INTO v FROM public.cupons_clinica WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(v.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('cupom.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('cupom.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cupons_clinica_usos u WHERE u.cupom_id = p_id AND u.devolvido_em IS NULL) THEN
        RAISE EXCEPTION '%', public.msg('cupom.exclui_com_uso') USING ERRCODE = 'check_violation';
    END IF;
    DELETE FROM public.cupons_clinica WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_cupom_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_cupom_clinica(UUID) TO authenticated, service_role;

-- ── 5. Conferir um código num agendamento ───────────────────────────────────
-- Uso interno. Devolve {motivo} quando não vale, ou {cupom_id, codigo, tipo,
-- valor, valor_original, desconto, total}. Não confere quem pede.
CREATE OR REPLACE FUNCTION public.fn_cupom_clinica_checar(p_ag public.agendamentos, p_cupom public.cupons_clinica)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje     DATE := public.fn_hoje_sp();
    v_base     NUMERIC := COALESCE(p_ag.valor_total, 0);
    v_desconto NUMERIC;
BEGIN
    -- O agendamento primeiro: assim a resposta não diz se o código existe.
    IF p_ag.status NOT IN ('pendente', 'confirmado', 'concluido')
       OR p_ag.pacote_contratado_id IS NOT NULL OR v_base < 0.01 THEN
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

    -- Cupom de outra cliente responde como não encontrado.
    IF p_cupom.id IS NULL OR p_cupom.clinica_id <> p_ag.clinica_id
       OR (p_cupom.cliente_id IS NOT NULL AND p_cupom.cliente_id <> p_ag.cliente_id) THEN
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
    IF p_cupom.servicos_ids IS NOT NULL AND NOT (p_ag.servico_id = ANY (p_cupom.servicos_ids)) THEN
        RETURN jsonb_build_object('motivo', 'outro_servico');
    END IF;
    IF p_cupom.primeira_visita AND EXISTS (
        SELECT 1 FROM public.agendamentos a
         WHERE a.clinica_id = p_ag.clinica_id AND a.cliente_id = p_ag.cliente_id
           AND a.status = 'concluido' AND a.id <> p_ag.id) THEN
        RETURN jsonb_build_object('motivo', 'so_primeira_visita');
    END IF;
    IF p_cupom.max_usos IS NOT NULL AND (
        SELECT count(*) FROM public.cupons_clinica_usos u
         WHERE u.cupom_id = p_cupom.id AND u.devolvido_em IS NULL) >= p_cupom.max_usos THEN
        RETURN jsonb_build_object('motivo', 'esgotado');
    END IF;
    IF p_cupom.max_por_cliente IS NOT NULL AND (
        SELECT count(*) FROM public.cupons_clinica_usos u
         WHERE u.cupom_id = p_cupom.id AND u.cliente_id = p_ag.cliente_id
           AND u.devolvido_em IS NULL) >= p_cupom.max_por_cliente THEN
        RETURN jsonb_build_object('motivo', 'ja_usado');
    END IF;

    v_desconto := CASE WHEN p_cupom.tipo = 'percentual' THEN round(v_base * p_cupom.valor / 100, 2)
                       ELSE p_cupom.valor END;
    v_desconto := LEAST(v_desconto, v_base);
    IF v_desconto < 0.01 THEN
        RETURN jsonb_build_object('motivo', 'agendamento_invalido');
    END IF;
    RETURN jsonb_build_object('cupom_id', p_cupom.id, 'codigo', p_cupom.codigo, 'tipo', p_cupom.tipo,
                              'valor', p_cupom.valor, 'valor_original', v_base, 'desconto', v_desconto,
                              'total', v_base - v_desconto);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_cupom_clinica_checar(public.agendamentos, public.cupons_clinica)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_clinica_checar(public.agendamentos, public.cupons_clinica) TO service_role;

-- O agendamento visível para quem pede: a própria cliente ou quem tem caixa.
CREATE OR REPLACE FUNCTION public.fn_cupom_clinica_pode(p_ag public.agendamentos)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_ag.id IS NOT NULL AND auth.uid() IS NOT NULL
       AND (p_ag.cliente_id = auth.uid() OR public.has_permissao(p_ag.clinica_id, 'caixa'));
$$;
REVOKE ALL ON FUNCTION public.fn_cupom_clinica_pode(public.agendamentos) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_clinica_pode(public.agendamentos) TO service_role;

-- Prévia para a tela: {ok: true, codigo, tipo, valor, valor_original,
-- desconto, total} ou {ok: false, motivo}. Não grava nada.
CREATE OR REPLACE FUNCTION public.validar_cupom_clinica(p_agendamento UUID, p_codigo TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag    public.agendamentos;
    v_cupom public.cupons_clinica;
    v_res   JSONB;
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT public.fn_cupom_clinica_pode(v_ag) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'agendamento_invalido');
    END IF;
    SELECT * INTO v_cupom FROM public.cupons_clinica
     WHERE clinica_id = v_ag.clinica_id AND codigo = upper(btrim(COALESCE(p_codigo, '')));
    v_res := public.fn_cupom_clinica_checar(v_ag, v_cupom);
    IF v_res ? 'motivo' THEN
        RETURN jsonb_build_object('ok', false, 'motivo', v_res ->> 'motivo');
    END IF;
    RETURN (v_res - 'cupom_id') || jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.validar_cupom_clinica(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_cupom_clinica(UUID, TEXT) TO authenticated, service_role;

-- ── 6. Aplicar e tirar ──────────────────────────────────────────────────────
-- Aplica e devolve o mesmo que a prévia (com ok: true). O cupom fica travado
-- (FOR UPDATE) para o último uso não ser contado duas vezes.
CREATE OR REPLACE FUNCTION public.aplicar_cupom_clinica(p_agendamento UUID, p_codigo TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag    public.agendamentos;
    v_cupom  public.cupons_clinica;
    v_res    JSONB;
    v_codigo TEXT;
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT public.fn_cupom_clinica_pode(v_ag) THEN
        RAISE EXCEPTION '%', public.msg('cupom.agendamento_invalido') USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_cupom FROM public.cupons_clinica
     WHERE clinica_id = v_ag.clinica_id AND codigo = upper(btrim(COALESCE(p_codigo, '')))
       FOR UPDATE;
    v_res := public.fn_cupom_clinica_checar(v_ag, v_cupom);
    IF v_res ? 'motivo' THEN
        v_codigo := 'cupom.' || (v_res ->> 'motivo');
        RAISE EXCEPTION '%', public.msg(v_codigo) USING ERRCODE = 'check_violation';
    END IF;

    PERFORM set_config('app.cupom_clinica', 'on', true);
    UPDATE public.agendamentos
       SET valor_original        = (v_res ->> 'valor_original')::numeric,
           desconto_valor        = (v_res ->> 'desconto')::numeric,
           desconto_tipo         = v_cupom.tipo,
           desconto_motivo       = 'Cupom ' || v_cupom.codigo,
           desconto_aplicado_por = auth.uid(),
           desconto_aplicado_em  = now(),
           valor_total           = (v_res ->> 'total')::numeric
     WHERE id = v_ag.id;
    PERFORM set_config('app.cupom_clinica', 'off', true);

    INSERT INTO public.cupons_clinica_usos (cupom_id, clinica_id, cliente_id, agendamento_id, codigo,
                                            valor_original, desconto, aplicado_por)
    VALUES (v_cupom.id, v_ag.clinica_id, v_ag.cliente_id, v_ag.id, v_cupom.codigo,
            (v_res ->> 'valor_original')::numeric, (v_res ->> 'desconto')::numeric, auth.uid());
    RETURN (v_res - 'cupom_id') || jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.aplicar_cupom_clinica(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aplicar_cupom_clinica(UUID, TEXT) TO authenticated, service_role;

-- Tira o cupom antes de pagar: o valor volta ao de antes e o uso volta.
CREATE OR REPLACE FUNCTION public.remover_cupom_clinica(p_agendamento UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag  public.agendamentos;
    v_uso public.cupons_clinica_usos;
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT public.fn_cupom_clinica_pode(v_ag) THEN
        RAISE EXCEPTION '%', public.msg('cupom.agendamento_invalido') USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_uso FROM public.cupons_clinica_usos
     WHERE agendamento_id = v_ag.id AND devolvido_em IS NULL FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('cupom.sem_cupom') USING ERRCODE = 'no_data_found';
    END IF;
    IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
       OR COALESCE(v_ag.valor_pago_online, 0) > 0 THEN
        RAISE EXCEPTION '%', public.msg('cupom.agendamento_pago') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                WHERE t.agendamento_id = v_ag.id AND t.status = 'pendente') THEN
        RAISE EXCEPTION '%', public.msg('cupom.cobranca_pendente') USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cobranca_avulsa_itens i
                 JOIN public.cobrancas_avulsas c ON c.id = i.cobranca_id
                WHERE i.agendamento_id = v_ag.id AND c.status = 'aberta') THEN
        RAISE EXCEPTION '%', public.msg('cupom.em_link') USING ERRCODE = 'check_violation';
    END IF;

    PERFORM set_config('app.cupom_clinica', 'on', true);
    UPDATE public.agendamentos
       SET valor_total           = COALESCE(valor_original, valor_total + COALESCE(desconto_valor, 0)),
           valor_original        = NULL,
           desconto_valor        = 0,
           desconto_tipo         = NULL,
           desconto_motivo       = NULL,
           desconto_aplicado_por = NULL,
           desconto_aplicado_em  = NULL
     WHERE id = v_ag.id;
    PERFORM set_config('app.cupom_clinica', 'off', true);

    UPDATE public.cupons_clinica_usos
       SET devolvido_em = now(), devolvido_motivo = 'removido'
     WHERE id = v_uso.id;
END;
$$;
REVOKE ALL ON FUNCTION public.remover_cupom_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remover_cupom_clinica(UUID) TO authenticated, service_role;

-- ── 7. Gatilhos no agendamento ──────────────────────────────────────────────
-- "ae": depois das guardas (aa a ad), que já zeram o que quem não tem caixa
-- tentou mudar. Com o cupom aplicado, o desconto e o valor só mudam pelas
-- funções daqui. Agendamento cancelado com o uso já devolvido fica livre.
CREATE OR REPLACE FUNCTION public.trg_ae_trava_cupom_clinica()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(current_setting('app.cupom_clinica', true), '') = 'on' THEN
        RETURN NEW;
    END IF;
    IF (NEW.desconto_valor IS DISTINCT FROM OLD.desconto_valor
        OR NEW.valor_original IS DISTINCT FROM OLD.valor_original
        OR NEW.valor_total IS DISTINCT FROM OLD.valor_total)
       AND EXISTS (SELECT 1 FROM public.cupons_clinica_usos u
                    WHERE u.agendamento_id = OLD.id AND u.devolvido_em IS NULL) THEN
        RAISE EXCEPTION '%', public.msg('cupom.desconto_travado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_ae_trava_cupom_clinica() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ae_trava_cupom_clinica ON public.agendamentos;
CREATE TRIGGER trg_ae_trava_cupom_clinica
    BEFORE UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.trg_ae_trava_cupom_clinica();

-- Cancelado sem valor pago: o uso volta. Vale também quando o estorno zera o
-- valor de um agendamento que já estava cancelado.
CREATE OR REPLACE FUNCTION public.trg_cupom_clinica_devolver()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'cancelado' AND COALESCE(NEW.valor_pago, 0) = 0 THEN
        UPDATE public.cupons_clinica_usos
           SET devolvido_em = now(), devolvido_motivo = 'cancelado'
         WHERE agendamento_id = NEW.id AND devolvido_em IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_cupom_clinica_devolver() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cupom_clinica_devolver ON public.agendamentos;
CREATE TRIGGER trg_cupom_clinica_devolver
    AFTER UPDATE OF status, valor_pago ON public.agendamentos
    FOR EACH ROW
    WHEN (NEW.status = 'cancelado' AND COALESCE(NEW.valor_pago, 0) = 0)
    EXECUTE FUNCTION public.trg_cupom_clinica_devolver();

-- ── 8. Resumo para a lista e o detalhe ──────────────────────────────────────
-- Usos ativos, desconto dado e o valor dos atendimentos com o cupom (sem os
-- cancelados).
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
           COALESCE(sum(a.valor_total) FILTER (WHERE a.status <> 'cancelado'), 0)::NUMERIC
      FROM public.cupons_clinica c
      LEFT JOIN public.cupons_clinica_usos u ON u.cupom_id = c.id AND u.devolvido_em IS NULL
      LEFT JOIN public.agendamentos a ON a.id = u.agendamento_id
     WHERE c.clinica_id = p_clinica
     GROUP BY c.id;
END;
$$;
REVOKE ALL ON FUNCTION public.cupons_clinica_resumo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cupons_clinica_resumo(UUID) TO authenticated, service_role;
