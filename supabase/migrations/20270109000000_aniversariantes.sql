-- ============================================================================
-- Item 12.3, PR A: aniversariantes (banco).
--
-- A data de nascimento passa a fazer parte do perfil, e a clínica manda os
-- parabéns em um toque, pelo WhatsApp ou pelo app, com um cupom de presente
-- que só aquela cliente usa (o cupom da clínica do 12.8).
--
-- Regras (escopo aprovado em 20/12/2026):
--   * perfis.data_nascimento é da pessoa e vale em todas as clínicas dela.
--     Ela informa no cadastro (metadata do signup) e muda no próprio perfil.
--     A equipe só preenche quando está vazia: no cadastro feito pela clínica
--     (preencher_nascimento_cliente), na importação por planilha e pela
--     anamnese (a pergunta data_nascimento das respostas da cliente).
--     Ninguém da equipe troca uma data já salva (fn_guard_perfil).
--   * A data fica entre 01/01/1900 e hoje. Quem nasceu em 29/02 faz
--     aniversário em 28/02 nos anos que não são bissextos.
--   * aniversariantes(clinica, de, ate): as clientes da clínica com
--     aniversário no período (até 62 dias), com a idade que completam, a
--     última visita e o que já foi enviado neste ano. Lê quem tem a
--     permissão "clientes" (admin sempre).
--   * enviar_parabens(clinica, cliente, canal): cria o cupom de presente uma
--     vez por cliente, clínica e ano (código ANIVER + nome + 3 letras, um uso,
--     só daquela cliente) a partir de aniversarios_config, registra o envio e,
--     pelo app, manda a notificação e o e-mail (send-email, tarefa
--     parabens_cliente). Sai a partir de 62 dias antes do aniversário e até
--     31 dias depois dele. Pelo WhatsApp, pode repetir (a tela abre a
--     conversa); pelo app, uma vez por ano e só para quem recebe as mensagens
--     da clínica (clinica_clientes.recebe_retorno, o mesmo dos retornos).
--     O cupom vale de hoje até o aniversário (ou hoje, se já passou) mais os
--     dias de validade.
--   * O e-mail entra no limite diário dos avisos (80 por dia somando
--     retornos, lembretes de orçamento e parabéns). Os crons das 09:00 e
--     09:05 não contam os parabéns: eles saem à mão, quase sempre depois.
--   * aniversarios_config: presente (ligado, tipo, valor, dias de validade) e
--     os dois textos; lê a equipe com "clientes", grava só o admin.
--
-- Teste: supabase/tests/aniversariantes.sql
-- ============================================================================

-- ── 1. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('aniver.sem_permissao', 'Você não tem permissão para ver as clientes desta clínica.'),
    ('aniver.data_invalida', 'A data de nascimento precisa ficar entre 01/01/1900 e hoje.'),
    ('aniver.cliente_invalida', 'Cliente não encontrada nesta clínica.'),
    ('aniver.ja_tem_data', 'Esta cliente já tem data de nascimento. Só ela muda a data, no próprio perfil.'),
    ('aniver.periodo_invalido', 'Escolha um período de até 62 dias.'),
    ('aniver.canal_invalido', 'Escolha enviar pelo WhatsApp ou pelo app.'),
    ('aniver.sem_data', 'Esta cliente não tem data de nascimento.'),
    ('aniver.fora_da_data', 'Os parabéns saem a partir de 62 dias antes do aniversário e até 31 dias depois.'),
    ('aniver.cliente_nao_recebe', 'Esta cliente pediu para não receber mensagens da clínica pelo app.'),
    ('aniver.ja_enviado', 'Os parabéns deste ano já foram enviados pelo app.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 2. A data no perfil ─────────────────────────────────────────────────────
ALTER TABLE public.perfis ADD COLUMN IF NOT EXISTS data_nascimento DATE;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_perfis_data_nascimento') THEN
        ALTER TABLE public.perfis ADD CONSTRAINT chk_perfis_data_nascimento
            CHECK (data_nascimento IS NULL OR data_nascimento >= DATE '1900-01-01');
    END IF;
END $$;
COMMENT ON COLUMN public.perfis.data_nascimento IS
    'Data de nascimento (12.3). A pessoa muda no próprio perfil; a equipe só preenche quando está vazia.';

-- A equipe lê a data pelas mesmas policies do resto do perfil.
GRANT SELECT (data_nascimento) ON public.perfis TO authenticated;

-- Data de hoje (Brasília) no máximo. O CHECK não pode usar a data de hoje.
CREATE OR REPLACE FUNCTION public.fn_perfil_nascimento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.data_nascimento IS NOT NULL AND NEW.data_nascimento > public.fn_hoje_sp() THEN
        RAISE EXCEPTION '%', public.msg('aniver.data_invalida') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_ab_perfil_nascimento ON public.perfis;
CREATE TRIGGER trg_ab_perfil_nascimento
    BEFORE INSERT OR UPDATE OF data_nascimento ON public.perfis
    FOR EACH ROW EXECUTE FUNCTION public.fn_perfil_nascimento();

-- Texto (AAAA-MM-DD ou DD/MM/AAAA) para data válida; NULL se não for.
CREATE OR REPLACE FUNCTION public.fn_nascimento_de_texto(p TEXT)
RETURNS DATE
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
    v TEXT := btrim(COALESCE(p, ''));
    d DATE;
BEGIN
    BEGIN
        IF v ~ '^\d{4}-\d{2}-\d{2}$' THEN
            d := make_date(substr(v, 1, 4)::int, substr(v, 6, 2)::int, substr(v, 9, 2)::int);
        ELSIF v ~ '^\d{2}/\d{2}/\d{4}$' THEN
            d := make_date(substr(v, 7, 4)::int, substr(v, 4, 2)::int, substr(v, 1, 2)::int);
        ELSE
            RETURN NULL;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RETURN NULL;
    END;
    IF d < DATE '1900-01-01' OR d > public.fn_hoje_sp() THEN
        RETURN NULL;
    END IF;
    RETURN d;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_nascimento_de_texto(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_nascimento_de_texto(TEXT) TO authenticated, service_role;

-- O aniversário de quem nasceu em p_nasc no ano p_ano (29/02 vira 28/02).
CREATE OR REPLACE FUNCTION public.fn_aniversario_em(p_nasc DATE, p_ano INT)
RETURNS DATE
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN extract(month FROM p_nasc) = 2 AND extract(day FROM p_nasc) = 29
             AND NOT (p_ano % 4 = 0 AND (p_ano % 100 <> 0 OR p_ano % 400 = 0))
        THEN make_date(p_ano, 2, 28)
        ELSE make_date(p_ano, extract(month FROM p_nasc)::int, extract(day FROM p_nasc)::int)
    END;
$$;

-- O primeiro aniversário a partir de p_ref (inclusive).
CREATE OR REPLACE FUNCTION public.fn_proximo_aniversario(p_nasc DATE, p_ref DATE)
RETURNS DATE
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN public.fn_aniversario_em(p_nasc, extract(year FROM p_ref)::int) >= p_ref
        THEN public.fn_aniversario_em(p_nasc, extract(year FROM p_ref)::int)
        ELSE public.fn_aniversario_em(p_nasc, extract(year FROM p_ref)::int + 1)
    END;
$$;

-- ── 3. Quem muda a data ─────────────────────────────────────────────────────
-- fn_guard_perfil (versão de 20261213000000) com uma linha a mais: a data de
-- nascimento de outra pessoa a equipe não altera pelo app.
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

    -- Ninguém mexe pelo app no status da conta nem na comissão e nas
    -- observações do perfil: esses dados são do vínculo com cada clínica.
    NEW.ativo := OLD.ativo;
    NEW.observacoes_internas := OLD.observacoes_internas;
    NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
    NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF e data de nascimento de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
        NEW.data_nascimento := OLD.data_nascimento;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- handle_new_user (versão de 20261121000000) lendo também a data do cadastro.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    -- Tipo nunca vem do cadastro: toda conta nova é cliente.
    INSERT INTO public.perfis (id, nome_completo, email, tipo, avatar_url, telefone, cargo, ativo, data_nascimento)
    VALUES (
        NEW.id,
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name',
                              NEW.raw_user_meta_data->>'nome_completo', 'Usuário Novo')), ''),
        NEW.email,
        'cliente',
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'telefone',
                              NEW.raw_user_meta_data->>'phone', NEW.phone, '')), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'cargo'), ''),
        true,
        public.fn_nascimento_de_texto(NEW.raw_user_meta_data->>'data_nascimento')
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        data_nascimento = COALESCE(public.perfis.data_nascimento, EXCLUDED.data_nascimento);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- A equipe preenche a data de uma cliente da clínica, só quando está vazia.
-- A mesma data de novo não dá erro.
CREATE OR REPLACE FUNCTION public.preencher_nascimento_cliente(p_clinica UUID, p_cliente UUID, p_data DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_atual DATE;
BEGIN
    IF auth.uid() IS NULL OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('aniver.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente) THEN
        RAISE EXCEPTION '%', public.msg('aniver.cliente_invalida') USING ERRCODE = 'P0002';
    END IF;
    IF p_data IS NULL OR p_data < DATE '1900-01-01' OR p_data > public.fn_hoje_sp() THEN
        RAISE EXCEPTION '%', public.msg('aniver.data_invalida') USING ERRCODE = 'check_violation';
    END IF;

    SELECT p.data_nascimento INTO v_atual FROM public.perfis p WHERE p.id = p_cliente FOR UPDATE;
    IF v_atual IS NOT NULL THEN
        IF v_atual = p_data THEN
            RETURN;
        END IF;
        RAISE EXCEPTION '%', public.msg('aniver.ja_tem_data') USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.perfis SET data_nascimento = p_data WHERE id = p_cliente;
END;
$$;
REVOKE ALL ON FUNCTION public.preencher_nascimento_cliente(UUID, UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preencher_nascimento_cliente(UUID, UUID, DATE) TO authenticated;

-- A anamnese com a data de nascimento preenche o perfil vazio, uma vez.
CREATE OR REPLACE FUNCTION public.fn_anamnese_nascimento()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v DATE := public.fn_nascimento_de_texto(NEW.respostas_cliente->>'data_nascimento');
BEGIN
    IF v IS NOT NULL THEN
        UPDATE public.perfis SET data_nascimento = v
         WHERE id = NEW.cliente_id AND data_nascimento IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_anamnese_nascimento() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fichas_anamnese_nascimento ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_nascimento
    AFTER INSERT OR UPDATE OF respostas_cliente ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fn_anamnese_nascimento();

-- importar_clientes (versão de 20261208000000) com a coluna "nascimento":
-- a cliente nova nasce com a data, e a que já é cliente ganha a data se não
-- tinha.
CREATE OR REPLACE FUNCTION public.importar_clientes(p_clinica UUID, p_linhas JSONB)
RETURNS TABLE (linha INT, resultado TEXT, motivo TEXT, cliente_id UUID)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
    r       JSONB;
    v_nome  TEXT;
    v_email TEXT;
    v_tel   TEXT;
    v_cpf   TEXT;
    v_obs   TEXT;
    v_nasc_txt TEXT;
    v_nasc  DATE;
    v_id    UUID;
    v_tipo  TEXT;
    v_qtd   INT;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('clientes.importar_so_admin') USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_linhas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_linhas) > 50 THEN
        RAISE EXCEPTION '%', public.msg('clientes.importar_limite_linhas') USING ERRCODE = '22023';
    END IF;

    -- Só nesta transação: as clientes importadas não recebem boas-vindas.
    PERFORM set_config('lembre.importando_clientes', 'on', true);

    FOR r IN SELECT value FROM jsonb_array_elements(p_linhas) LOOP
        linha := CASE WHEN COALESCE(r->>'linha', '') ~ '^\d{1,7}$' THEN (r->>'linha')::int END;
        resultado := 'erro';
        motivo := NULL;
        cliente_id := NULL;
        v_id := NULL;

        v_nome  := left(btrim(regexp_replace(COALESCE(r->>'nome', ''), '\s+', ' ', 'g')), 150);
        v_email := NULLIF(lower(btrim(COALESCE(r->>'email', ''))), '');
        v_tel   := regexp_replace(COALESCE(r->>'telefone', ''), '\D', '', 'g');
        IF length(v_tel) IN (12, 13) AND v_tel LIKE '55%' THEN
            v_tel := substr(v_tel, 3);
        END IF;
        v_tel   := NULLIF(v_tel, '');
        v_cpf   := NULLIF(regexp_replace(COALESCE(r->>'cpf', ''), '\D', '', 'g'), '');
        v_obs   := NULLIF(left(btrim(COALESCE(r->>'observacoes', '')), 2000), '');
        v_nasc_txt := NULLIF(btrim(COALESCE(r->>'nascimento', '')), '');
        v_nasc  := public.fn_nascimento_de_texto(v_nasc_txt);

        -- Conferência de cada campo.
        IF length(v_nome) < 2 THEN
            motivo := 'Nome vazio ou muito curto.';
        ELSIF v_email IS NOT NULL
              AND (length(v_email) > 254
                   OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'
                   OR public.fn_email_importado(v_email)) THEN
            motivo := 'E-mail inválido.';
        ELSIF v_tel IS NOT NULL AND length(v_tel) NOT IN (10, 11) THEN
            motivo := 'Telefone inválido: use DDD e número.';
        ELSIF v_cpf IS NOT NULL AND NOT public.fn_cpf_valido(v_cpf) THEN
            motivo := 'CPF inválido.';
        ELSIF v_nasc_txt IS NOT NULL AND v_nasc IS NULL THEN
            motivo := 'Data de nascimento inválida: use DD/MM/AAAA.';
        ELSIF v_email IS NULL AND v_tel IS NULL THEN
            motivo := 'Informe telefone ou e-mail.';
        END IF;
        IF motivo IS NOT NULL THEN
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Já é cliente da clínica (inclusive uma linha anterior desta planilha).
        SELECT p.id INTO v_id
          FROM public.clinica_clientes cc
          JOIN public.perfis p ON p.id = cc.cliente_id
         WHERE cc.clinica_id = p_clinica
           AND ((v_email IS NOT NULL AND lower(btrim(p.email)) = v_email)
                OR (v_tel IS NOT NULL
                    AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_tel, '55' || v_tel))
                OR (v_cpf IS NOT NULL AND regexp_replace(COALESCE(p.cpf, ''), '\D', '', 'g') = v_cpf))
         LIMIT 1;
        IF v_id IS NOT NULL THEN
            IF v_nasc IS NOT NULL THEN
                UPDATE public.perfis SET data_nascimento = v_nasc WHERE id = v_id AND data_nascimento IS NULL;
            END IF;
            resultado := 'ja_cliente';
            cliente_id := v_id;
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Conta de outra clínica: só por e-mail ou telefone exatos (como a busca).
        SELECT p.id, p.tipo, count(*) OVER () INTO v_id, v_tipo, v_qtd
          FROM public.perfis p
         WHERE (v_email IS NOT NULL AND lower(btrim(p.email)) = v_email)
            OR (v_tel IS NOT NULL
                AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_tel, '55' || v_tel))
         LIMIT 1;
        IF v_id IS NOT NULL THEN
            IF v_qtd > 1 OR v_tipo <> 'cliente' THEN
                motivo := 'E-mail ou telefone já usado por outra conta. Cadastre pela busca de clientes.';
            ELSE
                BEGIN
                    PERFORM public.solicitar_vinculo_cliente(p_clinica, v_id);
                    resultado := 'pedido_enviado';
                EXCEPTION WHEN OTHERS THEN
                    motivo := SQLERRM;
                END;
            END IF;
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- Cliente nova. Senha aleatória: ela entra pelo "Esqueci a senha".
        BEGIN
            v_id := public.cadastrar_cliente_clinica(
                p_clinica,
                COALESCE(v_email, 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid'),
                gen_random_uuid()::text || gen_random_uuid()::text,
                v_nome, v_tel, NULL, v_obs);
            IF v_cpf IS NOT NULL OR v_nasc IS NOT NULL THEN
                UPDATE public.perfis
                   SET cpf = COALESCE(v_cpf, cpf),
                       data_nascimento = COALESCE(data_nascimento, v_nasc)
                 WHERE id = v_id;
            END IF;
            resultado := 'criado';
            cliente_id := v_id;
        EXCEPTION WHEN OTHERS THEN
            motivo := SQLERRM;
        END;
        RETURN NEXT;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.importar_clientes(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_clientes(UUID, JSONB) TO authenticated, service_role;

-- ── 4. Configuração do presente (sem linha = os padrões) ────────────────────
CREATE TABLE IF NOT EXISTS public.aniversarios_config (
    clinica_id          UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    presente_ativo      BOOLEAN NOT NULL DEFAULT true,
    presente_tipo       TEXT NOT NULL DEFAULT 'percentual' CHECK (presente_tipo IN ('percentual', 'reais')),
    presente_valor      NUMERIC(10,2) NOT NULL DEFAULT 10 CHECK (presente_valor > 0 AND presente_valor <= 99999.99),
    presente_dias       INT NOT NULL DEFAULT 30 CHECK (presente_dias BETWEEN 7 AND 90),
    texto_presente      TEXT NOT NULL DEFAULT
        'Feliz aniversário, {{cliente}}! A {{clinica}} preparou um presente para você: {{presente}} em qualquer serviço até {{validade}}. Use o código {{cupom}} ou agende por aqui: {{link}}'
        CHECK (char_length(btrim(texto_presente)) BETWEEN 1 AND 500),
    texto_sem_presente  TEXT NOT NULL DEFAULT
        'Feliz aniversário, {{cliente}}! Toda a equipe da {{clinica}} deseja um dia lindo para você. {{link}}'
        CHECK (char_length(btrim(texto_sem_presente)) BETWEEN 1 AND 500),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_aniversarios_config_valor CHECK (presente_tipo = 'reais' OR presente_valor <= 100)
);
COMMENT ON TABLE public.aniversarios_config IS
    'Presente e textos dos parabéns de aniversário por clínica (12.3). Sem linha, valem os padrões.';

ALTER TABLE public.aniversarios_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aniversarios_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.aniversarios_config TO authenticated;
GRANT ALL ON public.aniversarios_config TO service_role;

DROP POLICY IF EXISTS "Aniversarios_config: equipe com clientes lê" ON public.aniversarios_config;
CREATE POLICY "Aniversarios_config: equipe com clientes lê" ON public.aniversarios_config
    FOR SELECT TO authenticated USING (public.has_permissao(clinica_id, 'clientes'));
DROP POLICY IF EXISTS "Aniversarios_config: admin cria" ON public.aniversarios_config;
CREATE POLICY "Aniversarios_config: admin cria" ON public.aniversarios_config
    FOR INSERT TO authenticated WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Aniversarios_config: admin muda" ON public.aniversarios_config;
CREATE POLICY "Aniversarios_config: admin muda" ON public.aniversarios_config
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ── 5. Envios (um por cliente, clínica, ano e canal) ───────────────────────
CREATE TABLE IF NOT EXISTS public.aniversarios_envios (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    ano             INT NOT NULL CHECK (ano BETWEEN 2000 AND 2200),
    aniversario     DATE NOT NULL,
    canal           TEXT NOT NULL CHECK (canal IN ('whatsapp', 'app')),
    cupom_id        UUID REFERENCES public.cupons_clinica(id) ON DELETE SET NULL,
    -- O e-mail foi pedido à send-email (o envio em si fica no log do Resend).
    email           BOOLEAN NOT NULL DEFAULT false,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_aniversarios_envios
    ON public.aniversarios_envios(clinica_id, cliente_id, ano, canal);
CREATE INDEX IF NOT EXISTS idx_aniversarios_envios_dia
    ON public.aniversarios_envios(criado_em) WHERE email;

ALTER TABLE public.aniversarios_envios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aniversarios_envios FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.aniversarios_envios TO authenticated;
GRANT ALL ON public.aniversarios_envios TO service_role;
DROP POLICY IF EXISTS "Aniversarios_envios: equipe com clientes lê" ON public.aniversarios_envios;
CREATE POLICY "Aniversarios_envios: equipe com clientes lê" ON public.aniversarios_envios
    FOR SELECT TO authenticated USING (public.has_permissao(clinica_id, 'clientes'));

-- ── 6. A lista ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.aniversariantes(p_clinica UUID, p_de DATE, p_ate DATE)
RETURNS TABLE (
    cliente_id      UUID,
    nome            TEXT,
    telefone        TEXT,
    avatar_url      TEXT,
    data_nascimento DATE,
    aniversario     DATE,
    idade           INT,
    ultima_visita   TIMESTAMPTZ,
    recebe_app      BOOLEAN,
    tem_email       BOOLEAN,
    whatsapp_em     TIMESTAMPTZ,
    app_em          TIMESTAMPTZ,
    cupom_codigo    TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('aniver.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF p_de IS NULL OR p_ate IS NULL OR p_ate < p_de OR p_ate - p_de > 62 THEN
        RAISE EXCEPTION '%', public.msg('aniver.periodo_invalido') USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT p.id, p.nome_completo, p.telefone AS tel, p.avatar_url AS foto, p.data_nascimento AS nasc,
               p.email AS mail, cc.recebe_retorno,
               public.fn_proximo_aniversario(p.data_nascimento, p_de) AS aniv
          FROM public.clinica_clientes cc
          JOIN public.perfis p ON p.id = cc.cliente_id
         WHERE cc.clinica_id = p_clinica
           AND p.ativo
           AND p.data_nascimento IS NOT NULL
    )
    SELECT b.id, b.nome_completo, b.tel, b.foto, b.nasc, b.aniv,
           (extract(year FROM b.aniv) - extract(year FROM b.nasc))::int,
           (SELECT max(a.data_hora) FROM public.agendamentos a
             WHERE a.clinica_id = p_clinica AND a.cliente_id = b.id AND a.status = 'concluido'),
           b.recebe_retorno,
           (b.mail IS NOT NULL AND b.mail NOT LIKE '%@importado.invalid'),
           (SELECT e.criado_em FROM public.aniversarios_envios e
             WHERE e.clinica_id = p_clinica AND e.cliente_id = b.id
               AND e.ano = extract(year FROM b.aniv)::int AND e.canal = 'whatsapp'),
           (SELECT e.criado_em FROM public.aniversarios_envios e
             WHERE e.clinica_id = p_clinica AND e.cliente_id = b.id
               AND e.ano = extract(year FROM b.aniv)::int AND e.canal = 'app'),
           (SELECT c.codigo FROM public.aniversarios_envios e
              JOIN public.cupons_clinica c ON c.id = e.cupom_id
             WHERE e.clinica_id = p_clinica AND e.cliente_id = b.id
               AND e.ano = extract(year FROM b.aniv)::int
             ORDER BY e.criado_em LIMIT 1)
      FROM base b
     WHERE b.aniv <= p_ate
     ORDER BY b.aniv, b.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.aniversariantes(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aniversariantes(UUID, DATE, DATE) TO authenticated;

-- Quantas clientes ativas da clínica estão sem data (a lista mostra o aviso).
CREATE OR REPLACE FUNCTION public.aniversariantes_sem_data(p_clinica UUID)
RETURNS INT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v INT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('aniver.sem_permissao') USING ERRCODE = '42501';
    END IF;
    SELECT count(*) INTO v
      FROM public.clinica_clientes cc
      JOIN public.perfis p ON p.id = cc.cliente_id
     WHERE cc.clinica_id = p_clinica AND p.ativo AND p.data_nascimento IS NULL;
    RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.aniversariantes_sem_data(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aniversariantes_sem_data(UUID) TO authenticated;

-- ── 7. Os parabéns ──────────────────────────────────────────────────────────
-- "10% de desconto" ou "R$ 20,00 de desconto".
CREATE OR REPLACE FUNCTION public.fn_presente_texto(p_tipo TEXT, p_valor NUMERIC)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT CASE WHEN p_tipo = 'percentual'
                THEN replace(rtrim(rtrim(to_char(p_valor, 'FM990.00'), '0'), '.'), '.', ',') || '% de desconto'
                ELSE 'R$ ' || translate(to_char(p_valor, 'FM999,990.00'), ',.', '.,') || ' de desconto'
           END;
$$;

-- Monta o texto da clínica com as variáveis (como fn_retorno_texto).
CREATE OR REPLACE FUNCTION public.fn_parabens_texto(
    p_texto TEXT, p_cliente TEXT, p_clinica TEXT, p_presente TEXT, p_validade DATE, p_cupom TEXT, p_link TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT btrim(regexp_replace(
        replace(replace(replace(replace(replace(replace(p_texto,
            '{{cliente}}', COALESCE(split_part(btrim(p_cliente), ' ', 1), '')),
            '{{clinica}}', COALESCE(p_clinica, '')),
            '{{presente}}', COALESCE(p_presente, '')),
            '{{validade}}', COALESCE(to_char(p_validade, 'DD/MM'), '')),
            '{{cupom}}', COALESCE(p_cupom, '')),
            '{{link}}', COALESCE(p_link, '')),
        '[ \t]+', ' ', 'g'));
$$;

-- E-mails de aviso pedidos hoje (Brasília): retornos, lembretes de orçamento
-- e parabéns. O plano grátis do Resend dá 100 por dia ao todo.
CREATE OR REPLACE FUNCTION public.fn_emails_avisos_hoje()
RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH inicio AS (SELECT public.fn_hoje_sp()::timestamp AT TIME ZONE 'America/Sao_Paulo' AS t)
    SELECT ((SELECT count(*) FROM public.retornos_contatos, inicio WHERE email AND criado_em >= inicio.t)
          + (SELECT count(*) FROM public.orcamentos, inicio WHERE lembrete_enviado_em >= inicio.t)
          + (SELECT count(*) FROM public.aniversarios_envios, inicio WHERE email AND criado_em >= inicio.t))::int;
$$;
REVOKE ALL ON FUNCTION public.fn_emails_avisos_hoje() FROM PUBLIC, anon, authenticated;

-- Devolve o que a tela precisa para mostrar e mandar a mensagem. O texto vem
-- com "{{link}}" no lugar do link: a tela põe o endereço completo.
CREATE OR REPLACE FUNCTION public.enviar_parabens(p_clinica UUID, p_cliente UUID, p_canal TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c_limite_emails CONSTANT INT := 80;
    c_letras CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    v_hoje   DATE := public.fn_hoje_sp();
    v_cli    RECORD;
    v_cfg    RECORD;
    v_aniv   DATE;
    v_ano    INT;
    v_cupom  public.cupons_clinica;
    v_codigo TEXT;
    v_base   TEXT;
    v_envio  UUID;
    v_texto  TEXT;
    v_link   TEXT;
    v_email  BOOLEAN := false;
    i        INT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('aniver.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF p_canal IS NULL OR p_canal NOT IN ('whatsapp', 'app') THEN
        RAISE EXCEPTION '%', public.msg('aniver.canal_invalido') USING ERRCODE = '22023';
    END IF;

    SELECT p.id, p.nome_completo, p.email, p.data_nascimento, cc.recebe_retorno,
           cl.nome_comercial, cl.slug
      INTO v_cli
      FROM public.clinica_clientes cc
      JOIN public.perfis p ON p.id = cc.cliente_id AND p.ativo
      JOIN public.clinicas cl ON cl.id = cc.clinica_id
     WHERE cc.clinica_id = p_clinica AND cc.cliente_id = p_cliente;
    IF v_cli.id IS NULL THEN
        RAISE EXCEPTION '%', public.msg('aniver.cliente_invalida') USING ERRCODE = 'P0002';
    END IF;
    IF v_cli.data_nascimento IS NULL THEN
        RAISE EXCEPTION '%', public.msg('aniver.sem_data') USING ERRCODE = 'P0001';
    END IF;

    -- O aniversário deste ciclo: até 31 dias depois dele, ainda é o deste ano.
    v_aniv := public.fn_proximo_aniversario(v_cli.data_nascimento, v_hoje - 31);
    IF v_aniv > v_hoje + 62 THEN
        RAISE EXCEPTION '%', public.msg('aniver.fora_da_data') USING ERRCODE = 'P0001';
    END IF;
    v_ano := extract(year FROM v_aniv)::int;

    -- Dois toques ao mesmo tempo não criam dois cupons.
    PERFORM pg_advisory_xact_lock(hashtextextended('parabens:' || p_clinica || ':' || p_cliente || ':' || v_ano, 0));

    IF p_canal = 'app' THEN
        IF NOT v_cli.recebe_retorno THEN
            RAISE EXCEPTION '%', public.msg('aniver.cliente_nao_recebe') USING ERRCODE = 'P0001';
        END IF;
        IF EXISTS (SELECT 1 FROM public.aniversarios_envios e
                    WHERE e.clinica_id = p_clinica AND e.cliente_id = p_cliente
                      AND e.ano = v_ano AND e.canal = 'app') THEN
            RAISE EXCEPTION '%', public.msg('aniver.ja_enviado') USING ERRCODE = 'P0001';
        END IF;
    END IF;

    SELECT COALESCE(cfg.presente_ativo, true) AS ativo,
           COALESCE(cfg.presente_tipo, 'percentual') AS tipo,
           COALESCE(cfg.presente_valor, 10) AS valor,
           COALESCE(cfg.presente_dias, 30) AS dias,
           COALESCE(cfg.texto_presente,
               'Feliz aniversário, {{cliente}}! A {{clinica}} preparou um presente para você: {{presente}} em qualquer serviço até {{validade}}. Use o código {{cupom}} ou agende por aqui: {{link}}') AS t_presente,
           COALESCE(cfg.texto_sem_presente,
               'Feliz aniversário, {{cliente}}! Toda a equipe da {{clinica}} deseja um dia lindo para você. {{link}}') AS t_sem
      INTO v_cfg
      FROM (SELECT 1) um
      LEFT JOIN public.aniversarios_config cfg ON cfg.clinica_id = p_clinica;

    -- O cupom do ano, se já existe (criado por um envio anterior).
    SELECT c.* INTO v_cupom
      FROM public.aniversarios_envios e
      JOIN public.cupons_clinica c ON c.id = e.cupom_id
     WHERE e.clinica_id = p_clinica AND e.cliente_id = p_cliente AND e.ano = v_ano
     ORDER BY e.criado_em
     LIMIT 1;

    IF v_cupom.id IS NULL AND v_cfg.ativo THEN
        -- ANIVER + até 6 letras do primeiro nome + 3 letras ou números.
        v_base := 'ANIVER' || left(regexp_replace(
            translate(upper(split_part(btrim(v_cli.nome_completo), ' ', 1)),
                      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'),
            '[^A-Z]', '', 'g'), 6);
        FOR i IN 1..20 LOOP
            v_codigo := v_base
                || substr(c_letras, 1 + floor(random() * 32)::int, 1)
                || substr(c_letras, 1 + floor(random() * 32)::int, 1)
                || substr(c_letras, 1 + floor(random() * 32)::int, 1);
            EXIT WHEN NOT EXISTS (SELECT 1 FROM public.cupons_clinica c
                                   WHERE c.clinica_id = p_clinica AND c.codigo = v_codigo);
            v_codigo := NULL;
        END LOOP;
        IF v_codigo IS NOT NULL THEN
            INSERT INTO public.cupons_clinica (clinica_id, codigo, descricao, tipo, valor, inicio, fim, max_usos,
                                               max_por_cliente, cliente_id, criado_por)
            VALUES (p_clinica, v_codigo, 'Presente de aniversário ' || v_ano, v_cfg.tipo, v_cfg.valor, v_hoje,
                    GREATEST(v_hoje, v_aniv) + v_cfg.dias, 1, 1, p_cliente, auth.uid())
            RETURNING * INTO v_cupom;
        END IF;
    END IF;

    INSERT INTO public.aniversarios_envios (clinica_id, cliente_id, ano, aniversario, canal, cupom_id, criado_por)
    VALUES (p_clinica, p_cliente, v_ano, v_aniv, p_canal, v_cupom.id, auth.uid())
    ON CONFLICT (clinica_id, cliente_id, ano, canal) DO NOTHING
    RETURNING id INTO v_envio;
    IF v_envio IS NULL THEN
        SELECT e.id INTO v_envio FROM public.aniversarios_envios e
         WHERE e.clinica_id = p_clinica AND e.cliente_id = p_cliente AND e.ano = v_ano AND e.canal = p_canal;
    END IF;

    v_link := '/c/' || v_cli.slug || CASE WHEN v_cupom.id IS NOT NULL THEN '?cupom=' || v_cupom.codigo ELSE '' END;
    v_texto := CASE WHEN v_cupom.id IS NOT NULL THEN v_cfg.t_presente ELSE v_cfg.t_sem END;

    IF p_canal = 'app' THEN
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (p_cliente, p_clinica, 'Feliz aniversário!',
                public.fn_parabens_texto(v_texto, v_cli.nome_completo, v_cli.nome_comercial,
                    public.fn_presente_texto(v_cupom.tipo, v_cupom.valor), v_cupom.fim, v_cupom.codigo, ''),
                'aniversario',
                jsonb_build_object('link', v_link, 'url', v_link, 'clinicaSlug', v_cli.slug,
                                   'cupom', v_cupom.codigo, 'envioId', v_envio));

        IF v_cli.email IS NOT NULL AND v_cli.email NOT LIKE '%@importado.invalid'
           AND public.fn_emails_avisos_hoje() < c_limite_emails THEN
            BEGIN
                PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                    'tarefa', 'parabens_cliente', 'envioId', v_envio));
                v_email := true;
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'enviar_parabens: %', SQLERRM;
            END;
            UPDATE public.aniversarios_envios SET email = v_email WHERE id = v_envio;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'envio_id', v_envio,
        'canal', p_canal,
        'aniversario', v_aniv,
        'idade', v_ano - extract(year FROM v_cli.data_nascimento)::int,
        'cupom_id', v_cupom.id,
        'codigo', v_cupom.codigo,
        'tipo', v_cupom.tipo,
        'valor', v_cupom.valor,
        'validade', v_cupom.fim,
        'email', v_email,
        'link', v_link,
        'texto', public.fn_parabens_texto(v_texto, v_cli.nome_completo, v_cli.nome_comercial,
                     public.fn_presente_texto(v_cupom.tipo, v_cupom.valor), v_cupom.fim, v_cupom.codigo,
                     '{{link}}'));
END;
$$;
REVOKE ALL ON FUNCTION public.enviar_parabens(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enviar_parabens(UUID, UUID, TEXT) TO authenticated;
