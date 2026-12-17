-- ============================================================================
-- Etapa 6, item 11.2, PR A: orçamento e plano de tratamento (banco).
--
-- A profissional monta o orçamento (serviços com sessões, pacotes do catálogo
-- e produtos), com desconto geral, validade e sinal opcional. A cliente abre o
-- link (sem login, pelo token) e aprova ou recusa. Aprovado, vira UM contrato
-- "Plano de tratamento": um modelo de pacote oculto (pacotes_templates.
-- orcamento_id) com todos os serviços e sessões (os pacotes abertos nos seus
-- serviços) e o contrato desse modelo. Assim a reserva das sessões, a ordem
-- delas, "Meus pacotes", o pagamento e o selo de pago funcionam como hoje.
-- Os produtos ficam "a entregar" (a entrega no caixa vem no PR B).
--
-- Situações:
--   rascunho          a equipe monta e edita;
--   enviado           a cliente pode responder até a validade;
--   aguardando_pagamento  aprovou e escolheu pagar online, o sinal ou tudo (o
--                     pagamento e a conversão entram no PR C);
--   aprovado          aprovado; o contrato existe (se houver serviço);
--   recusado          a cliente recusou;
--   vencido           a validade passou sem resposta (cron diário);
--   cancelado         a clínica cancelou ou duplicou.
--
-- Regras:
--   * criam e editam o admin e toda profissional da clínica, só para clientes
--     da clínica. A profissional só lê e mexe nos orçamentos dela (é a
--     responsável ou quem criou); o admin, em todos;
--   * a escrita é só pelas funções; o app não tem INSERT, UPDATE nem DELETE;
--   * o total é calculado no banco, nunca vem da tela;
--   * enviado, o conteúdo trava (gatilho): itens, valores, validade, sinal,
--     cliente e observações não mudam mais, nem pelas funções. Para mudar,
--     "duplicar" cancela o antigo e cria um rascunho novo;
--   * o aceite guarda o nome digitado, a data, o IP, o navegador e o hash do
--     conteúdo enviado;
--   * responder vale uma vez só, com o orçamento enviado e dentro da validade;
--   * a cliente escolhe pagar online (aguardando_pagamento: o sinal ou o
--     total, no PR C) ou na clínica (o contrato nasce na hora, com
--     pagamento_escolha = 'clinica'). Com sinal, a escolha é obrigatória;
--     sem sinal, o padrão é na clínica;
--   * montar, enviar e duplicar exigem o recurso "pacotes_produtos" do plano
--     de assinatura da clínica (um plano mais alto). O orçamento já enviado
--     continua valendo: a aprovação cria o contrato mesmo se o plano mudou;
--   * o modelo oculto não aparece no catálogo público, e o app não o altera.
--
-- Teste: supabase/tests/orcamentos.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orcamentos (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id           UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id           UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_por           UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    origem_id            UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
    status               TEXT NOT NULL DEFAULT 'rascunho'
                         CHECK (status IN ('rascunho', 'enviado', 'aguardando_pagamento', 'aprovado',
                                           'recusado', 'vencido', 'cancelado')),
    validade             DATE NOT NULL,
    desconto_tipo        TEXT CHECK (desconto_tipo IS NULL OR desconto_tipo IN ('valor', 'percentual')),
    desconto_valor       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (desconto_valor >= 0),
    sinal_percentual     INT CHECK (sinal_percentual IS NULL OR sinal_percentual BETWEEN 1 AND 100),
    subtotal             NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    total                NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    observacoes          TEXT CHECK (observacoes IS NULL OR char_length(observacoes) <= 2000),
    nota_interna         TEXT CHECK (nota_interna IS NULL OR char_length(nota_interna) <= 2000),
    token                UUID NOT NULL DEFAULT gen_random_uuid(),
    conteudo_hash        TEXT,
    enviado_em           TIMESTAMPTZ,
    ultimo_envio_em      TIMESTAMPTZ,
    respondido_em        TIMESTAMPTZ,
    aceite_nome          TEXT CHECK (aceite_nome IS NULL OR char_length(aceite_nome) <= 120),
    aceite_ip            TEXT CHECK (aceite_ip IS NULL OR char_length(aceite_ip) <= 64),
    aceite_navegador     TEXT CHECK (aceite_navegador IS NULL OR char_length(aceite_navegador) <= 300),
    aceite_hash          TEXT,
    pagamento_escolha    TEXT CHECK (pagamento_escolha IS NULL OR pagamento_escolha IN ('online', 'clinica')),
    recusa_motivo        TEXT CHECK (recusa_motivo IS NULL OR char_length(recusa_motivo) <= 500),
    pacote_contratado_id UUID REFERENCES public.pacotes_contratados(id) ON DELETE SET NULL,
    cancelado_em         TIMESTAMPTZ,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_orcamentos_token UNIQUE (token)
);
CREATE INDEX IF NOT EXISTS idx_orcamentos_clinica
    ON public.orcamentos (clinica_id, status, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_orcamentos_cliente
    ON public.orcamentos (cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_orcamentos_vencer
    ON public.orcamentos (validade) WHERE status IN ('enviado', 'aguardando_pagamento');

-- servicos: os serviços e as sessões do item, congelados ao salvar
-- ([{"servico_id": ..., "nome": ..., "sessoes": N}]). No serviço, um só; no
-- pacote, os serviços do pacote vezes a quantidade; no produto, vazio.
CREATE TABLE IF NOT EXISTS public.orcamento_itens (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    orcamento_id   UUID NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ordem          INT NOT NULL DEFAULT 0,
    tipo           TEXT NOT NULL CHECK (tipo IN ('servico', 'pacote', 'produto')),
    servico_id     UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    pacote_id      UUID REFERENCES public.pacotes_templates(id) ON DELETE SET NULL,
    produto_id     UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
    nome           TEXT NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 160),
    quantidade     INT NOT NULL CHECK (quantidade BETWEEN 1 AND 99),
    valor_unitario NUMERIC(10,2) NOT NULL CHECK (valor_unitario >= 0),
    valor_bruto    NUMERIC(10,2) NOT NULL CHECK (valor_bruto >= 0),
    valor_final    NUMERIC(10,2) NOT NULL CHECK (valor_final >= 0),
    servicos       JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(servicos) = 'array')
);
CREATE INDEX IF NOT EXISTS idx_orcamento_itens_orcamento
    ON public.orcamento_itens (orcamento_id, ordem);

-- Modelo oculto do plano de tratamento.
ALTER TABLE public.pacotes_templates
    ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pacotes_templates_orcamento
    ON public.pacotes_templates (orcamento_id) WHERE orcamento_id IS NOT NULL;
COMMENT ON COLUMN public.pacotes_templates.orcamento_id IS
    'Modelo oculto do plano de tratamento de um orçamento aprovado. Fora do catálogo; só o banco grava.';

-- ── 2. Quem lê ──────────────────────────────────────────────────────────────
ALTER TABLE public.orcamentos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orcamento_itens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.orcamentos, public.orcamento_itens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orcamentos, public.orcamento_itens TO authenticated;
GRANT ALL ON public.orcamentos, public.orcamento_itens TO service_role;

-- O admin vê todos; a profissional, os dela. A cliente lê pela função
-- meus_orcamentos ou pelo token.
CREATE OR REPLACE FUNCTION public.fn_orcamento_visivel(p_clinica UUID, p_profissional UUID, p_criado_por UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.is_super_admin()
        OR public.is_clinic_admin(p_clinica)
        OR (public.is_clinic_member(p_clinica)
            AND auth.uid() IS NOT NULL
            AND (p_profissional = auth.uid() OR p_criado_por = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_visivel(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_visivel(UUID, UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Orcamentos: ver" ON public.orcamentos;
CREATE POLICY "Orcamentos: ver" ON public.orcamentos
    FOR SELECT TO authenticated
    USING (public.fn_orcamento_visivel(clinica_id, profissional_id, criado_por));

DROP POLICY IF EXISTS "OrcamentoItens: ver" ON public.orcamento_itens;
CREATE POLICY "OrcamentoItens: ver" ON public.orcamento_itens
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.orcamentos o WHERE o.id = orcamento_itens.orcamento_id));

-- Catálogo: o modelo oculto só aparece para a equipe da clínica e para a
-- cliente dona do contrato (a tela do pacote dela lê o modelo). A checagem
-- fica numa função: a visitante sem login lê o catálogo e não tem acesso aos
-- contratos nem às funções de papel.
CREATE OR REPLACE FUNCTION public.fn_plano_oculto_visivel(p_template UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL AND (
           public.is_clinic_member(p_clinica)
        OR public.is_super_admin()
        OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                    WHERE pc.template_id = p_template AND pc.cliente_id = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_plano_oculto_visivel(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_plano_oculto_visivel(UUID, UUID) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Pacotes: público" ON public.pacotes_templates;
CREATE POLICY "Pacotes: público" ON public.pacotes_templates
    FOR SELECT USING (orcamento_id IS NULL OR public.fn_plano_oculto_visivel(id, clinica_id));

DROP POLICY IF EXISTS "Pacote_servicos: público" ON public.pacote_servicos;
CREATE POLICY "Pacote_servicos: público" ON public.pacote_servicos
    FOR SELECT USING (EXISTS (SELECT 1 FROM public.pacotes_templates p WHERE p.id = pacote_servicos.pacote_id));

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orcamento.sem_permissao', 'Só a equipe da clínica monta orçamentos, e a profissional só mexe nos orçamentos dela.'),
    ('orcamento.nao_encontrado', 'Orçamento não encontrado.'),
    ('orcamento.cliente_invalida', 'Escolha uma cliente desta clínica.'),
    ('orcamento.profissional_invalida', 'Escolha uma profissional ativa desta clínica.'),
    ('orcamento.sem_itens', 'Adicione pelo menos um item ao orçamento (até 30).'),
    ('orcamento.item_invalido', 'Confira os itens: cada um precisa de um serviço, pacote ou produto ativo desta clínica, quantidade de 1 a 99 (serviço: 1 a 20 sessões, pacote: 1 a 10) e valor entre R$ 0 e R$ 99.999,99.'),
    ('orcamento.pacote_sem_servicos', 'O pacote "%" não tem serviços cadastrados. Inclua os serviços no pacote ou use os serviços avulsos.'),
    ('orcamento.sessoes_demais', 'O serviço "%" passou de 20 sessões no orçamento.'),
    ('orcamento.desconto_invalido', 'Confira o desconto: em % vai de 0 a 100, e em R$ vai até o valor dos itens.'),
    ('orcamento.validade_invalida', 'A validade vai de hoje até 180 dias.'),
    ('orcamento.sinal_invalido', 'O sinal vai de 1% a 100% do total.'),
    ('orcamento.textos_longos', 'As observações e a nota interna vão até 2.000 letras.'),
    ('orcamento.so_rascunho', 'Este orçamento já foi enviado e não muda mais. Use "Duplicar" para fazer outro.'),
    ('orcamento.nao_envia', 'Só se envia um orçamento em rascunho ou já enviado e ainda válido.'),
    ('orcamento.envio_recente', 'Este orçamento foi enviado há pouco. Espere alguns minutos para mandar de novo.'),
    ('orcamento.nao_cancela', 'Este orçamento já foi respondido ou encerrado e não pode ser cancelado.'),
    ('orcamento.link_invalido', 'Este link de orçamento não é válido.'),
    ('orcamento.ja_respondido', 'Este orçamento já foi respondido.'),
    ('orcamento.vencido', 'Este orçamento venceu. Peça um novo à clínica.'),
    ('orcamento.indisponivel', 'Este orçamento não está mais disponível.'),
    ('orcamento.nome_aceite', 'Digite o seu nome completo para aprovar.'),
    ('orcamento.escolha_pagamento', 'Escolha como vai pagar: online ou na clínica.'),
    ('orcamento.motivo_longo', 'O motivo vai até 500 letras.'),
    ('orcamento.alterado', 'O orçamento enviado não pode ser alterado.'),
    ('orcamento.plano_protegido', 'Este plano de tratamento veio de um orçamento aprovado e não pode ser alterado aqui.'),
    -- O front reconhece o token (features/flags/planErrors.ts).
    ('plano.recurso_exigido', 'plan_feature_required:%')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Travas ───────────────────────────────────────────────────────────────
-- Fora do rascunho, o conteúdo não muda (nem pelas funções). A situação, a
-- resposta, o contrato e as datas de envio mudam só pelas funções, que são as
-- únicas que escrevem.
CREATE OR REPLACE FUNCTION public.trg_orcamentos_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.clinica_id <> OLD.clinica_id OR NEW.cliente_id <> OLD.cliente_id
       OR NEW.criado_em <> OLD.criado_em OR NEW.token <> OLD.token
       OR (NEW.criado_por IS DISTINCT FROM OLD.criado_por AND NEW.criado_por IS NOT NULL)
       OR (NEW.origem_id IS DISTINCT FROM OLD.origem_id AND NEW.origem_id IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status <> 'rascunho' AND (
           (NEW.profissional_id IS DISTINCT FROM OLD.profissional_id AND NEW.profissional_id IS NOT NULL)
        OR NEW.validade         IS DISTINCT FROM OLD.validade
        OR NEW.desconto_tipo    IS DISTINCT FROM OLD.desconto_tipo
        OR NEW.desconto_valor   IS DISTINCT FROM OLD.desconto_valor
        OR NEW.sinal_percentual IS DISTINCT FROM OLD.sinal_percentual
        OR NEW.subtotal         IS DISTINCT FROM OLD.subtotal
        OR NEW.total            IS DISTINCT FROM OLD.total
        OR NEW.observacoes      IS DISTINCT FROM OLD.observacoes
        OR NEW.nota_interna     IS DISTINCT FROM OLD.nota_interna
        OR NEW.conteudo_hash    IS DISTINCT FROM OLD.conteudo_hash
        OR NEW.enviado_em       IS DISTINCT FROM OLD.enviado_em) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    -- A resposta da cliente fica como foi dada.
    IF OLD.respondido_em IS NOT NULL AND (
           NEW.respondido_em     IS DISTINCT FROM OLD.respondido_em
        OR NEW.aceite_nome       IS DISTINCT FROM OLD.aceite_nome
        OR NEW.aceite_ip         IS DISTINCT FROM OLD.aceite_ip
        OR NEW.aceite_navegador  IS DISTINCT FROM OLD.aceite_navegador
        OR NEW.aceite_hash       IS DISTINCT FROM OLD.aceite_hash
        OR NEW.pagamento_escolha IS DISTINCT FROM OLD.pagamento_escolha
        OR NEW.recusa_motivo     IS DISTINCT FROM OLD.recusa_motivo) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_orcamentos_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orcamentos_trava ON public.orcamentos;
CREATE TRIGGER trg_orcamentos_trava
    BEFORE UPDATE ON public.orcamentos
    FOR EACH ROW EXECUTE FUNCTION public.trg_orcamentos_trava();

-- Itens só entram, mudam e saem no rascunho. A exclusão em cascata (cliente,
-- clínica) passa: vem do gatilho da chave estrangeira (pg_trigger_depth() > 1).
-- A chave zerada pelo banco (serviço, pacote ou produto apagado) também passa.
CREATE OR REPLACE FUNCTION public.trg_orcamento_itens_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_orc    UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.orcamento_id ELSE OLD.orcamento_id END;
    v_status TEXT;
BEGIN
    IF pg_trigger_depth() > 1 AND TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
       AND NEW.id = OLD.id AND NEW.orcamento_id = OLD.orcamento_id AND NEW.clinica_id = OLD.clinica_id
       AND NEW.ordem = OLD.ordem AND NEW.tipo = OLD.tipo AND NEW.nome = OLD.nome
       AND NEW.quantidade = OLD.quantidade AND NEW.valor_unitario = OLD.valor_unitario
       AND NEW.valor_bruto = OLD.valor_bruto AND NEW.valor_final = OLD.valor_final
       AND NEW.servicos = OLD.servicos
       AND (NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id OR NEW.servico_id IS NULL)
       AND (NEW.pacote_id  IS NOT DISTINCT FROM OLD.pacote_id  OR NEW.pacote_id  IS NULL)
       AND (NEW.produto_id IS NOT DISTINCT FROM OLD.produto_id OR NEW.produto_id IS NULL) THEN
        RETURN NEW;
    END IF;
    SELECT o.status INTO v_status FROM public.orcamentos o WHERE o.id = v_orc;
    IF NOT FOUND OR v_status <> 'rascunho' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.orcamento_id <> OLD.orcamento_id OR NEW.clinica_id <> OLD.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_orcamento_itens_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orcamento_itens_trava ON public.orcamento_itens;
CREATE TRIGGER trg_orcamento_itens_trava
    BEFORE INSERT OR UPDATE OR DELETE ON public.orcamento_itens
    FOR EACH ROW EXECUTE FUNCTION public.trg_orcamento_itens_trava();

-- O modelo oculto e os serviços dele: pelo app, ninguém cria, muda ou apaga
-- (nem o admin). O banco (funções e cascatas) passa.
CREATE OR REPLACE FUNCTION public.trg_plano_tratamento_protegido()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_oculto  BOOLEAN := false;
    v_antigo  JSONB;
    v_novo    JSONB;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF TG_OP <> 'INSERT' THEN v_antigo := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN v_novo := to_jsonb(NEW); END IF;
    IF TG_TABLE_NAME = 'pacotes_templates' THEN
        v_oculto := (v_antigo ->> 'orcamento_id') IS NOT NULL OR (v_novo ->> 'orcamento_id') IS NOT NULL;
    ELSE
        v_oculto := EXISTS (
            SELECT 1 FROM public.pacotes_templates p
             WHERE p.orcamento_id IS NOT NULL
               AND p.id IN ((v_antigo ->> 'pacote_id')::uuid, (v_novo ->> 'pacote_id')::uuid));
    END IF;
    IF v_oculto THEN
        RAISE EXCEPTION '%', public.msg('orcamento.plano_protegido') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_plano_tratamento_protegido() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_aa_plano_tratamento_protegido ON public.pacotes_templates;
CREATE TRIGGER trg_aa_plano_tratamento_protegido
    BEFORE INSERT OR UPDATE OR DELETE ON public.pacotes_templates
    FOR EACH ROW EXECUTE FUNCTION public.trg_plano_tratamento_protegido();

DROP TRIGGER IF EXISTS trg_aa_plano_tratamento_protegido ON public.pacote_servicos;
CREATE TRIGGER trg_aa_plano_tratamento_protegido
    BEFORE INSERT OR UPDATE OR DELETE ON public.pacote_servicos
    FOR EACH ROW EXECUTE FUNCTION public.trg_plano_tratamento_protegido();

-- O plano vem de um orçamento que a clínica já montou e enviou com o recurso
-- no plano (a trava é em salvar, enviar e duplicar): a aprovação da cliente
-- não depende do plano de hoje. A mensagem continua a mesma de antes.
CREATE OR REPLACE FUNCTION public.fn_enforce_feature_pacotes_produtos()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_super_admin() THEN RETURN NEW; END IF;
    IF TG_TABLE_NAME = 'pacotes_templates' AND (to_jsonb(NEW) ->> 'orcamento_id') IS NOT NULL THEN
        RETURN NEW;
    END IF;
    IF NOT public.fn_clinic_has_feature(NEW.clinica_id, 'pacotes_produtos') THEN
        RAISE EXCEPTION '%', public.msg('plano.recurso_exigido', 'pacotes_produtos') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ── 5. Apoio ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_hoje_sp()
RETURNS DATE
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;
REVOKE ALL ON FUNCTION public.fn_hoje_sp() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_hoje_sp() TO authenticated, service_role;

-- IP e navegador de quem chamou (cabeçalhos que o PostgREST repassa).
CREATE OR REPLACE FUNCTION public.fn_requisicao_cabecalho(p_nome TEXT)
RETURNS TEXT
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
    RETURN NULLIF(btrim(COALESCE(current_setting('request.headers', true), '{}')::json ->> p_nome), '');
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_requisicao_cabecalho(TEXT) FROM PUBLIC, anon, authenticated;

-- Hash do conteúdo que a cliente vê e aprova: itens, valores, validade, sinal
-- e observações. jsonb::text tem ordem de chaves fixa.
CREATE OR REPLACE FUNCTION public.fn_orcamento_hash(p_orcamento UUID)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT encode(sha256(convert_to(jsonb_build_object(
               'orcamento', o.id, 'clinica', o.clinica_id, 'cliente', o.cliente_id,
               'validade', o.validade, 'desconto_tipo', o.desconto_tipo, 'desconto_valor', o.desconto_valor,
               'sinal_percentual', o.sinal_percentual, 'subtotal', o.subtotal, 'total', o.total,
               'observacoes', o.observacoes,
               'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                            'tipo', i.tipo, 'servico', i.servico_id, 'pacote', i.pacote_id, 'produto', i.produto_id,
                            'nome', i.nome, 'quantidade', i.quantidade, 'valor_unitario', i.valor_unitario,
                            'valor_bruto', i.valor_bruto, 'valor_final', i.valor_final, 'servicos', i.servicos)
                            ORDER BY i.ordem)
                          FROM public.orcamento_itens i WHERE i.orcamento_id = o.id), '[]'::jsonb)
           )::text, 'UTF8')), 'hex')
      FROM public.orcamentos o WHERE o.id = p_orcamento;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_hash(UUID) FROM PUBLIC, anon, authenticated;

-- O orçamento é de um plano de assinatura mais alto: por enquanto, o mesmo
-- recurso dos pacotes.
CREATE OR REPLACE FUNCTION public.fn_orcamento_exigir_plano(p_clinica UUID)
RETURNS VOID
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_clinic_has_feature(p_clinica, 'pacotes_produtos') THEN
        RAISE EXCEPTION '%', public.msg('plano.recurso_exigido', 'pacotes_produtos') USING ERRCODE = 'check_violation';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_exigir_plano(UUID) FROM PUBLIC, anon, authenticated;

-- Quem mexe no orçamento: o admin, ou a profissional dele.
CREATE OR REPLACE FUNCTION public.fn_orcamento_pode_mexer(p_orc public.orcamentos)
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT public.is_clinic_admin(p_orc.clinica_id)
        OR (public.is_clinic_member(p_orc.clinica_id)
            AND auth.uid() IS NOT NULL
            AND (p_orc.profissional_id = auth.uid() OR p_orc.criado_por = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_pode_mexer(public.orcamentos) FROM PUBLIC, anon, authenticated;

-- ── 6. Salvar (rascunho) ────────────────────────────────────────────────────
-- p_itens: [{"tipo": "servico"|"pacote"|"produto", "id": "<uuid>",
--            "quantidade": N, "valor_unitario": 123.45 (opcional)}]
-- Sem valor_unitario, vale o preço do catálogo (com a promoção vigente).
-- No serviço, quantidade = sessões (1 a 20); no pacote, 1 a 10; no produto,
-- 1 a 99. A lista substitui a anterior. p_id nulo cria. Devolve o id.
CREATE OR REPLACE FUNCTION public.salvar_orcamento(
    p_id               UUID,
    p_clinica          UUID,
    p_cliente          UUID,
    p_profissional     UUID DEFAULT NULL,
    p_itens            JSONB DEFAULT '[]'::jsonb,
    p_desconto_tipo    TEXT DEFAULT NULL,
    p_desconto_valor   NUMERIC DEFAULT 0,
    p_validade         DATE DEFAULT NULL,
    p_sinal_percentual INT DEFAULT NULL,
    p_observacoes      TEXT DEFAULT NULL,
    p_nota_interna     TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc        public.orcamentos;
    v_admin      BOOLEAN;
    v_prof       UUID;
    v_id         UUID;
    v_item       JSONB;
    v_tipo       TEXT;
    v_ref        UUID;
    v_qtd        INT;
    v_vu         NUMERIC;
    v_nome       TEXT;
    v_preco      NUMERIC;
    v_servicos   JSONB;
    v_ordem      INT := 0;
    v_subtotal   NUMERIC := 0;
    v_desconto   NUMERIC := 0;
    v_total      NUMERIC;
    v_validade   DATE;
    v_hoje       DATE := public.fn_hoje_sp();
    v_soma       NUMERIC;
    v_maior      UUID;
    r            RECORD;
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_clinic_member(p_clinica) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_admin := public.is_clinic_admin(p_clinica);
    PERFORM public.fn_orcamento_exigir_plano(p_clinica);

    IF p_id IS NOT NULL THEN
        SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_id FOR UPDATE;
        IF NOT FOUND OR v_orc.clinica_id <> p_clinica OR NOT public.fn_orcamento_pode_mexer(v_orc) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
        END IF;
        IF v_orc.status <> 'rascunho' THEN
            RAISE EXCEPTION '%', public.msg('orcamento.so_rascunho') USING ERRCODE = 'check_violation';
        END IF;
        IF p_cliente IS DISTINCT FROM v_orc.cliente_id THEN
            RAISE EXCEPTION '%', public.msg('orcamento.cliente_invalida') USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF p_cliente IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.clinica_clientes cc WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.cliente_invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Responsável: a profissional é sempre ela mesma; o admin escolhe alguém
    -- ativo da equipe (sem escolha, ele mesmo).
    v_prof := CASE WHEN v_admin THEN COALESCE(p_profissional, auth.uid()) ELSE auth.uid() END;
    IF NOT v_admin AND p_profissional IS NOT NULL AND p_profissional <> auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('orcamento.profissional_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
         WHERE pc.clinica_id = p_clinica AND pc.profissional_id = v_prof AND pc.ativo) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.profissional_invalida') USING ERRCODE = 'check_violation';
    END IF;

    v_validade := COALESCE(p_validade, v_hoje + 15);
    IF v_validade < v_hoje OR v_validade > v_hoje + 180 THEN
        RAISE EXCEPTION '%', public.msg('orcamento.validade_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_sinal_percentual IS NOT NULL AND (p_sinal_percentual < 1 OR p_sinal_percentual > 100) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sinal_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF char_length(COALESCE(p_observacoes, '')) > 2000 OR char_length(COALESCE(p_nota_interna, '')) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('orcamento.textos_longos') USING ERRCODE = 'check_violation';
    END IF;
    IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array'
       OR jsonb_array_length(p_itens) < 1 OR jsonb_array_length(p_itens) > 30 THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_itens') USING ERRCODE = 'check_violation';
    END IF;

    -- Cabeçalho (valores no fim).
    IF p_id IS NULL THEN
        INSERT INTO public.orcamentos (clinica_id, cliente_id, profissional_id, criado_por, validade,
                                       sinal_percentual, observacoes, nota_interna)
        VALUES (p_clinica, p_cliente, v_prof, auth.uid(), v_validade, p_sinal_percentual,
                public.fn_texto_ou_nulo(p_observacoes), public.fn_texto_ou_nulo(p_nota_interna))
        RETURNING id INTO v_id;
    ELSE
        v_id := p_id;
        DELETE FROM public.orcamento_itens WHERE orcamento_id = v_id;
    END IF;

    -- Itens: preço e nome do catálogo, serviços congelados.
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
        IF jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION '%', public.msg('orcamento.item_invalido') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_tipo := v_item ->> 'tipo';
            v_ref  := (v_item ->> 'id')::uuid;
            v_qtd  := COALESCE((v_item ->> 'quantidade')::int, 1);
            v_vu   := NULLIF(btrim(COALESCE(v_item ->> 'valor_unitario', '')), '')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('orcamento.item_invalido') USING ERRCODE = 'check_violation';
        END;
        IF v_ref IS NULL OR v_tipo IS NULL OR v_tipo NOT IN ('servico', 'pacote', 'produto')
           OR v_qtd < 1
           OR (v_tipo = 'servico' AND v_qtd > 20)
           OR (v_tipo = 'pacote' AND v_qtd > 10)
           OR v_qtd > 99
           OR (v_vu IS NOT NULL AND (v_vu < 0 OR v_vu > 99999.99)) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.item_invalido') USING ERRCODE = 'check_violation';
        END IF;

        v_nome := NULL; v_preco := NULL; v_servicos := '[]'::jsonb;
        IF v_tipo = 'servico' THEN
            SELECT left(s.nome, 160),
                   public.fn_promo_vigente(s.preco, s.preco_promocional, s.data_inicio_promocao, s.data_fim_promocao)
              INTO v_nome, v_preco
              FROM public.servicos s
             WHERE s.id = v_ref AND s.clinica_id = p_clinica AND COALESCE(s.ativo, true);
            v_servicos := jsonb_build_array(jsonb_build_object('servico_id', v_ref, 'nome', v_nome, 'sessoes', v_qtd));
        ELSIF v_tipo = 'pacote' THEN
            SELECT left(t.titulo, 160),
                   public.fn_promo_vigente(t.valor_total, t.valor_promocional, t.data_inicio_promocao, t.data_fim_promocao)
              INTO v_nome, v_preco
              FROM public.pacotes_templates t
             WHERE t.id = v_ref AND t.clinica_id = p_clinica AND t.ativo AND t.orcamento_id IS NULL;
            IF v_nome IS NOT NULL THEN
                SELECT COALESCE(jsonb_agg(jsonb_build_object(
                           'servico_id', ps.servico_id, 'nome', s.nome,
                           'sessoes', COALESCE(ps.quantidade_sessoes, 1) * v_qtd) ORDER BY s.nome), '[]'::jsonb)
                  INTO v_servicos
                  FROM public.pacote_servicos ps
                  JOIN public.servicos s ON s.id = ps.servico_id
                 WHERE ps.pacote_id = v_ref;
                IF jsonb_array_length(v_servicos) = 0 THEN
                    RAISE EXCEPTION '%', public.msg('orcamento.pacote_sem_servicos', v_nome) USING ERRCODE = 'check_violation';
                END IF;
            END IF;
        ELSE
            SELECT left(pr.nome, 160),
                   public.fn_promo_vigente(pr.preco_venda, pr.preco_promocional, pr.data_inicio_promocao, pr.data_fim_promocao)
              INTO v_nome, v_preco
              FROM public.produtos pr
             WHERE pr.id = v_ref AND pr.clinica_id = p_clinica AND pr.ativo;
        END IF;
        IF v_nome IS NULL THEN
            RAISE EXCEPTION '%', public.msg('orcamento.item_invalido') USING ERRCODE = 'check_violation';
        END IF;

        v_vu := round(COALESCE(v_vu, v_preco, 0), 2);
        INSERT INTO public.orcamento_itens (orcamento_id, clinica_id, ordem, tipo, servico_id, pacote_id, produto_id,
                                            nome, quantidade, valor_unitario, valor_bruto, valor_final, servicos)
        VALUES (v_id, p_clinica, v_ordem, v_tipo,
                CASE WHEN v_tipo = 'servico' THEN v_ref END,
                CASE WHEN v_tipo = 'pacote' THEN v_ref END,
                CASE WHEN v_tipo = 'produto' THEN v_ref END,
                v_nome, v_qtd, v_vu, round(v_qtd * v_vu, 2), 0, v_servicos);
        v_subtotal := v_subtotal + round(v_qtd * v_vu, 2);
        v_ordem := v_ordem + 1;
    END LOOP;

    -- Até 20 sessões de cada serviço no plano todo.
    SELECT x.nome INTO v_nome
      FROM (SELECT s ->> 'servico_id' AS sid, min(s ->> 'nome') AS nome, sum((s ->> 'sessoes')::int) AS total
              FROM public.orcamento_itens i, jsonb_array_elements(i.servicos) s
             WHERE i.orcamento_id = v_id
             GROUP BY 1) x
     WHERE x.total > 20
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sessoes_demais', v_nome) USING ERRCODE = 'check_violation';
    END IF;

    -- Desconto e total.
    IF p_desconto_tipo IS NOT NULL AND p_desconto_tipo NOT IN ('valor', 'percentual') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.desconto_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF p_desconto_tipo = 'percentual' THEN
        IF COALESCE(p_desconto_valor, 0) < 0 OR COALESCE(p_desconto_valor, 0) > 100 THEN
            RAISE EXCEPTION '%', public.msg('orcamento.desconto_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_desconto := round(v_subtotal * COALESCE(p_desconto_valor, 0) / 100, 2);
    ELSIF p_desconto_tipo = 'valor' THEN
        IF COALESCE(p_desconto_valor, 0) < 0 OR COALESCE(p_desconto_valor, 0) > v_subtotal THEN
            RAISE EXCEPTION '%', public.msg('orcamento.desconto_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_desconto := round(COALESCE(p_desconto_valor, 0), 2);
    END IF;
    v_total := v_subtotal - v_desconto;

    -- O desconto se reparte entre os itens na proporção do valor; a sobra do
    -- arredondamento vai para o maior item.
    IF v_subtotal > 0 THEN
        UPDATE public.orcamento_itens
           SET valor_final = round(valor_bruto * v_total / v_subtotal, 2)
         WHERE orcamento_id = v_id;
        SELECT sum(valor_final) INTO v_soma FROM public.orcamento_itens WHERE orcamento_id = v_id;
        IF v_soma <> v_total THEN
            SELECT id INTO v_maior FROM public.orcamento_itens
             WHERE orcamento_id = v_id ORDER BY valor_bruto DESC, ordem LIMIT 1;
            UPDATE public.orcamento_itens SET valor_final = GREATEST(valor_final + (v_total - v_soma), 0)
             WHERE id = v_maior;
        END IF;
    END IF;

    UPDATE public.orcamentos SET
        profissional_id  = v_prof,
        validade         = v_validade,
        desconto_tipo    = CASE WHEN v_desconto > 0 OR COALESCE(p_desconto_valor, 0) > 0 THEN p_desconto_tipo END,
        desconto_valor   = CASE WHEN p_desconto_tipo IS NULL THEN 0 ELSE round(COALESCE(p_desconto_valor, 0), 2) END,
        sinal_percentual = p_sinal_percentual,
        subtotal         = v_subtotal,
        total            = v_total,
        observacoes      = public.fn_texto_ou_nulo(p_observacoes),
        nota_interna     = public.fn_texto_ou_nulo(p_nota_interna),
        atualizado_em    = now()
     WHERE id = v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_orcamento(UUID, UUID, UUID, UUID, JSONB, TEXT, NUMERIC, DATE, INT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_orcamento(UUID, UUID, UUID, UUID, JSONB, TEXT, NUMERIC, DATE, INT, TEXT, TEXT) TO authenticated, service_role;

-- ── 7. Enviar ───────────────────────────────────────────────────────────────
-- Do rascunho: trava o conteúdo, grava o hash e avisa a cliente (app e
-- e-mail). Já enviado e válido: manda o aviso de novo (no máximo a cada 10
-- minutos). Devolve o token do link.
CREATE OR REPLACE FUNCTION public.enviar_orcamento(p_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc    public.orcamentos;
    v_cli    RECORD;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR NOT public.fn_orcamento_pode_mexer(v_orc) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF v_orc.status NOT IN ('rascunho', 'enviado') OR v_orc.validade < public.fn_hoje_sp() THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_envia') USING ERRCODE = 'check_violation';
    END IF;
    PERFORM public.fn_orcamento_exigir_plano(v_orc.clinica_id);
    IF NOT EXISTS (SELECT 1 FROM public.orcamento_itens WHERE orcamento_id = v_orc.id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_itens') USING ERRCODE = 'check_violation';
    END IF;
    IF v_orc.status = 'enviado' AND v_orc.ultimo_envio_em > now() - interval '10 minutes' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.envio_recente') USING ERRCODE = 'check_violation';
    END IF;

    IF v_orc.status = 'rascunho' THEN
        UPDATE public.orcamentos
           SET conteudo_hash = public.fn_orcamento_hash(v_orc.id),
               enviado_em    = now()
         WHERE id = v_orc.id;
        UPDATE public.orcamentos SET status = 'enviado' WHERE id = v_orc.id;
    END IF;
    UPDATE public.orcamentos SET ultimo_envio_em = now(), atualizado_em = now() WHERE id = v_orc.id;

    SELECT p.email, cl.nome_comercial INTO v_cli
      FROM public.perfis p, public.clinicas cl
     WHERE p.id = v_orc.cliente_id AND cl.id = v_orc.clinica_id;

    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (v_orc.cliente_id, v_orc.clinica_id, 'Você recebeu um orçamento',
            v_cli.nome_comercial || ' enviou um orçamento para você aprovar até '
                || to_char(v_orc.validade, 'DD/MM/YYYY') || '.',
            'orcamento',
            jsonb_build_object('link', '/orcamento/' || v_orc.token, 'orcamentoId', v_orc.id));

    IF v_cli.email IS NOT NULL AND v_cli.email NOT LIKE '%@importado.invalid' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa', 'orcamento_enviado', 'orcamentoId', v_orc.id));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'enviar_orcamento: %', SQLERRM;
        END;
    END IF;
    RETURN v_orc.token;
END;
$$;
REVOKE ALL ON FUNCTION public.enviar_orcamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enviar_orcamento(UUID) TO authenticated, service_role;

-- ── 8. Cancelar e duplicar ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cancelar_orcamento(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc public.orcamentos;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR NOT public.fn_orcamento_pode_mexer(v_orc) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF v_orc.status NOT IN ('rascunho', 'enviado', 'aguardando_pagamento') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_cancela') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.orcamentos SET status = 'cancelado', cancelado_em = now(), atualizado_em = now()
     WHERE id = v_orc.id;
END;
$$;
REVOKE ALL ON FUNCTION public.cancelar_orcamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_orcamento(UUID) TO authenticated, service_role;

-- Cria um rascunho com os mesmos itens (preços e serviços como estavam) e
-- validade nova de 15 dias. O antigo, se ainda estava esperando resposta,
-- é cancelado. Devolve o id do novo.
CREATE OR REPLACE FUNCTION public.duplicar_orcamento(p_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc  public.orcamentos;
    v_novo UUID;
    v_prof UUID;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR NOT public.fn_orcamento_pode_mexer(v_orc) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    PERFORM public.fn_orcamento_exigir_plano(v_orc.clinica_id);
    -- A responsável continua se ainda é da equipe; senão, quem duplicou.
    v_prof := CASE WHEN EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                                  JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
                                 WHERE pc.clinica_id = v_orc.clinica_id AND pc.profissional_id = v_orc.profissional_id
                                   AND pc.ativo)
                    AND (public.is_clinic_admin(v_orc.clinica_id) OR v_orc.profissional_id = auth.uid())
                   THEN v_orc.profissional_id ELSE auth.uid() END;

    INSERT INTO public.orcamentos (clinica_id, cliente_id, profissional_id, criado_por, origem_id, validade,
                                   desconto_tipo, desconto_valor, sinal_percentual, subtotal, total,
                                   observacoes, nota_interna)
    VALUES (v_orc.clinica_id, v_orc.cliente_id, v_prof, auth.uid(), v_orc.id, public.fn_hoje_sp() + 15,
            v_orc.desconto_tipo, v_orc.desconto_valor, v_orc.sinal_percentual, v_orc.subtotal, v_orc.total,
            v_orc.observacoes, v_orc.nota_interna)
    RETURNING id INTO v_novo;

    INSERT INTO public.orcamento_itens (orcamento_id, clinica_id, ordem, tipo, servico_id, pacote_id, produto_id,
                                        nome, quantidade, valor_unitario, valor_bruto, valor_final, servicos)
    SELECT v_novo, clinica_id, ordem, tipo, servico_id, pacote_id, produto_id,
           nome, quantidade, valor_unitario, valor_bruto, valor_final, servicos
      FROM public.orcamento_itens WHERE orcamento_id = v_orc.id;

    IF v_orc.status IN ('enviado', 'aguardando_pagamento') THEN
        UPDATE public.orcamentos SET status = 'cancelado', cancelado_em = now(), atualizado_em = now()
         WHERE id = v_orc.id;
    END IF;
    RETURN v_novo;
END;
$$;
REVOKE ALL ON FUNCTION public.duplicar_orcamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicar_orcamento(UUID) TO authenticated, service_role;

-- ── 9. Conversão em contrato (só o banco chama) ─────────────────────────────
-- Serviços e pacotes viram um modelo oculto "Plano de tratamento" com os
-- serviços e as sessões somados, e um contrato dele no valor desses itens
-- (já com o desconto). As profissionais que fazem algum desses serviços, e a
-- responsável pelo orçamento, ficam ligadas ao plano para a reserva. Só
-- produtos: aprova sem contrato. Devolve o id do contrato (ou nulo).
CREATE OR REPLACE FUNCTION public.fn_orcamento_converter(p_orcamento UUID, p_pagamento TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc       public.orcamentos;
    v_valor     NUMERIC;
    v_sessoes   INT;
    v_template  UUID;
    v_contrato  UUID;
    v_plano     JSONB;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_orcamento FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF v_orc.pacote_contratado_id IS NOT NULL THEN
        RETURN v_orc.pacote_contratado_id;
    END IF;

    SELECT COALESCE(sum(valor_final), 0) INTO v_valor
      FROM public.orcamento_itens WHERE orcamento_id = v_orc.id AND tipo IN ('servico', 'pacote');

    -- Serviços do plano (os que ainda existem na clínica), com as sessões somadas.
    SELECT COALESCE(jsonb_agg(jsonb_build_object('servico_id', x.sid, 'sessoes', x.sessoes)), '[]'::jsonb),
           COALESCE(sum(x.sessoes), 0)
      INTO v_plano, v_sessoes
      FROM (SELECT (s ->> 'servico_id')::uuid AS sid, LEAST(sum((s ->> 'sessoes')::int), 20)::int AS sessoes
              FROM public.orcamento_itens i, jsonb_array_elements(i.servicos) s
             WHERE i.orcamento_id = v_orc.id AND i.tipo IN ('servico', 'pacote')
               AND EXISTS (SELECT 1 FROM public.servicos sv
                            WHERE sv.id = (s ->> 'servico_id')::uuid AND sv.clinica_id = v_orc.clinica_id)
             GROUP BY 1) x;

    IF v_sessoes > 0 THEN
        INSERT INTO public.pacotes_templates (clinica_id, titulo, descricao, valor_total, quantidade_sessoes,
                                              ativo, comissao_percentual, orcamento_id)
        VALUES (v_orc.clinica_id, 'Plano de tratamento',
                'Orçamento aprovado em ' || to_char(public.fn_hoje_sp(), 'DD/MM/YYYY') || '.',
                v_valor, v_sessoes, false, 0, v_orc.id)
        RETURNING id INTO v_template;

        INSERT INTO public.pacote_servicos (pacote_id, servico_id, quantidade_sessoes)
        SELECT v_template, p.servico_id, p.sessoes
          FROM jsonb_to_recordset(v_plano) AS p(servico_id UUID, sessoes INT);

        INSERT INTO public.profissional_pacotes (profissional_id, pacote_id)
        SELECT DISTINCT x.pid, v_template
          FROM (SELECT ps.profissional_id AS pid
                  FROM public.profissional_servicos ps
                 WHERE ps.servico_id IN (SELECT p.servico_id
                                           FROM jsonb_to_recordset(v_plano) AS p(servico_id UUID, sessoes INT))
                UNION
                SELECT v_orc.profissional_id) x
          JOIN public.profissional_clinicas pc
            ON pc.profissional_id = x.pid AND pc.clinica_id = v_orc.clinica_id AND pc.ativo
         WHERE x.pid IS NOT NULL
        ON CONFLICT DO NOTHING;

        INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, profissional_id, valor_pago,
                                                sessoes_totais, sessoes_realizadas, status, comissao_percentual,
                                                pagamento_escolha)
        VALUES (v_orc.clinica_id, v_template, v_orc.cliente_id, v_orc.profissional_id, v_valor,
                v_sessoes, 0, 'ativo', 0, COALESCE(p_pagamento, 'clinica'))
        RETURNING id INTO v_contrato;
    END IF;

    UPDATE public.orcamentos
       SET status = 'aprovado', pacote_contratado_id = v_contrato, atualizado_em = now()
     WHERE id = v_orc.id;
    RETURN v_contrato;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_converter(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_converter(UUID, TEXT) TO service_role;

-- ── 10. A cliente pelo link (sem login) ─────────────────────────────────────
-- Abrir o link não muda nada (o leitor de e-mail abre links sozinho). Mostra
-- só o primeiro nome da cliente. Rascunho não aparece.
CREATE OR REPLACE FUNCTION public.orcamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'id', o.id,
        'status', CASE WHEN o.status IN ('enviado', 'aguardando_pagamento') AND o.validade < public.fn_hoje_sp()
                       THEN 'vencido' ELSE o.status END,
        'clinica', jsonb_build_object('nome', cl.nome_comercial, 'slug', cl.slug, 'logo', cl.logo_url),
        'cliente_primeiro_nome', split_part(btrim(COALESCE(cli.nome_completo, '')), ' ', 1),
        'profissional', pr.nome_completo,
        'validade', o.validade,
        'enviado_em', o.enviado_em,
        'respondido_em', o.respondido_em,
        'subtotal', o.subtotal,
        'desconto_tipo', o.desconto_tipo,
        'desconto_valor', o.desconto_valor,
        'total', o.total,
        'sinal_percentual', o.sinal_percentual,
        'valor_sinal', CASE WHEN o.sinal_percentual IS NOT NULL
                            THEN round(o.total * o.sinal_percentual / 100, 2) END,
        'observacoes', o.observacoes,
        'pagamento_escolha', o.pagamento_escolha,
        'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                     'tipo', i.tipo, 'nome', i.nome, 'quantidade', i.quantidade,
                     'valor_unitario', i.valor_unitario, 'valor_bruto', i.valor_bruto,
                     'servicos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nome', s ->> 'nome',
                                                                              'sessoes', (s ->> 'sessoes')::int)), '[]'::jsonb)
                                    FROM jsonb_array_elements(i.servicos) s))
                     ORDER BY i.ordem)
                   FROM public.orcamento_itens i WHERE i.orcamento_id = o.id), '[]'::jsonb)
    )
      FROM public.orcamentos o
      JOIN public.clinicas cl ON cl.id = o.clinica_id
      LEFT JOIN public.perfis cli ON cli.id = o.cliente_id
      LEFT JOIN public.perfis pr ON pr.id = o.profissional_id
     WHERE o.token = p_token AND o.status <> 'rascunho';
$$;
REVOKE ALL ON FUNCTION public.orcamento_por_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.orcamento_por_token(UUID) TO anon, authenticated, service_role;

-- Aprovar ou recusar. Aprovar pede o nome completo e aceita a escolha do
-- pagamento ('online' ou 'clinica'; com sinal, obrigatória; sem sinal, o
-- padrão é na clínica). Devolve a situação nova.
CREATE OR REPLACE FUNCTION public.responder_orcamento(
    p_token     UUID,
    p_aprovar   BOOLEAN,
    p_nome      TEXT DEFAULT NULL,
    p_pagamento TEXT DEFAULT NULL,
    p_motivo    TEXT DEFAULT NULL
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_orc     public.orcamentos;
    v_nome    TEXT := regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g');
    v_escolha TEXT;
    v_ip      TEXT;
    v_status  TEXT;
    v_cliente TEXT;
BEGIN
    SELECT * INTO v_orc FROM public.orcamentos WHERE token = p_token FOR UPDATE;
    IF NOT FOUND OR v_orc.status = 'rascunho' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.link_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF v_orc.respondido_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.ja_respondido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_orc.status = 'vencido' OR (v_orc.status = 'enviado' AND v_orc.validade < public.fn_hoje_sp()) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.vencido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_orc.status <> 'enviado' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF p_aprovar IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.indisponivel') USING ERRCODE = 'check_violation';
    END IF;

    v_ip := left(split_part(COALESCE(public.fn_requisicao_cabecalho('cf-connecting-ip'),
                                     public.fn_requisicao_cabecalho('x-forwarded-for'),
                                     public.fn_requisicao_cabecalho('x-real-ip'), ''), ',', 1), 64);

    IF NOT p_aprovar THEN
        IF char_length(COALESCE(p_motivo, '')) > 500 THEN
            RAISE EXCEPTION '%', public.msg('orcamento.motivo_longo') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.orcamentos
           SET status = 'recusado', respondido_em = now(),
               recusa_motivo = public.fn_texto_ou_nulo(p_motivo),
               aceite_ip = NULLIF(btrim(v_ip), ''),
               aceite_navegador = left(public.fn_requisicao_cabecalho('user-agent'), 300),
               atualizado_em = now()
         WHERE id = v_orc.id;
        v_status := 'recusado';
    ELSE
        IF char_length(v_nome) < 3 OR char_length(v_nome) > 120 OR position(' ' IN v_nome) = 0 THEN
            RAISE EXCEPTION '%', public.msg('orcamento.nome_aceite') USING ERRCODE = 'check_violation';
        END IF;
        IF (p_pagamento IS NOT NULL AND p_pagamento NOT IN ('online', 'clinica'))
           OR (p_pagamento IS NULL AND v_orc.sinal_percentual IS NOT NULL) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.escolha_pagamento') USING ERRCODE = 'check_violation';
        END IF;
        v_escolha := COALESCE(p_pagamento, 'clinica');

        UPDATE public.orcamentos
           SET respondido_em = now(),
               aceite_nome = v_nome,
               aceite_ip = NULLIF(btrim(v_ip), ''),
               aceite_navegador = left(public.fn_requisicao_cabecalho('user-agent'), 300),
               aceite_hash = v_orc.conteudo_hash,
               pagamento_escolha = v_escolha,
               atualizado_em = now()
         WHERE id = v_orc.id;

        IF v_escolha = 'online' THEN
            UPDATE public.orcamentos SET status = 'aguardando_pagamento' WHERE id = v_orc.id;
            v_status := 'aguardando_pagamento';
        ELSE
            PERFORM public.fn_orcamento_converter(v_orc.id, 'clinica');
            v_status := 'aprovado';
        END IF;
    END IF;

    -- Aviso para a responsável.
    IF v_orc.profissional_id IS NOT NULL THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_orc.profissional_id, v_orc.clinica_id,
                CASE WHEN v_status = 'recusado' THEN 'Orçamento recusado' ELSE 'Orçamento aprovado' END,
                COALESCE(v_cliente, 'A cliente')
                    || CASE v_status
                           WHEN 'recusado' THEN ' recusou o orçamento de '
                           WHEN 'aguardando_pagamento' THEN ' aprovou o orçamento de '
                           ELSE ' aprovou o orçamento de ' END
                    || 'R$ ' || translate(to_char(v_orc.total, 'FM999,999,990.00'), ',.', '.,')
                    || CASE WHEN v_status = 'aguardando_pagamento' THEN ' e vai pagar online.' ELSE '.' END,
                'orcamento',
                jsonb_build_object('orcamentoId', v_orc.id, 'status', v_status));
    END IF;
    RETURN v_status;
END;
$$;
REVOKE ALL ON FUNCTION public.responder_orcamento(UUID, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.responder_orcamento(UUID, BOOLEAN, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

-- A cliente logada vê os orçamentos dela (menos os rascunhos).
CREATE OR REPLACE FUNCTION public.meus_orcamentos()
RETURNS TABLE (
    id           UUID,
    token        UUID,
    clinica_id   UUID,
    clinica_nome TEXT,
    status       TEXT,
    total        NUMERIC,
    validade     DATE,
    enviado_em   TIMESTAMPTZ,
    respondido_em TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT o.id, o.token, o.clinica_id, cl.nome_comercial,
           CASE WHEN o.status IN ('enviado', 'aguardando_pagamento') AND o.validade < public.fn_hoje_sp()
                THEN 'vencido' ELSE o.status END,
           o.total, o.validade, o.enviado_em, o.respondido_em
      FROM public.orcamentos o
      JOIN public.clinicas cl ON cl.id = o.clinica_id
     WHERE auth.uid() IS NOT NULL
       AND o.cliente_id = auth.uid()
       AND o.status <> 'rascunho'
     ORDER BY o.enviado_em DESC NULLS LAST
     LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.meus_orcamentos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_orcamentos() TO authenticated, service_role;

-- ── 11. Vencidos (cron diário) ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_vencer_orcamentos()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_n INT;
BEGIN
    UPDATE public.orcamentos
       SET status = 'vencido', atualizado_em = now()
     WHERE status IN ('enviado', 'aguardando_pagamento')
       AND validade < public.fn_hoje_sp();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_vencer_orcamentos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_vencer_orcamentos() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'vencer_orcamentos') THEN
        PERFORM cron.unschedule('vencer_orcamentos');
    END IF;
END $$;
-- 00:23 em Brasília.
SELECT cron.schedule('vencer_orcamentos', '23 3 * * *', $$SELECT public.fn_vencer_orcamentos();$$);
