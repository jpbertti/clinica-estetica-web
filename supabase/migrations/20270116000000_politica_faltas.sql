-- ============================================================================
-- Item 13.2, PR A: política de faltas (banco)
-- ----------------------------------------------------------------------------
-- Escopo aprovado em 23/12/2026 (todas as recomendações; limite do 10.3 em 5).
--
-- Contador: cada atendimento que vira "Falta" (no_show ou o antigo ausente)
-- gera um registro em faltas_ocorrencias. Conta o que aconteceu nos últimos
-- 12 meses, só na própria clínica. A equipe (admin ou permissão caixa) pode
-- desconsiderar uma falta (com o motivo) e liberar a cliente, o que vale até a
-- próxima falta. O cancelamento fora do prazo feito pela cliente também gera
-- um registro, que aparece na ficha mas não conta para o sinal nem o bloqueio.
--
-- Política (politica_faltas, uma linha por clínica, tudo desligado sem linha):
--   * sinal obrigatório a partir de N faltas: a reserva da cliente nasce com
--     sinal_exigido_ate = agora + 30 min. Sem pagamento até lá, o cron
--     cancelar_reservas_sem_sinal (a cada 5 min) cancela e avisa a cliente.
--     Só serviço avulso com valor; só com pagamento online disponível;
--   * bloqueio da reserva online a partir de N faltas: a cliente não reserva
--     nem entra na lista de espera sozinha (a equipe continua agendando);
--   * taxa de cancelamento fora do prazo: % do serviço ou valor fixo, com a
--     opção de cobrar também na falta. A regra fica gravada na reserva
--     (agendamentos.politica_taxa) quando a cliente reserva pelo app; mudar a
--     política depois não muda o que ela já aceitou. Reserva feita pela equipe
--     não leva taxa.
--
-- Cancelar fora do prazo: com a taxa gravada na reserva, a cliente cancela
-- pelo app (cliente_cancelar_com_taxa) ou pelo link do lembrete
-- (agendamento_acao_token 'cancelar_com_taxa'). A taxa sai primeiro do que já
-- foi pago (o resto fica "a devolver"); o que faltar fica pendente na ficha,
-- para receber no caixa (receber_taxa_falta), por link de pagamento
-- (taxa_no_link) ou dispensar (dispensar_taxa_falta). Sem taxa na reserva,
-- continua como antes: depois do prazo, só falando com a clínica.
--
-- 10.3: o limite de reservas da cliente passa de 3 pendentes para 5 em aberto
-- (pendentes ou confirmadas, futuras, fora as sessões de pacote).
--
-- process-payment: com sinal exigido, cobra o % da clínica (ou 50%) mesmo
-- que ela não ofereça sinal às outras clientes.
--
-- Teste: supabase/tests/politica_faltas.sql
-- ============================================================================

-- ── 1. Tabelas e colunas ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.politica_faltas (
    clinica_id      UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    sinal_ativo     BOOLEAN NOT NULL DEFAULT false,
    sinal_faltas    INT NOT NULL DEFAULT 2 CHECK (sinal_faltas BETWEEN 1 AND 10),
    bloqueio_ativo  BOOLEAN NOT NULL DEFAULT false,
    bloqueio_faltas INT NOT NULL DEFAULT 3 CHECK (bloqueio_faltas BETWEEN 1 AND 10),
    taxa_ativa      BOOLEAN NOT NULL DEFAULT false,
    taxa_tipo       TEXT NOT NULL DEFAULT 'percentual' CHECK (taxa_tipo IN ('percentual', 'fixo')),
    taxa_valor      NUMERIC(10,2) NOT NULL DEFAULT 30 CHECK (taxa_valor > 0 AND taxa_valor <= 10000),
    taxa_na_falta   BOOLEAN NOT NULL DEFAULT false,
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    CONSTRAINT chk_politica_taxa_pct CHECK (taxa_tipo <> 'percentual' OR taxa_valor <= 100)
);

CREATE TABLE IF NOT EXISTS public.faltas_ocorrencias (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id            UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id            UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    agendamento_id        UUID NOT NULL UNIQUE REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    tipo                  TEXT NOT NULL CHECK (tipo IN ('falta', 'cancelamento_tardio')),
    data_hora             TIMESTAMPTZ NOT NULL,
    taxa_valor            NUMERIC(10,2) CHECK (taxa_valor IS NULL OR taxa_valor >= 0),
    taxa_abatida          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (taxa_abatida >= 0),
    devolver              NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (devolver >= 0),
    taxa_status           TEXT CHECK (taxa_status IS NULL OR taxa_status IN ('quitada', 'pendente', 'paga', 'dispensada')),
    taxa_forma            TEXT,
    taxa_resolvida_em     TIMESTAMPTZ,
    taxa_resolvida_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    taxa_motivo           TEXT CHECK (taxa_motivo IS NULL OR char_length(taxa_motivo) <= 300),
    conta_id              UUID REFERENCES public.contas(id) ON DELETE SET NULL,
    cobranca_avulsa_id    UUID REFERENCES public.cobrancas_avulsas(id) ON DELETE SET NULL,
    desconsiderada_em     TIMESTAMPTZ,
    desconsiderada_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    desconsiderada_motivo TEXT CHECK (desconsiderada_motivo IS NULL OR char_length(desconsiderada_motivo) <= 300),
    -- clock_timestamp: a ordem entre falta e liberação vale até na mesma transação.
    criado_em             TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT chk_falta_taxa CHECK (taxa_valor IS NULL OR taxa_abatida <= taxa_valor)
);
CREATE INDEX IF NOT EXISTS idx_faltas_ocorrencias_cliente
    ON public.faltas_ocorrencias (clinica_id, cliente_id, data_hora DESC);
CREATE INDEX IF NOT EXISTS idx_faltas_ocorrencias_cobranca
    ON public.faltas_ocorrencias (cobranca_avulsa_id) WHERE cobranca_avulsa_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.faltas_liberacoes (
    clinica_id   UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id   UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    liberada_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    liberada_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    PRIMARY KEY (clinica_id, cliente_id)
);

ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS sinal_exigido_ate TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS politica_taxa JSONB;
COMMENT ON COLUMN public.agendamentos.sinal_exigido_ate IS
    'Política de faltas: a reserva da cliente pede sinal; sem pagamento até esta hora, o cron cancela.';
COMMENT ON COLUMN public.agendamentos.politica_taxa IS
    'Política de faltas: a taxa aceita na reserva ({tipo, valor, na_falta}); NULL = sem taxa.';
CREATE INDEX IF NOT EXISTS idx_ag_sinal_exigido
    ON public.agendamentos (sinal_exigido_ate) WHERE sinal_exigido_ate IS NOT NULL AND status = 'pendente';

-- Faltas que já existiam entram no contador (sem taxa).
INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora, criado_em)
SELECT a.clinica_id, a.cliente_id, a.id, 'falta', a.data_hora, a.data_hora
  FROM public.agendamentos a
 WHERE a.status IN ('no_show', 'ausente')
ON CONFLICT (agendamento_id) DO NOTHING;

-- ── 2. Quem lê e quem escreve ───────────────────────────────────────────────
-- Toda escrita passa pelas funções abaixo.
ALTER TABLE public.politica_faltas    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faltas_ocorrencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faltas_liberacoes  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.politica_faltas, public.faltas_ocorrencias, public.faltas_liberacoes FROM anon, authenticated;
-- A política é pública: a cliente vê a taxa antes de reservar.
GRANT SELECT ON public.politica_faltas TO anon, authenticated;
GRANT SELECT ON public.faltas_ocorrencias, public.faltas_liberacoes TO authenticated;

DROP POLICY IF EXISTS "Política de faltas: todos leem" ON public.politica_faltas;
CREATE POLICY "Política de faltas: todos leem" ON public.politica_faltas
    FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Faltas: equipe e a própria cliente leem" ON public.faltas_ocorrencias;
CREATE POLICY "Faltas: equipe e a própria cliente leem" ON public.faltas_ocorrencias
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR cliente_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "Liberação de faltas: equipe lê" ON public.faltas_liberacoes;
CREATE POLICY "Liberação de faltas: equipe lê" ON public.faltas_liberacoes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('reserva.limite_pendentes', 'Você já tem 5 agendamentos marcados nesta clínica. Espere passar um deles ou cancele um para marcar outro.'),
    ('faltas.reserva_bloqueada', 'Por causa de faltas anteriores, esta clínica pede que você agende falando com ela. Chame a clínica pelo WhatsApp.'),
    ('faltas.sem_permissao', 'Você não tem permissão para mexer nas faltas desta clínica.'),
    ('faltas.politica_invalida', 'Confira a política: faltas de 1 a 10, o bloqueio com mais faltas que o sinal, e a taxa de 1 a 100 por cento ou de R$ 1 a R$ 10.000.'),
    ('faltas.nao_encontrada', 'Registro de falta não encontrado nesta clínica.'),
    ('faltas.motivo_invalido', 'Diga o motivo, de 3 a 300 letras.'),
    ('faltas.nao_e_falta', 'Só uma falta pode ser desconsiderada.'),
    ('faltas.ja_desconsiderada', 'Esta falta já foi desconsiderada.'),
    ('faltas.cliente_invalida', 'Cliente não encontrada nesta clínica.'),
    ('faltas.taxa_indisponivel', 'Esta taxa não está pendente.'),
    ('faltas.taxa_em_link', 'Esta taxa está num link de pagamento aberto. Cancele o link antes.'),
    ('faltas.taxa_ja_paga', 'A taxa desta falta já foi paga, e a falta não pode mais ser desfeita.'),
    ('faltas.forma_invalida', 'Escolha a forma de pagamento.'),
    ('faltas.caixa_fechado', 'Abra o caixa para receber a taxa.'),
    ('faltas.link_invalido', 'O link precisa estar aberto e ser da mesma cliente.'),
    ('faltas.agendamento_nao_encontrado', 'Agendamento não encontrado.'),
    ('faltas.agendamento_encerrado', 'Este agendamento não pode mais ser cancelado.'),
    ('faltas.dentro_do_prazo', 'Ainda está no prazo: o cancelamento não tem taxa.'),
    ('faltas.sem_taxa', 'O prazo para cancelar pelo app já passou. Fale com a clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Peças internas ───────────────────────────────────────────────────────
-- Valor da taxa pela regra gravada na reserva. NULL quando não há taxa.
CREATE OR REPLACE FUNCTION public.fn_falta_taxa(p_regra JSONB, p_base NUMERIC)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_regra IS NULL OR COALESCE(p_base, 0) <= 0 THEN NULL
        WHEN p_regra ->> 'tipo' = 'fixo' THEN LEAST((p_regra ->> 'valor')::NUMERIC, p_base)
        ELSE round(p_base * (p_regra ->> 'valor')::NUMERIC / 100, 2)
    END;
$$;

-- Quanto a cliente já pagou do atendimento.
CREATE OR REPLACE FUNCTION public.fn_falta_pago_antes(p_ag public.agendamentos)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT GREATEST(COALESCE(p_ag.valor_pago, 0),
                    CASE WHEN COALESCE(p_ag.pago, false) THEN COALESCE(p_ag.valor_total, 0) ELSE 0 END);
$$;

-- Situação de uma cliente numa clínica.
CREATE OR REPLACE FUNCTION public.fn_faltas_situacao(p_clinica UUID, p_cliente UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pol      public.politica_faltas;
    v_lib      TIMESTAMPTZ;
    v_faltas   INT;
    v_tardios  INT;
    v_depois   INT;
    v_pendente NUMERIC;
    v_pct      NUMERIC;
    v_vigente  BOOLEAN;
BEGIN
    SELECT * INTO v_pol FROM public.politica_faltas WHERE clinica_id = p_clinica;
    SELECT l.liberada_em INTO v_lib FROM public.faltas_liberacoes l
     WHERE l.clinica_id = p_clinica AND l.cliente_id = p_cliente;

    SELECT count(*) FILTER (WHERE o.tipo = 'falta' AND o.desconsiderada_em IS NULL),
           count(*) FILTER (WHERE o.tipo = 'cancelamento_tardio'),
           count(*) FILTER (WHERE o.tipo = 'falta' AND o.desconsiderada_em IS NULL
                              AND v_lib IS NOT NULL AND o.criado_em > v_lib)
      INTO v_faltas, v_tardios, v_depois
      FROM public.faltas_ocorrencias o
     WHERE o.clinica_id = p_clinica AND o.cliente_id = p_cliente
       AND o.data_hora > now() - interval '12 months';

    SELECT COALESCE(sum(o.taxa_valor - o.taxa_abatida), 0) INTO v_pendente
      FROM public.faltas_ocorrencias o
     WHERE o.clinica_id = p_clinica AND o.cliente_id = p_cliente AND o.taxa_status = 'pendente';

    SELECT LEAST(GREATEST(COALESCE(pc.percentual_sinal, 50), 1), 100) INTO v_pct
      FROM public.pagamentos_config pc WHERE pc.clinica_id = p_clinica;

    v_vigente := v_lib IS NOT NULL AND v_depois = 0;

    RETURN jsonb_build_object(
        'faltas', v_faltas,
        'cancelamentos_tardios', v_tardios,
        'liberada_em', v_lib,
        'liberacao_vigente', v_vigente,
        'exige_sinal', COALESCE(v_pol.sinal_ativo, false) AND v_faltas >= v_pol.sinal_faltas
                       AND NOT v_vigente AND public.fn_pagamento_online_disponivel(p_clinica),
        'bloqueada', COALESCE(v_pol.bloqueio_ativo, false) AND v_faltas >= v_pol.bloqueio_faltas
                     AND NOT v_vigente,
        'taxa_pendente', v_pendente,
        'pct_sinal', COALESCE(v_pct, 50));
END;
$$;

-- O que acontece se a cliente cancelar agora.
CREATE OR REPLACE FUNCTION public.fn_falta_previa(p_ag public.agendamentos)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_prazo   INT;
    v_dentro  BOOLEAN;
    v_aberto  BOOLEAN;
    v_taxa    NUMERIC;
    v_pago    NUMERIC;
    v_abatido NUMERIC;
BEGIN
    SELECT prazo_cancelamento_horas INTO v_prazo
      FROM public.configuracoes_clinica WHERE clinica_id = p_ag.clinica_id;
    v_prazo  := COALESCE(v_prazo, 24);
    v_aberto := p_ag.status IN ('pendente', 'confirmado') AND p_ag.data_hora > now();
    v_dentro := p_ag.data_hora - make_interval(hours => v_prazo) > now();
    v_taxa   := CASE WHEN v_dentro THEN NULL ELSE public.fn_falta_taxa(p_ag.politica_taxa, p_ag.valor_total) END;
    v_pago   := public.fn_falta_pago_antes(p_ag);
    v_abatido := LEAST(COALESCE(v_taxa, 0), v_pago);

    RETURN jsonb_build_object(
        'prazo_horas', v_prazo,
        'dentro_prazo', v_dentro,
        'pode_cancelar', v_aberto AND (v_dentro OR v_taxa IS NOT NULL),
        'taxa', COALESCE(v_taxa, 0),
        'pago', v_pago,
        'abatido', v_abatido,
        'a_pagar', COALESCE(v_taxa, 0) - v_abatido,
        'devolver', v_pago - v_abatido);
END;
$$;

-- Cancela fora do prazo com a taxa da reserva. Quem chama já conferiu quem é.
CREATE OR REPLACE FUNCTION public.fn_falta_cancelar_com_taxa(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_prev  JSONB;
    v_taxa  NUMERIC;
    v_abat  NUMERIC;
    v_dev   NUMERIC;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF a.status NOT IN ('pendente', 'confirmado') OR a.data_hora <= now() THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_encerrado') USING ERRCODE = 'check_violation';
    END IF;
    v_prev := public.fn_falta_previa(a);
    IF (v_prev ->> 'dentro_prazo')::BOOLEAN THEN
        RAISE EXCEPTION '%', public.msg('faltas.dentro_do_prazo') USING ERRCODE = 'check_violation';
    END IF;
    IF a.politica_taxa IS NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_taxa') USING ERRCODE = 'check_violation';
    END IF;

    v_taxa := (v_prev ->> 'taxa')::NUMERIC;
    v_abat := (v_prev ->> 'abatido')::NUMERIC;
    v_dev  := (v_prev ->> 'devolver')::NUMERIC;

    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_dev > 0
     WHERE id = a.id;

    INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora,
                                           taxa_valor, taxa_abatida, devolver, taxa_status)
    VALUES (a.clinica_id, a.cliente_id, a.id, 'cancelamento_tardio', a.data_hora,
            v_taxa, v_abat, v_dev,
            CASE WHEN v_taxa <= 0 THEN NULL WHEN v_abat >= v_taxa THEN 'quitada' ELSE 'pendente' END);

    RETURN jsonb_build_object('status', 'cancelado', 'taxa', v_taxa, 'abatido', v_abat,
                              'a_pagar', v_taxa - v_abat, 'devolver', v_dev,
                              'reembolso_pendente', v_dev > 0);
END;
$$;

-- Cliente e permissão da equipe para uma ocorrência (trava a linha).
CREATE OR REPLACE FUNCTION public.fn_falta_da_equipe(p_ocorrencia UUID)
RETURNS public.faltas_ocorrencias
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    o public.faltas_ocorrencias;
BEGIN
    SELECT * INTO o FROM public.faltas_ocorrencias WHERE id = p_ocorrencia FOR UPDATE;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(o.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('faltas.nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(o.clinica_id, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN o;
END;
$$;

-- ── 5. Gatilhos ─────────────────────────────────────────────────────────────
-- Situação da cliente logada (o gatilho da reserva usa; a tela também).
CREATE OR REPLACE FUNCTION public.minha_situacao_faltas(p_clinica UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN public.fn_faltas_situacao(p_clinica, auth.uid());
END;
$$;

-- Reserva da cliente: bloqueio, sinal exigido e a taxa aceita.
-- SECURITY INVOKER: fn_requisicao_do_app depende do papel de quem chama.
-- Roda depois de trg_guard_limite_reserva (ordem alfabética), que marca
-- criado_pela_cliente.
CREATE OR REPLACE FUNCTION public.fn_politica_faltas_reserva()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_sit JSONB;
    v_pol RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.sinal_exigido_ate := OLD.sinal_exigido_ate;
        NEW.politica_taxa := OLD.politica_taxa;
        RETURN NEW;
    END IF;

    NEW.sinal_exigido_ate := NULL;
    NEW.politica_taxa := NULL;
    IF NOT NEW.criado_pela_cliente THEN
        RETURN NEW;
    END IF;

    v_sit := public.minha_situacao_faltas(NEW.clinica_id);
    IF COALESCE((v_sit ->> 'bloqueada')::BOOLEAN, false) THEN
        RAISE EXCEPTION '%', public.msg('faltas.reserva_bloqueada') USING ERRCODE = 'P0001';
    END IF;

    IF NEW.pacote_contratado_id IS NULL AND COALESCE(NEW.valor_total, 0) > 0 THEN
        IF COALESCE((v_sit ->> 'exige_sinal')::BOOLEAN, false) THEN
            NEW.sinal_exigido_ate := now() + interval '30 minutes';
        END IF;
        SELECT taxa_ativa, taxa_tipo, taxa_valor, taxa_na_falta INTO v_pol
          FROM public.politica_faltas WHERE clinica_id = NEW.clinica_id;
        IF FOUND AND v_pol.taxa_ativa THEN
            NEW.politica_taxa := jsonb_build_object('tipo', v_pol.taxa_tipo, 'valor', v_pol.taxa_valor,
                                                    'na_falta', v_pol.taxa_na_falta);
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_politica_faltas_reserva ON public.agendamentos;
CREATE TRIGGER trg_politica_faltas_reserva
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_politica_faltas_reserva();

-- Lista de espera: a cliente bloqueada não entra sozinha.
CREATE OR REPLACE FUNCTION public.fn_politica_faltas_espera()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app()
       OR NEW.cliente_id IS DISTINCT FROM auth.uid()
       OR public.is_clinic_member(NEW.clinica_id) THEN
        RETURN NEW;
    END IF;
    IF COALESCE((public.minha_situacao_faltas(NEW.clinica_id) ->> 'bloqueada')::BOOLEAN, false) THEN
        RAISE EXCEPTION '%', public.msg('faltas.reserva_bloqueada') USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_politica_faltas_espera ON public.lista_espera;
CREATE TRIGGER trg_politica_faltas_espera
    BEFORE INSERT ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.fn_politica_faltas_espera();

-- Atendimento vira falta: registra (com a taxa, se a reserva cobrava na
-- falta). Deixa de ser falta: apaga o registro, se a taxa não foi paga.
CREATE OR REPLACE FUNCTION public.fn_politica_faltas_status()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_taxa NUMERIC;
    v_abat NUMERIC;
BEGIN
    IF NEW.status IN ('no_show', 'ausente') AND OLD.status NOT IN ('no_show', 'ausente') THEN
        v_taxa := CASE WHEN COALESCE((NEW.politica_taxa ->> 'na_falta')::BOOLEAN, false)
                       THEN public.fn_falta_taxa(NEW.politica_taxa, NEW.valor_total) END;
        v_abat := LEAST(COALESCE(v_taxa, 0), public.fn_falta_pago_antes(NEW));
        INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora,
                                               taxa_valor, taxa_abatida, taxa_status)
        VALUES (NEW.clinica_id, NEW.cliente_id, NEW.id, 'falta', NEW.data_hora, v_taxa, v_abat,
                CASE WHEN COALESCE(v_taxa, 0) <= 0 THEN NULL WHEN v_abat >= v_taxa THEN 'quitada' ELSE 'pendente' END)
        ON CONFLICT (agendamento_id) DO NOTHING;
    ELSIF OLD.status IN ('no_show', 'ausente') AND NEW.status NOT IN ('no_show', 'ausente') THEN
        IF EXISTS (SELECT 1 FROM public.faltas_ocorrencias o
                    WHERE o.agendamento_id = NEW.id AND o.tipo = 'falta' AND o.taxa_status = 'paga') THEN
            RAISE EXCEPTION '%', public.msg('faltas.taxa_ja_paga') USING ERRCODE = 'check_violation';
        END IF;
        DELETE FROM public.faltas_ocorrencias WHERE agendamento_id = NEW.id AND tipo = 'falta';
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_politica_faltas_status ON public.agendamentos;
CREATE TRIGGER trg_politica_faltas_status
    AFTER UPDATE OF status ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_politica_faltas_status();

-- Link de pagamento com a taxa: pago quita, estornado volta a pendente,
-- cancelado ou vencido solta a taxa.
CREATE OR REPLACE FUNCTION public.fn_politica_faltas_link()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NULL;
    END IF;
    IF NEW.status = 'paga' THEN
        UPDATE public.faltas_ocorrencias
           SET taxa_status = 'paga', taxa_forma = 'link', taxa_resolvida_em = now()
         WHERE cobranca_avulsa_id = NEW.id AND taxa_status = 'pendente';
    ELSIF NEW.status = 'estornada' THEN
        UPDATE public.faltas_ocorrencias
           SET taxa_status = 'pendente', taxa_forma = NULL, taxa_resolvida_em = NULL, cobranca_avulsa_id = NULL
         WHERE cobranca_avulsa_id = NEW.id AND taxa_status = 'paga' AND taxa_forma = 'link';
    ELSIF NEW.status IN ('cancelada', 'vencida') THEN
        UPDATE public.faltas_ocorrencias SET cobranca_avulsa_id = NULL
         WHERE cobranca_avulsa_id = NEW.id AND taxa_status = 'pendente';
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_politica_faltas_link ON public.cobrancas_avulsas;
CREATE TRIGGER trg_politica_faltas_link
    AFTER UPDATE OF status ON public.cobrancas_avulsas
    FOR EACH ROW EXECUTE FUNCTION public.fn_politica_faltas_link();

-- ── 6. 10.3: até 5 reservas em aberto ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_motivo_limite_reserva(p_clinica UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.clinica_id = p_clinica
                 AND a.pacote_contratado_id IS NULL
                 AND a.status IN ('pendente', 'confirmado') AND a.data_hora > now()) >= 5
            THEN 'reserva.limite_pendentes'
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.criado_em > now() - interval '1 hour') >= 5
            THEN 'reserva.limite_hora'
    END;
$$;

-- ── 7. Funções para as telas ────────────────────────────────────────────────
-- Configuração (só o admin).
CREATE OR REPLACE FUNCTION public.salvar_politica_faltas(
    p_clinica UUID, p_sinal_ativo BOOLEAN, p_sinal_faltas INT,
    p_bloqueio_ativo BOOLEAN, p_bloqueio_faltas INT,
    p_taxa_ativa BOOLEAN, p_taxa_tipo TEXT, p_taxa_valor NUMERIC, p_taxa_na_falta BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_sinal_faltas IS NULL OR p_sinal_faltas NOT BETWEEN 1 AND 10
       OR p_bloqueio_faltas IS NULL OR p_bloqueio_faltas NOT BETWEEN 1 AND 10
       OR (COALESCE(p_sinal_ativo, false) AND COALESCE(p_bloqueio_ativo, false) AND p_bloqueio_faltas <= p_sinal_faltas)
       OR p_taxa_tipo IS NULL OR p_taxa_tipo NOT IN ('percentual', 'fixo')
       OR p_taxa_valor IS NULL OR p_taxa_valor < 1
       OR (p_taxa_tipo = 'percentual' AND p_taxa_valor > 100)
       OR (p_taxa_tipo = 'fixo' AND p_taxa_valor > 10000) THEN
        RAISE EXCEPTION '%', public.msg('faltas.politica_invalida') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.politica_faltas AS p (clinica_id, sinal_ativo, sinal_faltas, bloqueio_ativo, bloqueio_faltas,
                                             taxa_ativa, taxa_tipo, taxa_valor, taxa_na_falta,
                                             atualizado_em, atualizado_por)
    VALUES (p_clinica, COALESCE(p_sinal_ativo, false), p_sinal_faltas, COALESCE(p_bloqueio_ativo, false),
            p_bloqueio_faltas, COALESCE(p_taxa_ativa, false), p_taxa_tipo, round(p_taxa_valor, 2),
            COALESCE(p_taxa_na_falta, false), now(), auth.uid())
    ON CONFLICT (clinica_id) DO UPDATE
       SET sinal_ativo = EXCLUDED.sinal_ativo, sinal_faltas = EXCLUDED.sinal_faltas,
           bloqueio_ativo = EXCLUDED.bloqueio_ativo, bloqueio_faltas = EXCLUDED.bloqueio_faltas,
           taxa_ativa = EXCLUDED.taxa_ativa, taxa_tipo = EXCLUDED.taxa_tipo, taxa_valor = EXCLUDED.taxa_valor,
           taxa_na_falta = EXCLUDED.taxa_na_falta, atualizado_em = now(), atualizado_por = auth.uid();
END;
$$;

-- Situação de uma cliente (equipe).
CREATE OR REPLACE FUNCTION public.faltas_da_cliente(p_clinica UUID, p_cliente UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN public.fn_faltas_situacao(p_clinica, p_cliente);
END;
$$;

-- Faltas de várias clientes de uma vez (selo da agenda).
CREATE OR REPLACE FUNCTION public.faltas_por_cliente(p_clinica UUID, p_clientes UUID[])
RETURNS TABLE (cliente_id UUID, faltas INT)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN QUERY
    SELECT o.cliente_id, count(*)::INT
      FROM public.faltas_ocorrencias o
     WHERE o.clinica_id = p_clinica
       AND o.cliente_id = ANY ((COALESCE(p_clientes, ARRAY[]::UUID[]))[1:500])
       AND o.tipo = 'falta' AND o.desconsiderada_em IS NULL
       AND o.data_hora > now() - interval '12 months'
     GROUP BY o.cliente_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.desconsiderar_falta(p_ocorrencia UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    o public.faltas_ocorrencias;
BEGIN
    o := public.fn_falta_da_equipe(p_ocorrencia);
    IF o.tipo <> 'falta' THEN
        RAISE EXCEPTION '%', public.msg('faltas.nao_e_falta') USING ERRCODE = 'check_violation';
    END IF;
    IF o.desconsiderada_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.ja_desconsiderada') USING ERRCODE = 'check_violation';
    END IF;
    IF p_motivo IS NULL OR char_length(btrim(p_motivo)) NOT BETWEEN 3 AND 300 THEN
        RAISE EXCEPTION '%', public.msg('faltas.motivo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.faltas_ocorrencias
       SET desconsiderada_em = now(), desconsiderada_por = auth.uid(), desconsiderada_motivo = btrim(p_motivo)
     WHERE id = o.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.liberar_cliente_faltas(p_clinica UUID, p_cliente UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_clinic_member(p_clinica) THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.has_permissao(p_clinica, 'caixa') THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.faltas_ocorrencias o
                    WHERE o.clinica_id = p_clinica AND o.cliente_id = p_cliente) THEN
        RAISE EXCEPTION '%', public.msg('faltas.cliente_invalida') USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO public.faltas_liberacoes (clinica_id, cliente_id, liberada_em, liberada_por)
    VALUES (p_clinica, p_cliente, clock_timestamp(), auth.uid())
    ON CONFLICT (clinica_id, cliente_id) DO UPDATE
       SET liberada_em = clock_timestamp(), liberada_por = auth.uid();
END;
$$;

-- Dispensar: some o que falta pagar. No cancelamento fora do prazo, o que a
-- taxa tinha segurado do pagamento volta para "a devolver"; na falta, a
-- clínica fica com o que já recebeu (como antes da política).
CREATE OR REPLACE FUNCTION public.dispensar_taxa_falta(p_ocorrencia UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    o     public.faltas_ocorrencias;
    v_dev NUMERIC;
BEGIN
    o := public.fn_falta_da_equipe(p_ocorrencia);
    IF o.taxa_status IS NULL OR o.taxa_status NOT IN ('pendente', 'quitada') THEN
        RAISE EXCEPTION '%', public.msg('faltas.taxa_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF o.cobranca_avulsa_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.taxa_em_link') USING ERRCODE = 'check_violation';
    END IF;
    IF p_motivo IS NOT NULL AND char_length(p_motivo) > 300 THEN
        RAISE EXCEPTION '%', public.msg('faltas.motivo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    v_dev := o.devolver + CASE WHEN o.tipo = 'cancelamento_tardio' THEN o.taxa_abatida ELSE 0 END;
    UPDATE public.faltas_ocorrencias
       SET taxa_status = 'dispensada', taxa_resolvida_em = now(), taxa_resolvida_por = auth.uid(),
           taxa_motivo = NULLIF(btrim(COALESCE(p_motivo, '')), ''), devolver = v_dev
     WHERE id = o.id;
    IF v_dev > 0 THEN
        UPDATE public.agendamentos SET reembolso_pendente = true WHERE id = o.agendamento_id;
    END IF;
END;
$$;

-- Receber no caixa o que falta da taxa.
CREATE OR REPLACE FUNCTION public.receber_taxa_falta(p_ocorrencia UUID, p_forma TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    o       public.faltas_ocorrencias;
    v_caixa UUID;
    v_valor NUMERIC;
    v_nome  TEXT;
    v_conta UUID;
BEGIN
    o := public.fn_falta_da_equipe(p_ocorrencia);
    IF o.taxa_status IS DISTINCT FROM 'pendente' THEN
        RAISE EXCEPTION '%', public.msg('faltas.taxa_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF o.cobranca_avulsa_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.taxa_em_link') USING ERRCODE = 'check_violation';
    END IF;
    IF p_forma IS NULL OR p_forma NOT IN ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia') THEN
        RAISE EXCEPTION '%', public.msg('faltas.forma_invalida') USING ERRCODE = 'check_violation';
    END IF;
    SELECT c.id INTO v_caixa FROM public.caixas c
     WHERE c.clinica_id = o.clinica_id AND c.status = 'aberto'
     ORDER BY c.aberto_em DESC LIMIT 1;
    IF v_caixa IS NULL THEN
        RAISE EXCEPTION '%', public.msg('faltas.caixa_fechado') USING ERRCODE = 'check_violation';
    END IF;

    v_valor := o.taxa_valor - o.taxa_abatida;
    SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = o.cliente_id;
    INSERT INTO public.contas (clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                               forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                               cliente_id, caixa_id, criado_por, metadata)
    VALUES (o.clinica_id,
            CASE WHEN o.tipo = 'falta' THEN 'Taxa de falta' ELSE 'Taxa de cancelamento' END,
            'Cliente: ' || COALESCE(v_nome, 'N/A'),
            v_valor, 'receber', 'taxa_falta', p_forma, 'pago', public.fn_hoje_sp(), now(),
            o.cliente_id, v_caixa, auth.uid(),
            jsonb_build_object('origem', 'taxa_falta', 'ocorrencia_id', o.id, 'agendamento_id', o.agendamento_id))
    RETURNING id INTO v_conta;

    UPDATE public.faltas_ocorrencias
       SET taxa_status = 'paga', taxa_forma = p_forma, taxa_resolvida_em = now(),
           taxa_resolvida_por = auth.uid(), conta_id = v_conta
     WHERE id = o.id;
    RETURN v_conta;
END;
$$;

-- Prende a taxa a um link de pagamento aberto da mesma cliente (a tela cria o
-- link com um item de valor livre e chama esta função).
CREATE OR REPLACE FUNCTION public.taxa_no_link(p_ocorrencia UUID, p_cobranca UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    o     public.faltas_ocorrencias;
    v_cob public.cobrancas_avulsas;
BEGIN
    SELECT * INTO o FROM public.faltas_ocorrencias WHERE id = p_ocorrencia FOR UPDATE;
    IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_clinic_member(o.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('faltas.nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(o.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('faltas.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF o.taxa_status IS DISTINCT FROM 'pendente' THEN
        RAISE EXCEPTION '%', public.msg('faltas.taxa_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_cob FROM public.cobrancas_avulsas WHERE id = p_cobranca;
    IF NOT FOUND OR v_cob.clinica_id <> o.clinica_id OR v_cob.cliente_id IS DISTINCT FROM o.cliente_id
       OR v_cob.status <> 'aberta' THEN
        RAISE EXCEPTION '%', public.msg('faltas.link_invalido') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.faltas_ocorrencias SET cobranca_avulsa_id = v_cob.id WHERE id = o.id;
END;
$$;

-- Cliente: prévia e cancelamento fora do prazo pelo app.
CREATE OR REPLACE FUNCTION public.previa_cancelamento(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.agendamentos;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND OR auth.uid() IS NULL
       OR NOT (a.cliente_id = auth.uid() OR public.is_clinic_member(a.clinica_id)) THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    RETURN public.fn_falta_previa(a);
END;
$$;

CREATE OR REPLACE FUNCTION public.cliente_cancelar_com_taxa(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.agendamentos a WHERE a.id = p_agendamento AND a.cliente_id = auth.uid()) THEN
        RAISE EXCEPTION '%', public.msg('faltas.agendamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    RETURN public.fn_falta_cancelar_com_taxa(p_agendamento);
END;
$$;

-- Prévia pelo link do lembrete (sem login).
CREATE OR REPLACE FUNCTION public.previa_cancelamento_token(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.agendamentos;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('erro', 'nao_encontrado');
    END IF;
    RETURN public.fn_falta_previa(a);
END;
$$;

-- Link do lembrete: 'cancelar' segue igual (com a prévia no erro de prazo) e
-- 'cancelar_com_taxa' cancela fora do prazo quando a reserva tem taxa.
CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
    v_res       JSONB;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;
    IF a.data_hora <= now() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'expirado', 'status', a.status);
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
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status,
                                      'previa', public.fn_falta_previa(a));
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSIF p_acao = 'cancelar_com_taxa' THEN
        BEGIN
            v_res := public.fn_falta_cancelar_com_taxa(a.id);
        EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        RETURN v_res || jsonb_build_object('ok', true);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;

-- ── 8. Reserva sem o sinal exigido ──────────────────────────────────────────
-- Cancela a reserva que passou do prazo sem pagamento e avisa a cliente.
-- Cobrança gerada nos últimos 15 minutos segura a reserva mais um pouco (o
-- Pix pode estar sendo pago). Se o pagamento chegar depois do cancelamento,
-- fn_pagamento_confirmar já marca "a devolver".
CREATE OR REPLACE FUNCTION public.fn_cancelar_reservas_sem_sinal()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r   RECORD;
    v_n INT := 0;
BEGIN
    FOR r IN
        SELECT a.id, a.clinica_id, a.cliente_id, a.data_hora, s.nome AS servico, c.slug, c.nome AS clinica
          FROM public.agendamentos a
          JOIN public.servicos s ON s.id = a.servico_id
          JOIN public.clinicas c ON c.id = a.clinica_id
         WHERE a.sinal_exigido_ate IS NOT NULL
           AND a.sinal_exigido_ate < now()
           AND a.status = 'pendente'
           AND NOT COALESCE(a.pago, false)
           AND COALESCE(a.valor_pago, 0) = 0
           AND NOT EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                            WHERE t.agendamento_id = a.id AND t.status = 'pendente'
                              AND t.criado_em > now() - interval '15 minutes')
         FOR UPDATE OF a SKIP LOCKED
    LOOP
        UPDATE public.agendamentos SET status = 'cancelado' WHERE id = r.id AND status = 'pendente';
        IF FOUND THEN
            v_n := v_n + 1;
            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            VALUES (r.cliente_id, r.clinica_id, 'Reserva cancelada',
                    'Sua reserva de ' || r.servico || ' em '
                    || to_char(r.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
                    || ' foi cancelada porque o sinal não foi pago a tempo.',
                    'reserva_sem_sinal',
                    jsonb_build_object(
                        'url', '/c/' || r.slug, 'link', '/c/' || r.slug, 'agendamentoId', r.id,
                        'i18n', jsonb_build_object(
                            'titleKey', 'notificacoes.semSinal.title',
                            'msgKey', 'notificacoes.semSinal.msg',
                            'params', jsonb_build_object(
                                'servico', r.servico,
                                'quando', to_char(r.data_hora AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')))));
        END IF;
    END LOOP;
    RETURN v_n;
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cancelar_reservas_sem_sinal') THEN
        PERFORM cron.unschedule('cancelar_reservas_sem_sinal');
    END IF;
END $$;

SELECT cron.schedule('cancelar_reservas_sem_sinal', '*/5 * * * *',
                     $$SELECT public.fn_cancelar_reservas_sem_sinal();$$);

-- ── 9. Quem chama ───────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_falta_taxa(JSONB, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_falta_pago_antes(public.agendamentos) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_faltas_situacao(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_falta_previa(public.agendamentos) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_falta_cancelar_com_taxa(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_falta_da_equipe(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_politica_faltas_reserva() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_politica_faltas_espera() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_politica_faltas_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_politica_faltas_link() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_cancelar_reservas_sem_sinal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_faltas_situacao(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_cancelar_reservas_sem_sinal() TO service_role;

REVOKE ALL ON FUNCTION public.minha_situacao_faltas(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.salvar_politica_faltas(UUID, BOOLEAN, INT, BOOLEAN, INT, BOOLEAN, TEXT, NUMERIC, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.faltas_da_cliente(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.faltas_por_cliente(UUID, UUID[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desconsiderar_falta(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.liberar_cliente_faltas(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dispensar_taxa_falta(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.receber_taxa_falta(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.taxa_no_link(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.previa_cancelamento(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cliente_cancelar_com_taxa(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.previa_cancelamento_token(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.agendamento_acao_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.minha_situacao_faltas(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_politica_faltas(UUID, BOOLEAN, INT, BOOLEAN, INT, BOOLEAN, TEXT, NUMERIC, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.faltas_da_cliente(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.faltas_por_cliente(UUID, UUID[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desconsiderar_falta(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.liberar_cliente_faltas(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dispensar_taxa_falta(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.receber_taxa_falta(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.taxa_no_link(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.previa_cancelamento(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_com_taxa(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.previa_cancelamento_token(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated, service_role;
