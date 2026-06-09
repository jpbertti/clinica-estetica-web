-- ============================================================================
-- Migration: Programa de Fidelidade (pontos + recompensas) por clínica
-- ----------------------------------------------------------------------------
-- Modelo: cada clínica configura como o cliente ACUMULA (pontos por R$ e/ou por
-- atendimento, opcional em produtos/pacotes) e um CATÁLOGO de recompensas
-- (desconto %, crédito R$, serviço/produto grátis, brinde). Pontos são por
-- clínica (cliente é global) → tudo por (clinica_id, cliente_id).
--
-- Ganho é creditado por TRIGGER quando o atendimento fica concluído + pago
-- (idempotente). Resgate/ajuste via RPC SECURITY DEFINER (integridade do saldo).
--
-- Idempotente: pode ser reaplicada.
-- ============================================================================

-- ---------- Tabelas ----------
CREATE TABLE IF NOT EXISTS public.fidelidade_config (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo                   BOOLEAN NOT NULL DEFAULT false,
    pontos_por_real         NUMERIC(10,2) NOT NULL DEFAULT 0,   -- ex.: 1 ponto por R$1
    pontos_por_atendimento  INT NOT NULL DEFAULT 0,             -- pontos fixos por atendimento concluído
    inclui_produtos         BOOLEAN NOT NULL DEFAULT false,
    inclui_pacotes          BOOLEAN NOT NULL DEFAULT false,
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fidelidade_recompensas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo          TEXT NOT NULL,
    descricao       TEXT,
    pontos_custo    INT NOT NULL DEFAULT 0,
    tipo            TEXT NOT NULL DEFAULT 'desconto_percentual'
                    CHECK (tipo IN ('desconto_percentual','credito_reais','servico_gratis','produto_gratis','brinde')),
    valor           NUMERIC(10,2),                              -- % (desconto) ou R$ (crédito)
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    produto_id      UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
    ativo           BOOLEAN NOT NULL DEFAULT true,
    ordem           INT NOT NULL DEFAULT 0,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fid_recomp_clinica ON public.fidelidade_recompensas(clinica_id, ativo);

CREATE TABLE IF NOT EXISTS public.fidelidade_transacoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    pontos          INT NOT NULL,                               -- +ganho / -resgate / ±ajuste
    tipo            TEXT NOT NULL CHECK (tipo IN ('ganho','resgate','ajuste')),
    origem          TEXT NOT NULL DEFAULT 'manual'
                    CHECK (origem IN ('agendamento','produto','pacote','manual','resgate')),
    agendamento_id  UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    recompensa_id   UUID REFERENCES public.fidelidade_recompensas(id) ON DELETE SET NULL,
    ref_id          UUID,                                       -- id da origem (venda/pacote) p/ idempotência
    descricao       TEXT,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fid_trans_cli ON public.fidelidade_transacoes(clinica_id, cliente_id);

-- ---------- View de saldo (respeita RLS das transações) ----------
CREATE OR REPLACE VIEW public.v_fidelidade_saldos
WITH (security_invoker = true) AS
SELECT clinica_id, cliente_id, COALESCE(SUM(pontos), 0)::INT AS saldo
FROM public.fidelidade_transacoes
GROUP BY clinica_id, cliente_id;

-- ---------- RLS ----------
ALTER TABLE public.fidelidade_config       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fidelidade_recompensas  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fidelidade_transacoes   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Fid cfg: leitura" ON public.fidelidade_config;
CREATE POLICY "Fid cfg: leitura" ON public.fidelidade_config FOR SELECT USING (true);
DROP POLICY IF EXISTS "Fid cfg: admin gerencia" ON public.fidelidade_config;
CREATE POLICY "Fid cfg: admin gerencia" ON public.fidelidade_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Fid recomp: leitura" ON public.fidelidade_recompensas;
CREATE POLICY "Fid recomp: leitura" ON public.fidelidade_recompensas FOR SELECT USING (true);
DROP POLICY IF EXISTS "Fid recomp: admin gerencia" ON public.fidelidade_recompensas;
CREATE POLICY "Fid recomp: admin gerencia" ON public.fidelidade_recompensas
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- Transações: leitura pelo próprio cliente ou pela equipe da clínica.
-- Escrita só via triggers/RPCs (SECURITY DEFINER) — sem policy de INSERT/UPDATE.
DROP POLICY IF EXISTS "Fid trans: leitura" ON public.fidelidade_transacoes;
CREATE POLICY "Fid trans: leitura" ON public.fidelidade_transacoes
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ---------- Notificação de pontos ganhos (bilíngue via metadata.i18n) ----------
CREATE OR REPLACE FUNCTION public.fn_fidelidade_notificar(p_user UUID, p_clinica UUID, p_pts INT)
RETURNS VOID AS $$
DECLARE v_nome TEXT;
BEGIN
    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (
        p_user, p_clinica,
        'Você ganhou pontos!',
        '+' || p_pts || ' pontos' || COALESCE(' em ' || v_nome, '') || '.',
        'fidelidade',
        jsonb_build_object('i18n', jsonb_build_object(
            'titleKey', 'notif.points.title',
            'msgKey', 'notif.points.msg',
            'params', jsonb_build_object('pontos', p_pts, 'clinica', COALESCE(v_nome, ''))
        ))
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ---------- Ganho: atendimento concluído + pago ----------
CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_cfg   RECORD;
    v_pts   INT;
BEGIN
    IF NEW.status <> 'concluido' OR COALESCE(NEW.pago, false) = false THEN
        RETURN NEW;
    END IF;
    IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;

    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false THEN RETURN NEW; END IF;

    -- Idempotência: não credita duas vezes o mesmo atendimento.
    IF EXISTS (
        SELECT 1 FROM public.fidelidade_transacoes
        WHERE tipo = 'ganho' AND origem = 'agendamento' AND agendamento_id = NEW.id
    ) THEN
        RETURN NEW;
    END IF;

    v_pts := FLOOR(COALESCE(NEW.valor_total, 0) * v_cfg.pontos_por_real)::INT + COALESCE(v_cfg.pontos_por_atendimento, 0);
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, descricao)
        VALUES
            (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'agendamento', NEW.id, 'Atendimento concluído');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_fidelidade_ganho_agendamento ON public.agendamentos;
CREATE TRIGGER trg_fidelidade_ganho_agendamento
AFTER INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_agendamento();

-- ---------- Ganho: venda de produto (se inclui_produtos) ----------
CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_cfg   RECORD;
    v_pts   INT;
BEGIN
    IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false OR v_cfg.inclui_produtos = false THEN RETURN NEW; END IF;
    IF EXISTS (
        SELECT 1 FROM public.fidelidade_transacoes
        WHERE origem = 'produto' AND ref_id = NEW.id
    ) THEN RETURN NEW; END IF;

    v_pts := FLOOR(COALESCE(NEW.valor_total, 0) * v_cfg.pontos_por_real)::INT;
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
        VALUES
            (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'produto', NEW.id, 'Compra de produto');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_fidelidade_ganho_produto ON public.vendas_produtos;
CREATE TRIGGER trg_fidelidade_ganho_produto
AFTER INSERT ON public.vendas_produtos
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_produto();

-- ---------- Ganho: contratação de pacote pago (se inclui_pacotes) ----------
CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_cfg   RECORD;
    v_pts   INT;
BEGIN
    IF COALESCE(NEW.pago, false) = false OR NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false OR v_cfg.inclui_pacotes = false THEN RETURN NEW; END IF;
    IF EXISTS (
        SELECT 1 FROM public.fidelidade_transacoes
        WHERE origem = 'pacote' AND ref_id = NEW.id
    ) THEN RETURN NEW; END IF;

    v_pts := FLOOR(COALESCE(NEW.valor_pago, 0) * v_cfg.pontos_por_real)::INT;
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes
            (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
        VALUES
            (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'pacote', NEW.id, 'Contratação de pacote');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_fidelidade_ganho_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_fidelidade_ganho_pacote
AFTER INSERT OR UPDATE ON public.pacotes_contratados
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_pacote();

-- ---------- RPC: resgatar recompensa ----------
CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica     UUID,
    p_cliente     UUID,
    p_recompensa  UUID,
    p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
AS $$
DECLARE
    v_cfg    RECORD;
    v_rec    RECORD;
    v_saldo  INT;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;

    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN
        RAISE EXCEPTION 'Programa de fidelidade inativo.';
    END IF;

    SELECT * INTO v_rec FROM public.fidelidade_recompensas
    WHERE id = p_recompensa AND clinica_id = p_clinica AND ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;

    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo
    FROM public.fidelidade_transacoes t
    WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;

    IF v_saldo < v_rec.pontos_custo THEN
        RAISE EXCEPTION 'Pontos insuficientes.';
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES
        (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);

    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ---------- RPC: ajuste manual (admin) ----------
CREATE OR REPLACE FUNCTION public.fidelidade_ajustar(
    p_clinica UUID,
    p_cliente UUID,
    p_pontos  INT,
    p_motivo  TEXT DEFAULT NULL
) RETURNS VOID
AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para ajustar pontos.';
    END IF;
    IF p_pontos = 0 THEN RETURN; END IF;
    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, criado_por, descricao)
    VALUES
        (p_clinica, p_cliente, p_pontos, 'ajuste', 'manual', auth.uid(), COALESCE(p_motivo, 'Ajuste manual'));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
GRANT EXECUTE ON FUNCTION public.fidelidade_ajustar(UUID, UUID, INT, TEXT) TO authenticated;
