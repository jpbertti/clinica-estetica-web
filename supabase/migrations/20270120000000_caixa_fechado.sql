-- ============================================================================
-- Caixa fechado não muda, e toda mudança fica registrada (auditoria 12/2026, P-02)
-- ----------------------------------------------------------------------------
-- Quem tinha só a permissão 'caixa' conseguia, chamando a API direto, alterar
-- um caixa já fechado, mudar ou apagar lançamentos recebidos e apagar o próprio
-- caixa, sem deixar rastro. A tela nunca ofereceu isso, mas o banco aceitava.
--
-- Agora:
--   - o caixa fechado não aceita alteração, e ninguém apaga caixa pelo app;
--   - lançamento de caixa fechado não entra, não muda de valor e não sai, nem
--     pelas funções do banco (venda, atendimento, despesa);
--   - pelo app só entra lançamento manual (sangria, entrada ou saída avulsa) em
--     caixa aberto; ninguém altera nem apaga lançamento direto na tabela;
--   - abertura e fechamento usam a hora do servidor e quem está logado;
--   - reabrir é só do admin da clínica, com motivo (reabrir_caixa);
--   - financeiro_auditoria guarda quem, quando, o valor antigo e o novo.
--
-- Os dados que já existem não mudam. Teste: supabase/tests/caixa_fechado.sql
-- ============================================================================

-- ── 1. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('caixa.fechado', 'Este caixa já foi fechado. Para mudar algo nele, peça ao admin da clínica para reabrir.'),
    ('caixa.abertura_fixa', 'Os dados de abertura do caixa não podem ser alterados.'),
    ('caixa.nao_encontrado', 'Caixa não encontrado.'),
    ('caixa.reabrir_so_admin', 'Só o admin da clínica pode reabrir um caixa.'),
    ('caixa.motivo_obrigatorio', 'Conte o motivo para reabrir o caixa (de 3 a 300 letras).'),
    ('caixa.ja_aberto', 'Já existe um caixa aberto nesta clínica. Feche-o antes de reabrir outro.'),
    ('caixa.ja_esta_aberto', 'Este caixa já está aberto.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 2. Registro das mudanças ────────────────────────────────────────────────
-- Sem nome nem descrição de cliente: só o que mudou no dinheiro.
CREATE TABLE IF NOT EXISTS public.financeiro_auditoria (
    id          BIGSERIAL PRIMARY KEY,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    usuario_id  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    tabela      TEXT NOT NULL CHECK (tabela IN ('caixas', 'contas')),
    registro_id UUID NOT NULL,
    caixa_id    UUID,
    acao        TEXT NOT NULL CHECK (acao IN ('abrir', 'fechar', 'reabrir', 'alterar', 'excluir')),
    motivo      TEXT,
    antes       JSONB,
    depois      JSONB,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_financeiro_auditoria_clinica
    ON public.financeiro_auditoria (clinica_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_financeiro_auditoria_caixa
    ON public.financeiro_auditoria (caixa_id, criado_em) WHERE caixa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_financeiro_auditoria_usuario
    ON public.financeiro_auditoria (usuario_id) WHERE usuario_id IS NOT NULL;

ALTER TABLE public.financeiro_auditoria ENABLE ROW LEVEL SECURITY;
-- Só leitura pelo app. Nem a service_role altera ou apaga uma linha.
REVOKE ALL ON public.financeiro_auditoria FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.financeiro_auditoria TO authenticated, service_role;
REVOKE ALL ON SEQUENCE public.financeiro_auditoria_id_seq FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS "Auditoria financeira: ler" ON public.financeiro_auditoria;
CREATE POLICY "Auditoria financeira: ler" ON public.financeiro_auditoria
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'financeiro'));

CREATE OR REPLACE FUNCTION public.fn_caixa_retrato(c public.caixas)
RETURNS JSONB
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT jsonb_build_object('status', c.status, 'saldo_inicial', c.saldo_inicial,
                              'saldo_final_real', c.saldo_final_real, 'aberto_em', c.aberto_em,
                              'fechado_em', c.fechado_em, 'usuario_id', c.usuario_id,
                              'observacoes', c.observacoes);
$$;

-- Os campos que mudam o total de um caixa ou do financeiro.
CREATE OR REPLACE FUNCTION public.fn_conta_retrato(c public.contas)
RETURNS JSONB
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT jsonb_build_object('valor', c.valor, 'tipo_conta', c.tipo_conta,
                              'status_pagamento', c.status_pagamento, 'categoria', c.categoria,
                              'forma_pagamento', c.forma_pagamento, 'data_pagamento', c.data_pagamento,
                              'caixa_id', c.caixa_id, 'clinica_id', c.clinica_id);
$$;

CREATE OR REPLACE FUNCTION public.trg_auditoria_caixa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_linha public.caixas := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    v_acao  TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND public.fn_caixa_retrato(OLD) = public.fn_caixa_retrato(NEW) THEN
        RETURN NULL;
    END IF;
    -- A clínica inteira está sendo apagada: o registro iria junto.
    IF NOT EXISTS (SELECT 1 FROM public.clinicas WHERE id = v_linha.clinica_id) THEN
        RETURN NULL;
    END IF;
    v_acao := CASE
        WHEN TG_OP = 'INSERT' THEN 'abrir'
        WHEN TG_OP = 'DELETE' THEN 'excluir'
        WHEN OLD.status = 'aberto' AND NEW.status = 'fechado' THEN 'fechar'
        WHEN OLD.status = 'fechado' AND NEW.status = 'aberto' THEN 'reabrir'
        ELSE 'alterar'
    END;
    INSERT INTO public.financeiro_auditoria
        (clinica_id, usuario_id, tabela, registro_id, caixa_id, acao, motivo, antes, depois)
    VALUES
        (v_linha.clinica_id, (SELECT id FROM public.perfis WHERE id = auth.uid()), 'caixas', v_linha.id, v_linha.id, v_acao,
         CASE WHEN v_acao = 'reabrir' THEN NULLIF(current_setting('app.caixa_motivo', true), '') END,
         CASE WHEN TG_OP <> 'INSERT' THEN public.fn_caixa_retrato(OLD) END,
         CASE WHEN TG_OP <> 'DELETE' THEN public.fn_caixa_retrato(NEW) END);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_auditoria_caixa ON public.caixas;
CREATE TRIGGER trg_auditoria_caixa
    AFTER INSERT OR UPDATE OR DELETE ON public.caixas
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_caixa();

-- Só o que já era dinheiro recebido ou pago. A inclusão não entra aqui: a
-- própria linha de contas guarda quem criou e quando.
CREATE OR REPLACE FUNCTION public.trg_auditoria_conta()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.status_pagamento <> 'pago' AND OLD.caixa_id IS NULL THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'UPDATE' AND public.fn_conta_retrato(OLD) = public.fn_conta_retrato(NEW) THEN
        RETURN NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinicas WHERE id = OLD.clinica_id) THEN
        RETURN NULL;
    END IF;
    INSERT INTO public.financeiro_auditoria
        (clinica_id, usuario_id, tabela, registro_id, caixa_id, acao, antes, depois)
    VALUES
        (OLD.clinica_id, (SELECT id FROM public.perfis WHERE id = auth.uid()), 'contas', OLD.id, OLD.caixa_id,
         CASE WHEN TG_OP = 'DELETE' THEN 'excluir' ELSE 'alterar' END,
         public.fn_conta_retrato(OLD),
         CASE WHEN TG_OP = 'UPDATE' THEN public.fn_conta_retrato(NEW) END);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_auditoria_conta ON public.contas;
CREATE TRIGGER trg_auditoria_conta
    AFTER UPDATE OR DELETE ON public.contas
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_conta();

-- ── 3. Trava do caixa ───────────────────────────────────────────────────────
-- Vale para o que chega direto do app (fn_requisicao_do_app); a reabertura
-- passa pela função reabrir_caixa.
CREATE OR REPLACE FUNCTION public.trg_guarda_caixa()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.status           := 'aberto';
        NEW.usuario_id       := auth.uid();
        NEW.aberto_em        := now();
        NEW.fechado_em       := NULL;
        NEW.saldo_final_real := NULL;
        RETURN NEW;
    END IF;

    IF OLD.status = 'fechado' THEN
        RAISE EXCEPTION '%', public.msg('caixa.fechado') USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.id, NEW.clinica_id, NEW.usuario_id, NEW.aberto_em, NEW.saldo_inicial)
       IS DISTINCT FROM (OLD.id, OLD.clinica_id, OLD.usuario_id, OLD.aberto_em, OLD.saldo_inicial) THEN
        RAISE EXCEPTION '%', public.msg('caixa.abertura_fixa') USING ERRCODE = 'check_violation';
    END IF;
    NEW.fechado_em := CASE WHEN NEW.status = 'fechado' THEN now() END;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guarda_caixa ON public.caixas;
CREATE TRIGGER trg_guarda_caixa
    BEFORE INSERT OR UPDATE ON public.caixas
    FOR EACH ROW EXECUTE FUNCTION public.trg_guarda_caixa();

-- Ninguém apaga caixa pelo app.
DROP POLICY IF EXISTS "Caixa: permissao exclui" ON public.caixas;

-- ── 4. Trava dos lançamentos ────────────────────────────────────────────────
-- Vale para toda pessoa logada, também por dentro das funções do banco. O
-- FOR SHARE segura o fechamento do caixa enquanto um lançamento entra nele.
CREATE OR REPLACE FUNCTION public.trg_guarda_conta_caixa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_velho  UUID := CASE WHEN TG_OP <> 'INSERT' THEN OLD.caixa_id END;
    v_novo   UUID := CASE WHEN TG_OP <> 'DELETE' THEN NEW.caixa_id END;
    v_volta  public.contas := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    v_status TEXT;
BEGIN
    IF auth.uid() IS NULL OR (v_velho IS NULL AND v_novo IS NULL) THEN
        RETURN v_volta;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        -- Título, observação e comprovante continuam livres; a categoria de uma
        -- despesa também, porque não muda o total do caixa.
        IF public.fn_conta_retrato(OLD) - (CASE WHEN OLD.despesa THEN 'categoria' ELSE '' END)
           = public.fn_conta_retrato(NEW) - (CASE WHEN OLD.despesa THEN 'categoria' ELSE '' END) THEN
            RETURN v_volta;
        END IF;
    END IF;
    FOR v_status IN
        SELECT status FROM public.caixas WHERE id IN (v_velho, v_novo) ORDER BY id FOR SHARE
    LOOP
        IF v_status = 'fechado' THEN
            RAISE EXCEPTION '%', public.msg('caixa.fechado') USING ERRCODE = 'check_violation';
        END IF;
    END LOOP;
    RETURN v_volta;
END;
$$;

DROP TRIGGER IF EXISTS trg_guarda_conta_caixa ON public.contas;
CREATE TRIGGER trg_guarda_conta_caixa
    BEFORE INSERT OR UPDATE OR DELETE ON public.contas
    FOR EACH ROW EXECUTE FUNCTION public.trg_guarda_conta_caixa();

-- Pelo app, só entra lançamento manual, em caixa da clínica e no próprio nome.
-- Venda, atendimento, pacote e despesa entram pelas funções do banco.
DROP POLICY IF EXISTS "Conta: gerencia" ON public.contas;
DROP POLICY IF EXISTS "Conta: caixa lança" ON public.contas;
CREATE POLICY "Conta: caixa lança" ON public.contas
    FOR INSERT TO authenticated
    WITH CHECK (
        public.has_permissao(clinica_id, 'caixa')
        AND NOT despesa
        AND valor > 0
        AND status_pagamento = 'pago'
        AND categoria IN ('sangria', 'geral')
        AND criado_por = auth.uid()
        AND public.fn_caixa_da_clinica(caixa_id, clinica_id)
    );

-- ── 5. Reabrir ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reabrir_caixa(p_caixa UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v        public.caixas;
    v_motivo TEXT := btrim(COALESCE(p_motivo, ''));
BEGIN
    SELECT * INTO v FROM public.caixas WHERE id = p_caixa FOR UPDATE;
    IF NOT FOUND OR NOT (public.is_clinic_member(v.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('caixa.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('caixa.reabrir_so_admin') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF length(v_motivo) NOT BETWEEN 3 AND 300 THEN
        RAISE EXCEPTION '%', public.msg('caixa.motivo_obrigatorio') USING ERRCODE = 'check_violation';
    END IF;
    IF v.status = 'aberto' THEN
        RAISE EXCEPTION '%', public.msg('caixa.ja_esta_aberto') USING ERRCODE = 'check_violation';
    END IF;

    PERFORM set_config('app.caixa_motivo', v_motivo, true);
    BEGIN
        UPDATE public.caixas SET status = 'aberto', fechado_em = NULL WHERE id = v.id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION '%', public.msg('caixa.ja_aberto') USING ERRCODE = 'check_violation';
    END;
    PERFORM set_config('app.caixa_motivo', '', true);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_caixa_retrato(public.caixas) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_conta_retrato(public.contas) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_auditoria_caixa() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_auditoria_conta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_guarda_caixa() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_guarda_conta_caixa() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reabrir_caixa(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reabrir_caixa(UUID, TEXT) TO authenticated;
