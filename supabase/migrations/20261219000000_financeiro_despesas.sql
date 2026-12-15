-- ============================================================================
-- Financeiro, PR A (item 11.1.1 e 11.1.6): despesas (contas a pagar) e a
-- permissão 'financeiro', separada de 'caixa'.
--
-- A despesa é uma linha de public.contas com despesa = true (tipo 'pagar').
-- Enquanto pendente, ela não tem caixa_id e não mexe no caixa. Paga em
-- dinheiro "pelo caixa", ganha o caixa_id do caixa aberto e aparece lá como
-- saída. Toda escrita de despesa passa pelas funções abaixo; a policy de
-- gerência das contas deixa de alcançar as despesas.
--
-- Recorrência mensal: "repetir todo mês" cria a despesa nos próximos N meses
-- (N de 2 a 60, escolhido na tela) com o mesmo serie_id. Editar ou excluir vale para "só esta"
-- ou "esta e as próximas" (só as pendentes).
--
-- Comprovante: bucket privado 'comprovantes', caminho {clinica_id}/{arquivo}.
--
-- Teste: supabase/tests/financeiro_despesas.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.contas
    ADD COLUMN IF NOT EXISTS despesa          BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS fornecedor       TEXT,
    ADD COLUMN IF NOT EXISTS serie_id         UUID,
    ADD COLUMN IF NOT EXISTS comprovante_path TEXT;

ALTER TABLE public.contas
    DROP CONSTRAINT IF EXISTS chk_contas_despesa,
    ADD CONSTRAINT chk_contas_despesa CHECK (
        NOT despesa OR (
            tipo_conta = 'pagar'
            AND categoria IN ('aluguel', 'insumos', 'pessoal', 'impostos', 'marketing', 'outros')
        )
    ),
    DROP CONSTRAINT IF EXISTS chk_contas_fornecedor_tamanho,
    ADD CONSTRAINT chk_contas_fornecedor_tamanho CHECK (fornecedor IS NULL OR char_length(fornecedor) <= 120);

CREATE INDEX IF NOT EXISTS idx_contas_despesas
    ON public.contas (clinica_id, data_vencimento) WHERE despesa;
CREATE INDEX IF NOT EXISTS idx_contas_serie
    ON public.contas (serie_id) WHERE serie_id IS NOT NULL;

-- ── 2. Quem lê e quem mexe ──────────────────────────────────────────────────
-- Leitura: admin, super admin e a própria profissional como antes. Quem tem
-- só 'caixa' não vê despesa que não passou pelo caixa. 'financeiro' vê as
-- despesas da clínica.
DROP POLICY IF EXISTS "Conta: leitura" ON public.contas;
CREATE POLICY "Conta: leitura" ON public.contas
    FOR SELECT TO authenticated
    USING (
        public.is_clinic_admin(clinica_id)
        OR public.is_super_admin()
        OR auth.uid() = profissional_id
        OR (public.has_permissao(clinica_id, 'caixa') AND (NOT despesa OR caixa_id IS NOT NULL))
        OR (despesa AND public.has_permissao(clinica_id, 'financeiro'))
    );

-- Gerência direta (caixa): continua igual, mas nunca alcança uma despesa.
DROP POLICY IF EXISTS "Conta: gerencia" ON public.contas;
CREATE POLICY "Conta: gerencia" ON public.contas
    FOR ALL TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa') AND NOT despesa)
    WITH CHECK (public.has_permissao(clinica_id, 'caixa') AND NOT despesa);

-- ── 3. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('financeiro.sem_permissao', 'Você não tem permissão para o financeiro desta clínica.'),
    ('financeiro.despesa_invalida', 'Confira a despesa: título (até 120 letras), categoria, valor maior que zero e vencimento.'),
    ('financeiro.despesa_nao_encontrada', 'Despesa não encontrada.'),
    ('financeiro.despesa_ja_paga', 'Esta despesa já está paga.'),
    ('financeiro.despesa_nao_paga', 'Esta despesa ainda não foi paga.'),
    ('financeiro.desfazer_antes', 'Desfaça o pagamento antes de excluir a despesa ou mudar o valor.'),
    ('financeiro.sem_caixa_aberto', 'Não há caixa aberto. Abra o caixa ou registre o pagamento por fora dele.'),
    ('financeiro.caixa_fechado', 'O caixa deste pagamento já foi fechado, e o pagamento não pode ser desfeito.'),
    ('financeiro.data_futura', 'A data do pagamento não pode ser no futuro.'),
    ('financeiro.comprovante_invalido', 'O comprovante não é desta clínica.'),
    ('financeiro.vezes_invalidas', 'Escolha de 1 a 60 meses para repetir a despesa.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 4. Funções ──────────────────────────────────────────────────────────────
-- Confere os campos de uma despesa (comum a criar e atualizar).
CREATE OR REPLACE FUNCTION public.fn_despesa_valida(
    p_titulo TEXT, p_categoria TEXT, p_valor NUMERIC, p_vencimento DATE,
    p_fornecedor TEXT, p_forma TEXT, p_observacao TEXT
) RETURNS VOID
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(btrim(p_titulo), '') = '' OR char_length(btrim(p_titulo)) > 120
       OR p_categoria IS NULL
       OR p_categoria NOT IN ('aluguel', 'insumos', 'pessoal', 'impostos', 'marketing', 'outros')
       OR p_valor IS NULL OR p_valor <= 0 OR p_valor > 99999999.99
       OR p_vencimento IS NULL
       OR char_length(COALESCE(p_fornecedor, '')) > 120
       OR char_length(COALESCE(p_observacao, '')) > 500
       OR (p_forma IS NOT NULL AND p_forma NOT IN
           ('dinheiro', 'pix', 'boleto', 'transferencia', 'cartao_credito', 'cartao_debito', 'outro')) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_invalida') USING ERRCODE = 'check_violation';
    END IF;
END;
$$;

-- Comprovante: caminho {clinica_id}/{arquivo}, sem subir de pasta.
CREATE OR REPLACE FUNCTION public.fn_comprovante_valido(p_clinica UUID, p_path TEXT)
RETURNS VOID
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
    IF p_path IS NOT NULL AND (
        left(p_path, 37) <> p_clinica::text || '/'
        OR position('..' IN p_path) > 0
        OR char_length(p_path) > 200
    ) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.comprovante_invalido') USING ERRCODE = 'check_violation';
    END IF;
END;
$$;

-- Cria a despesa p_vezes vezes, uma por mês (1 a 60). Devolve o id da primeira.
CREATE OR REPLACE FUNCTION public.criar_despesa(
    p_clinica     UUID,
    p_titulo      TEXT,
    p_categoria   TEXT,
    p_valor       NUMERIC,
    p_vencimento  DATE,
    p_fornecedor  TEXT DEFAULT NULL,
    p_forma       TEXT DEFAULT NULL,
    p_observacao  TEXT DEFAULT NULL,
    p_vezes       INT DEFAULT 1,
    p_comprovante TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_serie    UUID := CASE WHEN COALESCE(p_vezes, 1) > 1 THEN gen_random_uuid() END;
    v_primeira UUID;
    v_id       UUID;
    i          INT;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM public.fn_despesa_valida(p_titulo, p_categoria, p_valor, p_vencimento, p_fornecedor, p_forma, p_observacao);
    PERFORM public.fn_comprovante_valido(p_clinica, p_comprovante);
    IF p_vezes IS NULL OR p_vezes < 1 OR p_vezes > 60 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.vezes_invalidas') USING ERRCODE = 'check_violation';
    END IF;

    FOR i IN 0 .. p_vezes - 1 LOOP
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
            categoria, forma_pagamento, data_vencimento, criado_por,
            despesa, fornecedor, serie_id, comprovante_path
        ) VALUES (
            p_clinica, btrim(p_titulo), NULLIF(btrim(COALESCE(p_observacao, '')), ''), p_valor, 'pagar', 'pendente',
            p_categoria, p_forma, (p_vencimento + make_interval(months => i))::date, auth.uid(),
            true, NULLIF(btrim(COALESCE(p_fornecedor, '')), ''), v_serie,
            CASE WHEN i = 0 THEN p_comprovante END
        ) RETURNING id INTO v_id;
        IF i = 0 THEN v_primeira := v_id; END IF;
    END LOOP;
    RETURN v_primeira;
END;
$$;

-- Linha da despesa, travada, com a permissão conferida.
CREATE OR REPLACE FUNCTION public.fn_despesa_para_mexer(p_id UUID)
RETURNS public.contas
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.contas;
BEGIN
    SELECT * INTO v FROM public.contas WHERE id = p_id AND despesa FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN v;
END;
$$;

-- Edita a despesa. Com p_escopo = 'proximas', as pendentes seguintes da série
-- recebem título, categoria, valor, fornecedor, forma e observação (o
-- vencimento e o comprovante ficam só nesta).
CREATE OR REPLACE FUNCTION public.atualizar_despesa(
    p_id          UUID,
    p_titulo      TEXT,
    p_categoria   TEXT,
    p_valor       NUMERIC,
    p_vencimento  DATE,
    p_fornecedor  TEXT DEFAULT NULL,
    p_forma       TEXT DEFAULT NULL,
    p_observacao  TEXT DEFAULT NULL,
    p_comprovante TEXT DEFAULT NULL,
    p_escopo      TEXT DEFAULT 'esta'
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.contas;
BEGIN
    v := public.fn_despesa_para_mexer(p_id);
    PERFORM public.fn_despesa_valida(p_titulo, p_categoria, p_valor, p_vencimento, p_fornecedor, p_forma, p_observacao);
    PERFORM public.fn_comprovante_valido(v.clinica_id, p_comprovante);
    IF v.status_pagamento = 'pago' AND p_valor <> v.valor THEN
        RAISE EXCEPTION '%', public.msg('financeiro.desfazer_antes') USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.contas
       SET titulo = btrim(p_titulo),
           categoria = p_categoria,
           valor = p_valor,
           data_vencimento = p_vencimento,
           fornecedor = NULLIF(btrim(COALESCE(p_fornecedor, '')), ''),
           forma_pagamento = p_forma,
           descricao = NULLIF(btrim(COALESCE(p_observacao, '')), ''),
           comprovante_path = p_comprovante
     WHERE id = v.id;

    IF p_escopo = 'proximas' AND v.serie_id IS NOT NULL THEN
        UPDATE public.contas
           SET titulo = btrim(p_titulo),
               categoria = p_categoria,
               valor = p_valor,
               fornecedor = NULLIF(btrim(COALESCE(p_fornecedor, '')), ''),
               forma_pagamento = p_forma,
               descricao = NULLIF(btrim(COALESCE(p_observacao, '')), '')
         WHERE serie_id = v.serie_id
           AND despesa
           AND id <> v.id
           AND status_pagamento = 'pendente'
           AND data_vencimento > v.data_vencimento;
    END IF;
END;
$$;

-- Exclui a despesa pendente (e, com 'proximas', as pendentes seguintes da série).
-- Devolve os comprovantes das linhas apagadas, para a tela apagar os arquivos.
CREATE OR REPLACE FUNCTION public.excluir_despesa(p_id UUID, p_escopo TEXT DEFAULT 'esta')
RETURNS TEXT[]
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v         public.contas;
    v_arquivos TEXT[];
BEGIN
    v := public.fn_despesa_para_mexer(p_id);
    IF v.status_pagamento = 'pago' THEN
        RAISE EXCEPTION '%', public.msg('financeiro.desfazer_antes') USING ERRCODE = 'check_violation';
    END IF;

    WITH apagadas AS (
        DELETE FROM public.contas
         WHERE despesa
           AND (
                id = v.id
                OR (p_escopo = 'proximas' AND v.serie_id IS NOT NULL
                    AND serie_id = v.serie_id
                    AND status_pagamento = 'pendente'
                    AND data_vencimento > v.data_vencimento)
           )
        RETURNING comprovante_path
    )
    SELECT COALESCE(array_agg(comprovante_path) FILTER (WHERE comprovante_path IS NOT NULL), '{}')
      INTO v_arquivos FROM apagadas;
    RETURN v_arquivos;
END;
$$;

-- Marca como paga. Pelo caixa: precisa de permissão de caixa e de um caixa
-- aberto; a data é agora e a despesa vira saída desse caixa. Por fora: na
-- data informada (hoje ou antes).
CREATE OR REPLACE FUNCTION public.pagar_despesa(
    p_id       UUID,
    p_data     DATE,
    p_forma    TEXT,
    p_do_caixa BOOLEAN DEFAULT false
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v       public.contas;
    v_caixa UUID;
    v_hoje  DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
    v := public.fn_despesa_para_mexer(p_id);
    IF v.status_pagamento = 'pago' THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_ja_paga') USING ERRCODE = 'check_violation';
    END IF;
    IF p_forma IS NULL OR p_forma NOT IN
       ('dinheiro', 'pix', 'boleto', 'transferencia', 'cartao_credito', 'cartao_debito', 'outro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_invalida') USING ERRCODE = 'check_violation';
    END IF;

    IF p_do_caixa THEN
        IF NOT public.has_permissao(v.clinica_id, 'caixa') THEN
            RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
        END IF;
        SELECT id INTO v_caixa FROM public.caixas
         WHERE clinica_id = v.clinica_id AND status = 'aberto'
         LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('financeiro.sem_caixa_aberto') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.contas
           SET status_pagamento = 'pago', data_pagamento = now(), forma_pagamento = p_forma, caixa_id = v_caixa
         WHERE id = v.id;
    ELSE
        IF p_data IS NULL OR p_data > v_hoje THEN
            RAISE EXCEPTION '%', public.msg('financeiro.data_futura') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.contas
           SET status_pagamento = 'pago',
               data_pagamento = (p_data + time '12:00') AT TIME ZONE 'America/Sao_Paulo',
               forma_pagamento = p_forma,
               caixa_id = NULL
         WHERE id = v.id;
    END IF;
END;
$$;

-- Desfaz o pagamento. Se saiu de um caixa já fechado, não deixa.
CREATE OR REPLACE FUNCTION public.desfazer_pagamento_despesa(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.contas;
BEGIN
    v := public.fn_despesa_para_mexer(p_id);
    IF v.status_pagamento <> 'pago' THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_nao_paga') USING ERRCODE = 'check_violation';
    END IF;
    IF v.caixa_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.caixas WHERE id = v.caixa_id AND status = 'fechado'
    ) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.caixa_fechado') USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.contas
       SET status_pagamento = 'pendente', data_pagamento = NULL, caixa_id = NULL
     WHERE id = v.id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_despesa_valida(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_comprovante_valido(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_despesa_para_mexer(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.criar_despesa(UUID, TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, INT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.atualizar_despesa(UUID, TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.excluir_despesa(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pagar_despesa(UUID, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desfazer_pagamento_despesa(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_despesa_valida(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_comprovante_valido(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_despesa_para_mexer(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.criar_despesa(UUID, TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, INT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.atualizar_despesa(UUID, TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_despesa(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pagar_despesa(UUID, DATE, TEXT, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_pagamento_despesa(UUID) TO authenticated, service_role;

-- ── 5. Bucket de comprovantes (privado) ─────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('comprovantes', 'comprovantes', false, 5242880,
        ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
   SET public = false,
       file_size_limit = EXCLUDED.file_size_limit,
       allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Pasta = id da clínica. Só quem tem 'financeiro' nela lê, envia e apaga.
-- (O id inválido na pasta vira NULL, e a permissão é negada.)
CREATE OR REPLACE FUNCTION public.fn_pasta_clinica(p_nome TEXT)
RETURNS UUID
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
    RETURN (storage.foldername(p_nome))[1]::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pasta_clinica(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pasta_clinica(TEXT) TO authenticated, service_role;

DROP POLICY IF EXISTS "Comprovantes: ver" ON storage.objects;
CREATE POLICY "Comprovantes: ver" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'comprovantes' AND public.has_permissao(public.fn_pasta_clinica(name), 'financeiro'));
DROP POLICY IF EXISTS "Comprovantes: enviar" ON storage.objects;
CREATE POLICY "Comprovantes: enviar" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'comprovantes' AND public.has_permissao(public.fn_pasta_clinica(name), 'financeiro'));
DROP POLICY IF EXISTS "Comprovantes: apagar" ON storage.objects;
CREATE POLICY "Comprovantes: apagar" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'comprovantes' AND public.has_permissao(public.fn_pasta_clinica(name), 'financeiro'));
