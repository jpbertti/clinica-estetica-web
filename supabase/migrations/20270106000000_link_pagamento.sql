-- ============================================================================
-- Item 14.3, PR A: link de pagamento avulso (banco).
--
-- A clínica monta uma cobrança com itens e manda o link (/pagar/:token) pelo
-- WhatsApp. A pessoa paga por Pix ou cartão sem entrar na conta (a Edge
-- Function pagar-cobranca, no PR B, gera a cobrança no Asaas). Quando o Asaas
-- confirma, fn_pagamento_confirmar aplica o pagamento a cada item:
--   * agendamento: um agendamento já marcado da cliente cadastrada, pelo que
--     falta pagar. Fica pago online; o gatilho de sempre lança a receita, e a
--     comissão sai na conclusão, como hoje. Se o agendamento mudou (pago na
--     clínica, cancelado, outro valor), a parte dele fica para devolver;
--   * produto: do catálogo, com quantidade. Fica pago e "a entregar"; a
--     receita entra na confirmação. A entrega (entregar_produto_cobranca)
--     baixa o estoque e conta a comissão da profissional responsável do link,
--     sem forma de pagamento nem caixa;
--   * livre: descrição e valor digitados. Receita "Link de pagamento", sem
--     comissão nem estoque.
-- O link é pago inteiro (sem sinal). Link cancelado ou já pago por outra
-- transação: o valor todo fica para devolver. O estorno desfaz o que aquele
-- pagamento aplicou e lança a saída no financeiro.
--
-- Situações: aberta, paga, vencida (cron diário), cancelada, estornada.
--
-- Regras (escopo aprovado em 20/12/2026):
--   * criam e cancelam o admin e quem tem a permissão "financeiro"; leem
--     também a profissional responsável e quem criou;
--   * a escrita é só pelas funções; o app não tem INSERT, UPDATE nem DELETE;
--   * o conteúdo não muda depois de criado (gatilho). Para mudar, cancela e
--     cria outro;
--   * o total é calculado no banco; o valor do agendamento é o que falta
--     pagar dele, e o do produto é o do catálogo (a clínica pode dar outro);
--   * só para clínica com pagamento online ligado; sem trava de plano;
--   * validade de hoje até 30 dias (padrão: 7); cartão até 12 vezes.
--
-- Teste: supabase/tests/link_pagamento.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cobrancas_avulsas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    nome            TEXT NOT NULL CHECK (char_length(nome) BETWEEN 3 AND 120),
    telefone        TEXT CHECK (telefone IS NULL OR telefone ~ '^[0-9]{10,13}$'),
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'aberta'
                    CHECK (status IN ('aberta', 'paga', 'vencida', 'cancelada', 'estornada')),
    aceita_pix      BOOLEAN NOT NULL DEFAULT true,
    aceita_cartao   BOOLEAN NOT NULL DEFAULT true,
    parcelas_max    INT NOT NULL DEFAULT 1 CHECK (parcelas_max BETWEEN 1 AND 12),
    validade        DATE NOT NULL,
    total           NUMERIC(10,2) NOT NULL CHECK (total > 0),
    observacoes     TEXT CHECK (observacoes IS NULL OR char_length(observacoes) <= 500),
    token           UUID NOT NULL DEFAULT gen_random_uuid(),
    transacao_id    UUID REFERENCES public.pagamentos_transacoes(id) ON DELETE SET NULL,
    pago_em         TIMESTAMPTZ,
    cancelado_em    TIMESTAMPTZ,
    cancelado_por   UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cobrancas_avulsas_token UNIQUE (token),
    CONSTRAINT chk_cobrancas_avulsas_forma CHECK (aceita_pix OR aceita_cartao)
);
CREATE INDEX IF NOT EXISTS idx_cobrancas_avulsas_clinica
    ON public.cobrancas_avulsas (clinica_id, status, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_cobrancas_avulsas_cliente
    ON public.cobrancas_avulsas (cliente_id, criado_em DESC) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cobrancas_avulsas_vencer
    ON public.cobrancas_avulsas (validade) WHERE status = 'aberta';

-- valor_pago: quanto do item o pagamento confirmado cobriu (só o servidor
-- grava). A entrega do produto exige o item pago por inteiro.
CREATE TABLE IF NOT EXISTS public.cobranca_avulsa_itens (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cobranca_id    UUID NOT NULL REFERENCES public.cobrancas_avulsas(id) ON DELETE CASCADE,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ordem          INT NOT NULL DEFAULT 0,
    tipo           TEXT NOT NULL CHECK (tipo IN ('agendamento', 'produto', 'livre')),
    agendamento_id UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    produto_id     UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
    nome           TEXT NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 160),
    quantidade     INT NOT NULL DEFAULT 1 CHECK (quantidade BETWEEN 1 AND 99),
    valor_unitario NUMERIC(10,2) NOT NULL CHECK (valor_unitario > 0),
    valor_total    NUMERIC(10,2) NOT NULL CHECK (valor_total > 0),
    valor_pago     NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (valor_pago >= 0),
    entregue_em    TIMESTAMPTZ,
    entregue_por   UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    venda_id       UUID REFERENCES public.vendas_produtos(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_cobranca_avulsa_itens_cobranca
    ON public.cobranca_avulsa_itens (cobranca_id, ordem);
CREATE INDEX IF NOT EXISTS idx_cobranca_avulsa_itens_agendamento
    ON public.cobranca_avulsa_itens (agendamento_id) WHERE agendamento_id IS NOT NULL;

ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS cobranca_avulsa_id UUID REFERENCES public.cobrancas_avulsas(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.pagamentos_transacoes.cobranca_avulsa_id IS
    'Link de pagamento avulso pago por esta transação. O que a confirmação aplicou fica em aplicacao.';
ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pgtx_um_alvo;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pgtx_um_alvo
    CHECK (num_nonnulls(agendamento_id, pacote_contratado_id, orcamento_id, cobranca_avulsa_id) <= 1);
CREATE INDEX IF NOT EXISTS idx_pgtx_cobranca_avulsa ON public.pagamentos_transacoes(cobranca_avulsa_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_cobranca_um_pix_pendente
    ON public.pagamentos_transacoes(cobranca_avulsa_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND cobranca_avulsa_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_cobranca_um_cartao_pendente
    ON public.pagamentos_transacoes(cobranca_avulsa_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND cobranca_avulsa_id IS NOT NULL;

-- ── 2. Quem lê ──────────────────────────────────────────────────────────────
ALTER TABLE public.cobrancas_avulsas     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cobranca_avulsa_itens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cobrancas_avulsas, public.cobranca_avulsa_itens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cobrancas_avulsas, public.cobranca_avulsa_itens TO authenticated;
GRANT ALL ON public.cobrancas_avulsas, public.cobranca_avulsa_itens TO service_role;

CREATE OR REPLACE FUNCTION public.fn_cobranca_visivel(p_clinica UUID, p_profissional UUID, p_criado_por UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.has_permissao(p_clinica, 'financeiro')
        OR (public.is_clinic_member(p_clinica)
            AND auth.uid() IS NOT NULL
            AND (p_profissional = auth.uid() OR p_criado_por = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_cobranca_visivel(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cobranca_visivel(UUID, UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "CobrancasAvulsas: ver" ON public.cobrancas_avulsas;
CREATE POLICY "CobrancasAvulsas: ver" ON public.cobrancas_avulsas
    FOR SELECT TO authenticated
    USING (public.fn_cobranca_visivel(clinica_id, profissional_id, criado_por));

DROP POLICY IF EXISTS "CobrancaAvulsaItens: ver" ON public.cobranca_avulsa_itens;
CREATE POLICY "CobrancaAvulsaItens: ver" ON public.cobranca_avulsa_itens
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.cobrancas_avulsas c
                    WHERE c.id = cobranca_id
                      AND public.fn_cobranca_visivel(c.clinica_id, c.profissional_id, c.criado_por)));

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('link.sem_permissao', 'Só o admin e quem tem a permissão Financeiro criam e cancelam links de pagamento.'),
    ('link.nao_encontrado', 'Link de pagamento não encontrado.'),
    ('link.sem_pagamento_online', 'Ligue o pagamento online da clínica (Asaas) para criar links de pagamento.'),
    ('link.forma_invalida', 'Escolha Pix, cartão ou os dois, entre as formas que a clínica aceita.'),
    ('link.parcelas_invalidas', 'O cartão vai de 1 a 12 vezes.'),
    ('link.validade_invalida', 'A validade vai de hoje até 30 dias.'),
    ('link.cliente_invalida', 'Escolha uma cliente desta clínica.'),
    ('link.nome_invalido', 'Digite o nome de quem vai pagar (3 a 120 letras).'),
    ('link.telefone_invalido', 'Confira o telefone: DDD e número, só com dígitos.'),
    ('link.profissional_invalida', 'Escolha uma profissional ativa desta clínica.'),
    ('link.textos_longos', 'As observações vão até 500 letras.'),
    ('link.sem_itens', 'Adicione pelo menos um item ao link (até 30).'),
    ('link.item_invalido', 'Confira os itens: cada um precisa de um agendamento, um produto ativo desta clínica ou uma descrição, quantidade de 1 a 99 e valor entre R$ 0,01 e R$ 99.999,99.'),
    ('link.agendamento_sem_cliente', 'Para cobrar um agendamento, escolha a cliente cadastrada.'),
    ('link.agendamento_invalido', 'O agendamento precisa ser desta cliente, estar marcado ou concluído, sem pacote e com valor a pagar.'),
    ('link.agendamento_repetido', 'Este agendamento já está em outro link de pagamento aberto.'),
    ('link.total_minimo', 'O link precisa somar pelo menos R$ 5,00.'),
    ('link.alterado', 'O link de pagamento não muda depois de criado. Cancele e crie outro.'),
    ('link.nao_cancela', 'Só se cancela um link aberto ou vencido.'),
    ('link.entrega_sem_permissao', 'Você não tem permissão para entregar produtos.'),
    ('link.entrega_indisponivel', 'Este produto só pode ser entregue depois que o link for pago.'),
    ('link.ja_entregue', 'Este produto já foi entregue.'),
    ('link.produto_removido', 'O produto foi removido do catálogo. Devolva o valor à cliente.'),
    ('link.sem_estoque', 'Não há estoque suficiente de "%".')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Travas ───────────────────────────────────────────────────────────────
-- O conteúdo não muda depois de criado (nem pelas funções). Só mudam a
-- situação, o pagamento, o cancelamento e as chaves zeradas pelo banco.
CREATE OR REPLACE FUNCTION public.trg_cobrancas_avulsas_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.clinica_id <> OLD.clinica_id OR NEW.token <> OLD.token
       OR NEW.criado_em <> OLD.criado_em OR NEW.nome <> OLD.nome
       OR NEW.telefone      IS DISTINCT FROM OLD.telefone
       OR NEW.aceita_pix    <> OLD.aceita_pix OR NEW.aceita_cartao <> OLD.aceita_cartao
       OR NEW.parcelas_max  <> OLD.parcelas_max OR NEW.validade <> OLD.validade
       OR NEW.total         <> OLD.total
       OR NEW.observacoes   IS DISTINCT FROM OLD.observacoes
       OR (NEW.cliente_id      IS DISTINCT FROM OLD.cliente_id      AND NEW.cliente_id      IS NOT NULL)
       OR (NEW.profissional_id IS DISTINCT FROM OLD.profissional_id AND NEW.profissional_id IS NOT NULL)
       OR (NEW.criado_por      IS DISTINCT FROM OLD.criado_por      AND NEW.criado_por      IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('link.alterado') USING ERRCODE = 'check_violation';
    END IF;
    NEW.atualizado_em := now();
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_cobrancas_avulsas_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cobrancas_avulsas_trava ON public.cobrancas_avulsas;
CREATE TRIGGER trg_cobrancas_avulsas_trava
    BEFORE UPDATE ON public.cobrancas_avulsas
    FOR EACH ROW EXECUTE FUNCTION public.trg_cobrancas_avulsas_trava();

-- Itens: entram só junto com o link (na mesma transação da criação). Depois,
-- só mudam o pagamento e a entrega. A exclusão em cascata passa.
CREATE OR REPLACE FUNCTION public.trg_cobranca_avulsa_itens_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
        RAISE EXCEPTION '%', public.msg('link.alterado') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NOT EXISTS (SELECT 1 FROM public.cobrancas_avulsas c
                        WHERE c.id = NEW.cobranca_id AND c.criado_em = now() AND c.status = 'aberta') THEN
            RAISE EXCEPTION '%', public.msg('link.alterado') USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.id <> OLD.id OR NEW.cobranca_id <> OLD.cobranca_id OR NEW.clinica_id <> OLD.clinica_id
       OR NEW.ordem <> OLD.ordem OR NEW.tipo <> OLD.tipo OR NEW.nome <> OLD.nome
       OR NEW.quantidade <> OLD.quantidade OR NEW.valor_unitario <> OLD.valor_unitario
       OR NEW.valor_total <> OLD.valor_total
       OR (NEW.agendamento_id IS DISTINCT FROM OLD.agendamento_id AND NEW.agendamento_id IS NOT NULL)
       OR (NEW.produto_id     IS DISTINCT FROM OLD.produto_id     AND NEW.produto_id     IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('link.alterado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_cobranca_avulsa_itens_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cobranca_avulsa_itens_trava ON public.cobranca_avulsa_itens;
CREATE TRIGGER trg_cobranca_avulsa_itens_trava
    BEFORE INSERT OR UPDATE OR DELETE ON public.cobranca_avulsa_itens
    FOR EACH ROW EXECUTE FUNCTION public.trg_cobranca_avulsa_itens_trava();

-- ── 5. Criar ────────────────────────────────────────────────────────────────
-- p_itens: [{"tipo": "agendamento", "id": ...}
--          | {"tipo": "produto", "id": ..., "quantidade": N, "valor_unitario": opcional}
--          | {"tipo": "livre", "nome": ..., "valor_unitario": ...}]
-- Devolve {"id", "token"}.
CREATE OR REPLACE FUNCTION public.criar_cobranca_avulsa(
    p_clinica       UUID,
    p_cliente       UUID DEFAULT NULL,
    p_nome          TEXT DEFAULT NULL,
    p_telefone      TEXT DEFAULT NULL,
    p_profissional  UUID DEFAULT NULL,
    p_itens         JSONB DEFAULT '[]'::jsonb,
    p_aceita_pix    BOOLEAN DEFAULT true,
    p_aceita_cartao BOOLEAN DEFAULT true,
    p_parcelas_max  INT DEFAULT 1,
    p_validade      DATE DEFAULT NULL,
    p_observacoes   TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      public.pagamentos_config;
    v_hoje     DATE := public.fn_hoje_sp();
    v_validade DATE := COALESCE(p_validade, public.fn_hoje_sp() + 7);
    v_nome     TEXT := regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g');
    v_tel      TEXT := NULLIF(regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g'), '');
    v_perfil   public.perfis;
    v_id       UUID;
    v_token    UUID;
    v_item     JSONB;
    v_tipo     TEXT;
    v_ref      UUID;
    v_qtd      INT;
    v_vu       NUMERIC;
    v_inome    TEXT;
    v_ag       public.agendamentos;
    v_ags      UUID[] := '{}';
    v_ordem    INT := 0;
    v_total    NUMERIC := 0;
    v_lista    JSONB := '[]'::jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('link.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.fn_pagamento_online_disponivel(p_clinica) THEN
        RAISE EXCEPTION '%', public.msg('link.sem_pagamento_online') USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_cfg FROM public.pagamentos_config WHERE clinica_id = p_clinica;
    IF NOT (COALESCE(p_aceita_pix, false) OR COALESCE(p_aceita_cartao, false))
       OR (COALESCE(p_aceita_pix, false) AND NOT v_cfg.aceita_pix)
       OR (COALESCE(p_aceita_cartao, false) AND NOT v_cfg.aceita_cartao) THEN
        RAISE EXCEPTION '%', public.msg('link.forma_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_parcelas_max IS NULL OR p_parcelas_max < 1 OR p_parcelas_max > 12 THEN
        RAISE EXCEPTION '%', public.msg('link.parcelas_invalidas') USING ERRCODE = 'check_violation';
    END IF;
    IF v_validade < v_hoje OR v_validade > v_hoje + 30 THEN
        RAISE EXCEPTION '%', public.msg('link.validade_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF char_length(COALESCE(p_observacoes, '')) > 500 THEN
        RAISE EXCEPTION '%', public.msg('link.textos_longos') USING ERRCODE = 'check_violation';
    END IF;

    -- Quem paga: a cliente cadastrada (nome e telefone do perfil, se não
    -- vierem) ou uma pessoa só com nome e telefone.
    IF p_cliente IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                        WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
            RAISE EXCEPTION '%', public.msg('link.cliente_invalida') USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_perfil FROM public.perfis WHERE id = p_cliente;
        IF v_nome = '' THEN
            v_nome := regexp_replace(btrim(COALESCE(v_perfil.nome_completo, '')), '\s+', ' ', 'g');
        END IF;
        IF v_tel IS NULL AND p_telefone IS NULL THEN
            v_tel := NULLIF(regexp_replace(COALESCE(v_perfil.telefone, ''), '\D', '', 'g'), '');
            IF v_tel !~ '^[0-9]{10,13}$' THEN v_tel := NULL; END IF;
        END IF;
    END IF;
    IF char_length(v_nome) < 3 OR char_length(v_nome) > 120 THEN
        RAISE EXCEPTION '%', public.msg('link.nome_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_tel IS NOT NULL AND v_tel !~ '^[0-9]{10,13}$' THEN
        RAISE EXCEPTION '%', public.msg('link.telefone_invalido') USING ERRCODE = 'check_violation';
    END IF;

    IF p_profissional IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
         WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional AND pc.ativo) THEN
        RAISE EXCEPTION '%', public.msg('link.profissional_invalida') USING ERRCODE = 'check_violation';
    END IF;

    IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array'
       OR jsonb_array_length(p_itens) < 1 OR jsonb_array_length(p_itens) > 30 THEN
        RAISE EXCEPTION '%', public.msg('link.sem_itens') USING ERRCODE = 'check_violation';
    END IF;

    -- 1º confere os itens e calcula o total; depois grava o link e os itens.
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
        IF jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_tipo := v_item ->> 'tipo';
            v_ref  := NULLIF(v_item ->> 'id', '')::uuid;
            v_qtd  := COALESCE((v_item ->> 'quantidade')::int, 1);
            v_vu   := NULLIF(btrim(COALESCE(v_item ->> 'valor_unitario', '')), '')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
        END;
        IF v_qtd < 1 OR v_qtd > 99 OR (v_vu IS NOT NULL AND (v_vu < 0.01 OR v_vu > 99999.99)) THEN
            RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_ordem := v_ordem + 1;

        IF v_tipo = 'agendamento' THEN
            IF p_cliente IS NULL THEN
                RAISE EXCEPTION '%', public.msg('link.agendamento_sem_cliente') USING ERRCODE = 'check_violation';
            END IF;
            SELECT * INTO v_ag FROM public.agendamentos WHERE id = v_ref AND clinica_id = p_clinica;
            IF NOT FOUND OR v_ag.cliente_id IS DISTINCT FROM p_cliente
               OR v_ag.status NOT IN ('pendente', 'confirmado', 'concluido')
               OR COALESCE(v_ag.pago, false) OR v_ag.pacote_contratado_id IS NOT NULL
               OR COALESCE(v_ag.valor_total, 0) - COALESCE(v_ag.valor_pago, 0) < 0.01 THEN
                RAISE EXCEPTION '%', public.msg('link.agendamento_invalido') USING ERRCODE = 'check_violation';
            END IF;
            IF v_ag.id = ANY (v_ags) OR EXISTS (
                SELECT 1 FROM public.cobranca_avulsa_itens i
                  JOIN public.cobrancas_avulsas c ON c.id = i.cobranca_id
                 WHERE i.agendamento_id = v_ag.id AND c.status = 'aberta') THEN
                RAISE EXCEPTION '%', public.msg('link.agendamento_repetido') USING ERRCODE = 'check_violation';
            END IF;
            v_ags := v_ags || v_ag.id;
            SELECT left(COALESCE(s.nome, 'Atendimento') || ' em '
                        || to_char(v_ag.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI'), 160)
              INTO v_inome
              FROM public.servicos s WHERE s.id = v_ag.servico_id;
            v_vu := COALESCE(v_ag.valor_total, 0) - COALESCE(v_ag.valor_pago, 0);
            v_lista := v_lista || jsonb_build_array(jsonb_build_object(
                'ordem', v_ordem, 'tipo', 'agendamento', 'agendamento_id', v_ag.id, 'produto_id', NULL,
                'nome', COALESCE(v_inome, 'Atendimento'), 'quantidade', 1, 'vu', v_vu, 'vt', v_vu));
            v_total := v_total + v_vu;

        ELSIF v_tipo = 'produto' THEN
            SELECT p.nome, COALESCE(v_vu, public.fn_promo_vigente(p.preco_venda, p.preco_promocional,
                                                                  p.data_inicio_promocao, p.data_fim_promocao))
              INTO v_inome, v_vu
              FROM public.produtos p
             WHERE p.id = v_ref AND p.clinica_id = p_clinica AND p.ativo;
            IF NOT FOUND OR v_vu IS NULL OR v_vu < 0.01 THEN
                RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
            END IF;
            v_lista := v_lista || jsonb_build_array(jsonb_build_object(
                'ordem', v_ordem, 'tipo', 'produto', 'agendamento_id', NULL, 'produto_id', v_ref,
                'nome', left(v_inome, 160), 'quantidade', v_qtd, 'vu', v_vu, 'vt', v_vu * v_qtd));
            v_total := v_total + v_vu * v_qtd;

        ELSIF v_tipo = 'livre' THEN
            v_inome := regexp_replace(btrim(COALESCE(v_item ->> 'nome', '')), '\s+', ' ', 'g');
            IF v_inome = '' OR char_length(v_inome) > 160 OR v_vu IS NULL OR v_qtd <> 1 THEN
                RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
            END IF;
            v_lista := v_lista || jsonb_build_array(jsonb_build_object(
                'ordem', v_ordem, 'tipo', 'livre', 'agendamento_id', NULL, 'produto_id', NULL,
                'nome', v_inome, 'quantidade', 1, 'vu', v_vu, 'vt', v_vu));
            v_total := v_total + v_vu;
        ELSE
            RAISE EXCEPTION '%', public.msg('link.item_invalido') USING ERRCODE = 'check_violation';
        END IF;
    END LOOP;

    IF v_total < 5 OR v_total > 99999.99 THEN
        RAISE EXCEPTION '%', public.msg('link.total_minimo') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.cobrancas_avulsas (clinica_id, cliente_id, nome, telefone, profissional_id, criado_por,
                                          aceita_pix, aceita_cartao, parcelas_max, validade, total, observacoes)
    VALUES (p_clinica, p_cliente, v_nome, v_tel, p_profissional, auth.uid(),
            COALESCE(p_aceita_pix, false), COALESCE(p_aceita_cartao, false),
            CASE WHEN COALESCE(p_aceita_cartao, false) THEN p_parcelas_max ELSE 1 END,
            v_validade, v_total, public.fn_texto_ou_nulo(p_observacoes))
    RETURNING id, token INTO v_id, v_token;

    INSERT INTO public.cobranca_avulsa_itens (cobranca_id, clinica_id, ordem, tipo, agendamento_id, produto_id,
                                              nome, quantidade, valor_unitario, valor_total)
    SELECT v_id, p_clinica, (x ->> 'ordem')::int, x ->> 'tipo', (x ->> 'agendamento_id')::uuid,
           (x ->> 'produto_id')::uuid, x ->> 'nome', (x ->> 'quantidade')::int,
           (x ->> 'vu')::numeric, (x ->> 'vt')::numeric
      FROM jsonb_array_elements(v_lista) x;
    RETURN jsonb_build_object('id', v_id, 'token', v_token);
END;
$$;
REVOKE ALL ON FUNCTION public.criar_cobranca_avulsa(UUID, UUID, TEXT, TEXT, UUID, JSONB, BOOLEAN, BOOLEAN, INT, DATE, TEXT)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_cobranca_avulsa(UUID, UUID, TEXT, TEXT, UUID, JSONB, BOOLEAN, BOOLEAN, INT, DATE, TEXT)
    TO authenticated, service_role;

-- ── 6. Cancelar ─────────────────────────────────────────────────────────────
-- A cobrança pendente no Asaas é cancelada pela Edge Function (PR B). Se o
-- pagamento chegar mesmo assim, o valor fica para devolver.
CREATE OR REPLACE FUNCTION public.cancelar_cobranca_avulsa(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.cobrancas_avulsas;
BEGIN
    SELECT * INTO v FROM public.cobrancas_avulsas WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(v.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('link.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('link.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v.status NOT IN ('aberta', 'vencida') THEN
        RAISE EXCEPTION '%', public.msg('link.nao_cancela') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.cobrancas_avulsas
       SET status = 'cancelada', cancelado_em = now(), cancelado_por = auth.uid()
     WHERE id = v.id;
END;
$$;
REVOKE ALL ON FUNCTION public.cancelar_cobranca_avulsa(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_cobranca_avulsa(UUID) TO authenticated, service_role;

-- ── 7. A pessoa pelo link (sem login) ───────────────────────────────────────
-- Sem telefone, ids internos nem nota: só o que a página de pagamento mostra.
CREATE OR REPLACE FUNCTION public.cobranca_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'status', CASE WHEN c.status = 'aberta' AND c.validade < public.fn_hoje_sp()
                       THEN 'vencida' ELSE c.status END,
        'clinica', jsonb_build_object('nome', cl.nome_comercial, 'slug', cl.slug, 'logo', cl.logo_url),
        'primeiro_nome', split_part(c.nome, ' ', 1),
        'validade', c.validade,
        'total', c.total,
        'observacoes', c.observacoes,
        'aceita_pix', c.aceita_pix AND COALESCE(cfg.aceita_pix, false),
        'aceita_cartao', c.aceita_cartao AND COALESCE(cfg.aceita_cartao, false),
        'parcelas_max', c.parcelas_max,
        'pagamento_online', public.fn_pagamento_online_disponivel(c.clinica_id),
        'pago_em', c.pago_em,
        'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                     'tipo', i.tipo, 'nome', i.nome, 'quantidade', i.quantidade,
                     'valor_unitario', i.valor_unitario, 'valor_total', i.valor_total)
                     ORDER BY i.ordem)
                   FROM public.cobranca_avulsa_itens i WHERE i.cobranca_id = c.id), '[]'::jsonb)
    )
      FROM public.cobrancas_avulsas c
      JOIN public.clinicas cl ON cl.id = c.clinica_id
      LEFT JOIN public.pagamentos_config cfg ON cfg.clinica_id = c.clinica_id
     WHERE c.token = p_token;
$$;
REVOKE ALL ON FUNCTION public.cobranca_por_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cobranca_por_token(UUID) TO anon, authenticated, service_role;

-- ── 8. Aplicar o pagamento confirmado ───────────────────────────────────────
-- Chamada por fn_pagamento_confirmar. Idempotente: a transação guarda o que
-- foi aplicado. Devolve false quando o valor todo fica para devolver.
CREATE OR REPLACE FUNCTION public.fn_cobranca_aplicar_pagamento(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx      public.pagamentos_transacoes;
    v_cob     public.cobrancas_avulsas;
    v_ag      public.agendamentos;
    v_resto   NUMERIC;
    v_ags     JSONB := '[]'::jsonb;
    v_prods   JSONB := '[]'::jsonb;
    v_soma_p  NUMERIC := 0;
    v_livre   NUMERIC := 0;
    v_falhou  NUMERIC := 0;
    v_valor   TEXT;
    v_achou   BOOLEAN;
    r         RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.cobranca_avulsa_id IS NULL THEN
        RETURN false;
    END IF;
    IF v_tx.aplicacao IS NOT NULL THEN
        RETURN COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true);
    END IF;

    SELECT * INTO v_cob FROM public.cobrancas_avulsas
     WHERE id = v_tx.cobranca_avulsa_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    v_achou := FOUND;
    -- Cancelado, estornado, já pago por outra transação ou valor menor que o
    -- do link: nada muda.
    IF NOT v_achou OR v_cob.status NOT IN ('aberta', 'vencida') OR v_tx.valor < v_cob.total THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem  = CASE WHEN v_achou AND v_cob.status = 'paga'
                                THEN 'Este link já estava pago. Valor a devolver.'
                                WHEN v_achou AND v_cob.status IN ('aberta', 'vencida')
                                THEN 'O valor pago é menor que o do link. Valor a devolver.'
                                ELSE 'Link de pagamento cancelado quando o pagamento foi confirmado. Valor a devolver.' END,
               aplicacao = jsonb_build_object('ok', false, 'agendamentos', '[]'::jsonb, 'produtos', '[]'::jsonb,
                                              'livre', 0, 'devolver', v_tx.valor)
         WHERE id = v_tx.id;
        RETURN false;
    END IF;

    v_resto := v_tx.valor;

    FOR r IN
        SELECT i.* FROM public.cobranca_avulsa_itens i
         WHERE i.cobranca_id = v_cob.id
         ORDER BY i.ordem
           FOR UPDATE
    LOOP
        IF r.tipo = 'agendamento' THEN
            SELECT * INTO v_ag FROM public.agendamentos
             WHERE id = r.agendamento_id AND clinica_id = v_cob.clinica_id FOR UPDATE;
            -- Só se nada mudou desde a criação do link.
            IF NOT FOUND OR COALESCE(v_ag.pago, false)
               OR v_ag.status NOT IN ('pendente', 'confirmado', 'concluido')
               OR COALESCE(v_ag.valor_total, 0) - COALESCE(v_ag.valor_pago, 0) <> r.valor_total THEN
                v_falhou := v_falhou + r.valor_total;
                CONTINUE;
            END IF;
            PERFORM set_config('app.pagamento_gateway', 'on', true);
            UPDATE public.agendamentos
               SET forma_pagamento   = v_tx.metodo,
                   parcelas          = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
                   data_pagamento    = now(),
                   valor_pago        = COALESCE(valor_pago, 0) + r.valor_total,
                   valor_pago_online = COALESCE(valor_pago_online, 0) + r.valor_total,
                   pagamento_tipo    = 'total',
                   pago              = true,
                   status            = CASE WHEN status = 'pendente' THEN 'confirmado' ELSE status END
             WHERE id = v_ag.id;
            PERFORM set_config('app.pagamento_gateway', 'off', true);
            v_ags := v_ags || jsonb_build_array(jsonb_build_object('item', r.id, 'agendamento', v_ag.id,
                                                                   'valor', r.valor_total));
        ELSIF r.tipo = 'produto' THEN
            v_prods := v_prods || jsonb_build_array(jsonb_build_object('item', r.id, 'valor', r.valor_total));
            v_soma_p := v_soma_p + r.valor_total;
        ELSE
            v_livre := v_livre + r.valor_total;
        END IF;
        UPDATE public.cobranca_avulsa_itens SET valor_pago = r.valor_total WHERE id = r.id;
        v_resto := v_resto - r.valor_total;
    END LOOP;

    IF v_soma_p > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            v_cob.clinica_id, 'Venda: produtos do link de pagamento',
            'Produtos pagos online, a entregar. Cliente: ' || v_cob.nome,
            v_soma_p, 'receber', 'venda_produto',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
            v_cob.cliente_id, v_cob.profissional_id,
            jsonb_build_object('cobranca_avulsa_id', v_cob.id, 'transacao_id', v_tx.id, 'origem', 'link_pagamento')
        );
    END IF;
    IF v_livre > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            v_cob.clinica_id, 'Link de pagamento',
            'Pago online pelo link. Cliente: ' || v_cob.nome,
            v_livre, 'receber', 'link_pagamento',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
            v_cob.cliente_id, v_cob.profissional_id,
            jsonb_build_object('cobranca_avulsa_id', v_cob.id, 'transacao_id', v_tx.id, 'origem', 'link_pagamento')
        );
    END IF;

    v_resto := v_resto + v_falhou;
    UPDATE public.cobrancas_avulsas
       SET status = 'paga', pago_em = now(), transacao_id = v_tx.id
     WHERE id = v_cob.id;

    UPDATE public.pagamentos_transacoes
       SET aplicacao = jsonb_build_object('ok', true, 'agendamentos', v_ags, 'produtos', v_prods,
                                          'livre', v_livre, 'devolver', v_resto),
           mensagem  = CASE WHEN v_resto > 0
                            THEN 'Parte do pagamento não pôde ser aplicada (agendamento alterado ou valor a mais). Valor a devolver: R$ '
                                 || translate(to_char(v_resto, 'FM999,999,990.00'), ',.', '.,') || '.'
                            ELSE mensagem END
     WHERE id = v_tx.id;

    -- Aviso para os admins e para quem criou o link.
    v_valor := translate(to_char(v_tx.valor, 'FM999,999,990.00'), ',.', '.,');
    PERFORM public.notificar_admins(
        v_cob.clinica_id, 'Link de pagamento pago',
        v_cob.nome || ' pagou R$ ' || v_valor || ' pelo link.',
        'link_pagamento', jsonb_build_object('cobrancaId', v_cob.id));
    IF v_cob.criado_por IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
         WHERE pc.clinica_id = v_cob.clinica_id AND pc.profissional_id = v_cob.criado_por
           AND pc.papel = 'admin' AND pc.ativo) THEN
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_cob.criado_por, v_cob.clinica_id, 'Link de pagamento pago',
                v_cob.nome || ' pagou R$ ' || v_valor || ' pelo link.',
                'link_pagamento', jsonb_build_object('cobrancaId', v_cob.id));
    END IF;
    RETURN v_resto < v_tx.valor;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_cobranca_aplicar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cobranca_aplicar_pagamento(UUID) TO service_role;

-- ── 9. Desfazer no estorno ──────────────────────────────────────────────────
-- Chamada por fn_pagamento_estornar, só para transação que estava confirmada.
-- O agendamento volta a não pago (com a saída do que tinha entrado), o
-- produto não entregue volta a não pago e o já entregue fica, com o aviso
-- para cobrar na clínica. O link fica "estornada".
CREATE OR REPLACE FUNCTION public.fn_cobranca_estornar_pagamento(p_transacao UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx       public.pagamentos_transacoes;
    v_cob      public.cobrancas_avulsas;
    v_ag       public.agendamentos;
    v_liquido  NUMERIC;
    v_estorno  NUMERIC;
    v_prod     NUMERIC := 0;
    v_entregue NUMERIC := 0;
    v_livre    NUMERIC;
    v_pontos   INT;
    a          RECORD;
    p          RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.aplicacao IS NULL OR NOT COALESCE((v_tx.aplicacao ->> 'ok')::boolean, false) THEN
        RETURN;
    END IF;
    SELECT * INTO v_cob FROM public.cobrancas_avulsas WHERE id = v_tx.cobranca_avulsa_id FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    -- Agendamentos.
    FOR a IN
        SELECT (x ->> 'item')::uuid AS item, (x ->> 'agendamento')::uuid AS agendamento,
               (x ->> 'valor')::numeric AS valor
          FROM jsonb_array_elements(COALESCE(v_tx.aplicacao -> 'agendamentos', '[]'::jsonb)) x
    LOOP
        UPDATE public.cobranca_avulsa_itens SET valor_pago = 0 WHERE id = a.item;
        SELECT * INTO v_ag FROM public.agendamentos WHERE id = a.agendamento FOR UPDATE;
        CONTINUE WHEN NOT FOUND;
        PERFORM set_config('app.pagamento_gateway', 'on', true);
        UPDATE public.agendamentos
           SET valor_pago        = GREATEST(COALESCE(valor_pago, 0) - a.valor, 0),
               valor_pago_online = GREATEST(COALESCE(valor_pago_online, 0) - a.valor, 0),
               pago              = false,
               status            = CASE WHEN status = 'confirmado' THEN 'pendente' ELSE status END,
               data_pagamento    = CASE WHEN COALESCE(valor_pago, 0) - a.valor <= 0 THEN NULL ELSE data_pagamento END,
               forma_pagamento   = CASE WHEN COALESCE(valor_pago, 0) - a.valor <= 0 THEN NULL ELSE forma_pagamento END
         WHERE id = v_ag.id;
        PERFORM set_config('app.pagamento_gateway', 'off', true);

        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
          INTO v_liquido
          FROM public.contas
         WHERE clinica_id = v_ag.clinica_id
           AND categoria IN ('procedimento', 'estorno')
           AND (metadata ->> 'agendamento_id') = v_ag.id::text;
        v_estorno := LEAST(a.valor, v_liquido);
        IF v_estorno > 0 THEN
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, metadata
            ) VALUES (
                v_ag.clinica_id, 'Estorno de pagamento online',
                'Estorno ou chargeback do link de pagamento (atendimento).',
                v_estorno, 'pagar', 'estorno',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_ag.cliente_id,
                jsonb_build_object('agendamento_id', v_ag.id, 'cobranca_avulsa_id', v_cob.id,
                                   'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
            );
        END IF;

        SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
          FROM public.fidelidade_transacoes
         WHERE agendamento_id = v_ag.id AND origem = 'agendamento';
        IF v_pontos > 0 THEN
            INSERT INTO public.fidelidade_transacoes
                (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, descricao)
            VALUES (v_ag.clinica_id, v_ag.cliente_id, -v_pontos, 'ajuste', 'agendamento', v_ag.id,
                    'Estorno do pagamento do atendimento');
        END IF;
    END LOOP;

    -- Produtos.
    FOR p IN
        SELECT (x ->> 'item')::uuid AS item, (x ->> 'valor')::numeric AS valor
          FROM jsonb_array_elements(COALESCE(v_tx.aplicacao -> 'produtos', '[]'::jsonb)) x
    LOOP
        v_prod := v_prod + p.valor;
        IF EXISTS (SELECT 1 FROM public.cobranca_avulsa_itens WHERE id = p.item AND entregue_em IS NOT NULL) THEN
            v_entregue := v_entregue + p.valor;
        ELSE
            UPDATE public.cobranca_avulsa_itens SET valor_pago = 0 WHERE id = p.item;
        END IF;
    END LOOP;
    IF v_prod > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_cob.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback do link de pagamento (produtos).',
            v_prod, 'pagar', 'estorno',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_cob.cliente_id,
            jsonb_build_object('cobranca_avulsa_id', v_cob.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    -- Itens livres.
    v_livre := COALESCE((v_tx.aplicacao ->> 'livre')::numeric, 0);
    IF v_livre > 0 THEN
        UPDATE public.cobranca_avulsa_itens SET valor_pago = 0
         WHERE cobranca_id = v_cob.id AND tipo = 'livre';
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_cob.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback do link de pagamento.',
            v_livre, 'pagar', 'estorno',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_cob.cliente_id,
            jsonb_build_object('cobranca_avulsa_id', v_cob.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    IF v_cob.transacao_id = v_tx.id THEN
        UPDATE public.cobrancas_avulsas SET status = 'estornada' WHERE id = v_cob.id;
    END IF;

    IF v_entregue > 0 THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem = 'Estornado com produto já entregue. Cobrar R$ '
                          || translate(to_char(v_entregue, 'FM999,999,990.00'), ',.', '.,') || ' na clínica.'
         WHERE id = v_tx.id;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_cobranca_estornar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cobranca_estornar_pagamento(UUID) TO service_role;

-- ── 10. Confirmar e estornar (as de antes, mais o link) ─────────────────────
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

    -- Orçamento (pagamento online do plano e dos produtos).
    IF v_tx.orcamento_id IS NOT NULL THEN
        RETURN public.fn_orcamento_aplicar_pagamento(v_tx.id);
    END IF;

    -- Link de pagamento avulso.
    IF v_tx.cobranca_avulsa_id IS NOT NULL THEN
        RETURN public.fn_cobranca_aplicar_pagamento(v_tx.id);
    END IF;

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

    -- Orçamento.
    IF v_tx.orcamento_id IS NOT NULL THEN
        PERFORM public.fn_orcamento_estornar_pagamento(v_tx.id);
        RETURN true;
    END IF;

    -- Link de pagamento avulso.
    IF v_tx.cobranca_avulsa_id IS NOT NULL THEN
        PERFORM public.fn_cobranca_estornar_pagamento(v_tx.id);
        RETURN true;
    END IF;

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

-- ── 11. Entregar o produto pago pelo link ───────────────────────────────────
-- O produto já foi pago online: só baixa o estoque e conta a comissão da
-- profissional responsável do link (se ainda atende na clínica). Sem forma de
-- pagamento nem caixa, e sem nova entrada no financeiro (valor_pago_antes).
CREATE OR REPLACE FUNCTION public.entregar_produto_cobranca(p_item UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item    public.cobranca_avulsa_itens;
    v_cob     public.cobrancas_avulsas;
    v_estoque INT;
    v_prof    UUID;
    v_forma   TEXT;
    v_venda   UUID;
BEGIN
    SELECT * INTO v_item FROM public.cobranca_avulsa_itens WHERE id = p_item FOR UPDATE;
    IF FOUND THEN
        SELECT * INTO v_cob FROM public.cobrancas_avulsas WHERE id = v_item.cobranca_id;
    END IF;
    IF v_cob.id IS NULL OR auth.uid() IS NULL OR NOT public.is_clinic_member(v_cob.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('link.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_cob.clinica_id, 'vender_produtos') THEN
        RAISE EXCEPTION '%', public.msg('link.entrega_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_item.entregue_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('link.ja_entregue') USING ERRCODE = 'check_violation';
    END IF;
    IF v_item.tipo <> 'produto' OR v_cob.status <> 'paga' OR v_item.valor_pago < v_item.valor_total THEN
        RAISE EXCEPTION '%', public.msg('link.entrega_indisponivel') USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(p.estoque_atual, 0) INTO v_estoque FROM public.produtos p
     WHERE p.id = v_item.produto_id AND p.clinica_id = v_cob.clinica_id
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('link.produto_removido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_estoque < v_item.quantidade THEN
        RAISE EXCEPTION '%', public.msg('link.sem_estoque', v_item.nome) USING ERRCODE = 'check_violation';
    END IF;

    v_prof := CASE WHEN v_cob.profissional_id IS NOT NULL
                        AND public.fn_profissional_atende(v_cob.profissional_id, v_cob.clinica_id)
                   THEN v_cob.profissional_id END;
    SELECT t.metodo INTO v_forma FROM public.pagamentos_transacoes t WHERE t.id = v_cob.transacao_id;

    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, usuario_id,
                                        quantidade, valor_unitario, valor_total, forma_pagamento, parcelas,
                                        valor_pago_antes)
    VALUES (v_cob.clinica_id, v_item.produto_id, NULL, v_cob.cliente_id, v_prof, auth.uid(),
            v_item.quantidade, v_item.valor_unitario, v_item.valor_total, COALESCE(v_forma, 'pix'),
            1, v_item.valor_total)
    RETURNING id INTO v_venda;

    UPDATE public.cobranca_avulsa_itens
       SET entregue_em = now(), entregue_por = auth.uid(), venda_id = v_venda
     WHERE id = v_item.id;
    RETURN v_venda;
END;
$$;
REVOKE ALL ON FUNCTION public.entregar_produto_cobranca(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_produto_cobranca(UUID) TO authenticated, service_role;

-- ── 12. Vencidos (cron diário) ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_vencer_cobrancas_avulsas()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_n INT;
BEGIN
    UPDATE public.cobrancas_avulsas
       SET status = 'vencida'
     WHERE status = 'aberta' AND validade < public.fn_hoje_sp();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_vencer_cobrancas_avulsas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_vencer_cobrancas_avulsas() TO service_role;

SELECT cron.schedule('vencer_cobrancas_avulsas', '27 3 * * *', $$SELECT public.fn_vencer_cobrancas_avulsas();$$);
