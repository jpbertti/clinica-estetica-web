-- ============================================================================
-- Retorno do procedimento (12.1) e clientes sumidas (12.2), PR A: banco.
-- ----------------------------------------------------------------------------
-- - servicos.retorno_dias: em quantos dias a cliente deve voltar (7 a 730;
--   NULL = o serviço não tem retorno).
-- - Cada atendimento CONCLUÍDO de um serviço com prazo gera um retorno na data
--   do atendimento + o prazo (dia de São Paulo). Situação:
--     voltou      teve outro atendimento concluído do mesmo serviço depois;
--     agendado    tem agendamento pendente/confirmado do mesmo serviço, de hoje
--                 em diante;
--     dispensado  a clínica dispensou;
--     atrasado    a data passou;
--     vence_logo  vence em até 7 dias;
--     a_vencer    o resto.
--   Sessão de pacote ativo que ainda tem sessões daquele serviço não gera
--   retorno: ele conta da última sessão.
-- - fn_avisar_retornos (cron, 09:00 em Brasília): avisa a cliente N dias antes
--   (retornos_config.antecedencia_dias, padrão 7), por notificação no app (com
--   push, pelo trigger que já existe) e e-mail (send-email, tarefa
--   retorno_cliente). Um aviso automático por atendimento. Retorno vencido há
--   mais de 3 dias não recebe aviso automático (a clínica cobra pela lista).
--   No máximo 80 e-mails de retorno por dia na plataforma (plano grátis do
--   Resend: 100 por dia ao todo); passou disso, só a notificação.
-- - Clientes sumidas: último atendimento concluído na clínica há mais de N dias
--   (padrão 60), sem nada marcado e sem retorno atrasado em aberto.
-- - A clínica contata pela lista: WhatsApp (só registra) ou pelo app
--   (notificação + e-mail; não repete em menos de 30 dias).
-- - A cliente para de receber pelo link do e-mail (clinica_clientes.
--   retorno_token); a clínica também pode marcar.
-- - Leitura e escrita só por RPC, com has_permissao(clinica, 'clientes')
--   (admin sempre pode).
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('retornos.sem_permissao', 'Você não tem permissão para ver os retornos desta clínica.'),
    ('retornos.so_admin', 'Só o administrador da clínica muda o aviso de retorno.'),
    ('retornos.dias_invalidos', 'Escolha entre 30 e 730 dias.'),
    ('retornos.atendimento_invalido', 'Atendimento não encontrado nesta clínica.'),
    ('retornos.tipo_invalido', 'Tipo de contato inválido.'),
    ('retornos.cliente_nao_recebe', 'Esta cliente pediu para não receber avisos de retorno.'),
    ('retornos.contato_recente', 'Esta cliente já recebeu uma mensagem pelo app nos últimos 30 dias.'),
    ('retornos.link_invalido', 'Este link não é mais válido.'),
    ('retornos.cliente_invalida', 'Cliente não encontrada nesta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── Prazo por serviço ───────────────────────────────────────────────────────
ALTER TABLE public.servicos ADD COLUMN IF NOT EXISTS retorno_dias INT;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_servicos_retorno_dias') THEN
        ALTER TABLE public.servicos ADD CONSTRAINT chk_servicos_retorno_dias
            CHECK (retorno_dias IS NULL OR retorno_dias BETWEEN 7 AND 730);
    END IF;
END $$;

-- ── Vínculo: recebe os avisos? e o token do link de parar ───────────────────
ALTER TABLE public.clinica_clientes ADD COLUMN IF NOT EXISTS recebe_retorno BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.clinica_clientes ADD COLUMN IF NOT EXISTS retorno_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS uq_clinica_clientes_retorno_token ON public.clinica_clientes(retorno_token);

-- ── Configuração do aviso (sem linha = os padrões) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.retornos_config (
    clinica_id          UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo               BOOLEAN NOT NULL DEFAULT true,
    antecedencia_dias   INT NOT NULL DEFAULT 7 CHECK (antecedencia_dias IN (0, 3, 7, 14)),
    canal_app           BOOLEAN NOT NULL DEFAULT true,
    canal_email         BOOLEAN NOT NULL DEFAULT true,
    texto_retorno       TEXT NOT NULL DEFAULT
        'Oi, {{cliente}}! Já está na hora do retorno de {{servico}} na {{clinica}}. Quer agendar? {{link}}'
        CHECK (char_length(btrim(texto_retorno)) BETWEEN 1 AND 500),
    texto_sumida        TEXT NOT NULL DEFAULT
        'Oi, {{cliente}}! Sentimos sua falta na {{clinica}}. Que tal marcar um horário? {{link}}'
        CHECK (char_length(btrim(texto_sumida)) BETWEEN 1 AND 500),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.retornos_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retornos_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.retornos_config TO authenticated;
GRANT ALL ON public.retornos_config TO service_role;

DROP POLICY IF EXISTS "Retornos_config: equipe com clientes lê" ON public.retornos_config;
CREATE POLICY "Retornos_config: equipe com clientes lê" ON public.retornos_config
    FOR SELECT TO authenticated USING (public.has_permissao(clinica_id, 'clientes'));
DROP POLICY IF EXISTS "Retornos_config: admin cria" ON public.retornos_config;
CREATE POLICY "Retornos_config: admin cria" ON public.retornos_config
    FOR INSERT TO authenticated WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Retornos_config: admin muda" ON public.retornos_config;
CREATE POLICY "Retornos_config: admin muda" ON public.retornos_config
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ── Contatos (avisos automáticos e os da clínica) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.retornos_contatos (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    tipo            TEXT NOT NULL CHECK (tipo IN ('retorno', 'sumida')),
    -- Atendimento de referência: o que gerou o retorno, ou a última visita.
    agendamento_id  UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    canal           TEXT NOT NULL CHECK (canal IN ('automatico', 'app', 'whatsapp')),
    -- O e-mail foi pedido à send-email (o envio em si fica no log do Resend).
    email           BOOLEAN NOT NULL DEFAULT false,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_retornos_aviso_automatico
    ON public.retornos_contatos(agendamento_id) WHERE canal = 'automatico';
CREATE INDEX IF NOT EXISTS idx_retornos_contatos_cliente
    ON public.retornos_contatos(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_retornos_contatos_dia
    ON public.retornos_contatos(criado_em) WHERE email;

ALTER TABLE public.retornos_contatos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retornos_contatos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.retornos_contatos TO authenticated;
GRANT ALL ON public.retornos_contatos TO service_role;
DROP POLICY IF EXISTS "Retornos_contatos: equipe com clientes lê" ON public.retornos_contatos;
CREATE POLICY "Retornos_contatos: equipe com clientes lê" ON public.retornos_contatos
    FOR SELECT TO authenticated USING (public.has_permissao(clinica_id, 'clientes'));

-- ── Dispensados (somem da lista até o próximo atendimento) ──────────────────
CREATE TABLE IF NOT EXISTS public.retornos_dispensados (
    tipo            TEXT NOT NULL CHECK (tipo IN ('retorno', 'sumida')),
    agendamento_id  UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tipo, agendamento_id)
);
CREATE INDEX IF NOT EXISTS idx_retornos_dispensados_clinica ON public.retornos_dispensados(clinica_id);

ALTER TABLE public.retornos_dispensados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.retornos_dispensados FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.retornos_dispensados TO authenticated;
GRANT ALL ON public.retornos_dispensados TO service_role;
DROP POLICY IF EXISTS "Retornos_dispensados: equipe com clientes lê" ON public.retornos_dispensados;
CREATE POLICY "Retornos_dispensados: equipe com clientes lê" ON public.retornos_dispensados
    FOR SELECT TO authenticated USING (public.has_permissao(clinica_id, 'clientes'));

-- Acelera "teve outro atendimento do mesmo serviço depois?".
CREATE INDEX IF NOT EXISTS idx_ag_clinica_cliente_servico
    ON public.agendamentos(clinica_id, cliente_id, servico_id, data_hora);

-- ── Núcleo: todos os retornos da clínica ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_hoje_sp()
RETURNS DATE
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date;
$$;

CREATE OR REPLACE FUNCTION public.fn_retornos(p_clinica UUID)
RETURNS TABLE (
    agendamento_id  UUID,
    cliente_id      UUID,
    servico_id      UUID,
    feito_em        TIMESTAMPTZ,
    retorno_dias    INT,
    data_retorno    DATE,
    situacao        TEXT,
    agendado_id     UUID,
    agendado_em     TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH base AS (
        SELECT a.id, a.cliente_id, a.servico_id, a.data_hora, s.retorno_dias,
               ((a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date + s.retorno_dias) AS data_retorno,
               EXISTS (
                   SELECT 1 FROM public.agendamentos b
                    WHERE b.clinica_id = a.clinica_id AND b.cliente_id = a.cliente_id
                      AND b.servico_id = a.servico_id AND b.status = 'concluido'
                      AND b.data_hora > a.data_hora
               ) AS voltou,
               EXISTS (
                   SELECT 1 FROM public.retornos_dispensados d
                    WHERE d.tipo = 'retorno' AND d.agendamento_id = a.id
               ) AS dispensado,
               prox.id AS prox_id, prox.data_hora AS prox_em
          FROM public.agendamentos a
          JOIN public.servicos s ON s.id = a.servico_id AND s.retorno_dias IS NOT NULL
          LEFT JOIN LATERAL (
              SELECT b.id, b.data_hora FROM public.agendamentos b
               WHERE b.clinica_id = a.clinica_id AND b.cliente_id = a.cliente_id
                 AND b.servico_id = a.servico_id AND b.status IN ('pendente', 'confirmado')
                 AND b.data_hora > a.data_hora
                 AND b.data_hora >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
               ORDER BY b.data_hora
               LIMIT 1
          ) prox ON true
         WHERE a.clinica_id = p_clinica
           AND a.status = 'concluido'
           -- Pacote ativo com sessões daquele serviço por fazer: ainda não é retorno.
           AND NOT EXISTS (
               SELECT 1
                 FROM public.pacotes_contratados pc
                 JOIN public.pacote_servicos ps ON ps.pacote_id = pc.template_id AND ps.servico_id = a.servico_id
                WHERE pc.id = a.pacote_contratado_id
                  AND pc.status = 'ativo'
                  AND (SELECT count(*) FROM public.agendamentos x
                        WHERE x.pacote_contratado_id = pc.id AND x.servico_id = a.servico_id
                          AND x.status = 'concluido') < ps.quantidade_sessoes
           )
    )
    SELECT b.id, b.cliente_id, b.servico_id, b.data_hora, b.retorno_dias, b.data_retorno,
           CASE
               WHEN b.voltou THEN 'voltou'
               WHEN b.prox_id IS NOT NULL THEN 'agendado'
               WHEN b.dispensado THEN 'dispensado'
               WHEN b.data_retorno < public.fn_hoje_sp() THEN 'atrasado'
               WHEN b.data_retorno <= public.fn_hoje_sp() + 7 THEN 'vence_logo'
               ELSE 'a_vencer'
           END,
           b.prox_id, b.prox_em
      FROM base b;
$$;
REVOKE ALL ON FUNCTION public.fn_retornos(UUID) FROM PUBLIC, anon, authenticated;

-- ── Lista de retornos do mês ───────────────────────────────────────────────
-- Os retornos com data no mês. No mês atual, também os atrasados em aberto de
-- meses anteriores.
CREATE OR REPLACE FUNCTION public.listar_retornos(p_clinica UUID, p_mes DATE)
RETURNS TABLE (
    agendamento_id      UUID,
    cliente_id          UUID,
    cliente_nome        TEXT,
    cliente_telefone    TEXT,
    cliente_tem_email   BOOLEAN,
    recebe_retorno      BOOLEAN,
    servico_id          UUID,
    servico_nome        TEXT,
    feito_em            TIMESTAMPTZ,
    retorno_dias        INT,
    data_retorno        DATE,
    situacao            TEXT,
    agendado_id         UUID,
    agendado_em         TIMESTAMPTZ,
    aviso_em            DATE,
    ultimo_contato_em   TIMESTAMPTZ,
    ultimo_contato_canal TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ini DATE := date_trunc('month', p_mes)::date;
    v_fim DATE := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
    v_mes_atual BOOLEAN := date_trunc('month', p_mes) = date_trunc('month', public.fn_hoje_sp());
    v_antecedencia INT;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;
    SELECT rc.antecedencia_dias INTO v_antecedencia FROM public.retornos_config rc WHERE rc.clinica_id = p_clinica;
    v_antecedencia := COALESCE(v_antecedencia, 7);

    RETURN QUERY
    SELECT r.agendamento_id, r.cliente_id, p.nome_completo, p.telefone,
           (p.email IS NOT NULL AND p.email NOT LIKE '%@importado.invalid'),
           COALESCE(cc.recebe_retorno, true),
           r.servico_id, s.nome, r.feito_em, r.retorno_dias, r.data_retorno, r.situacao,
           r.agendado_id, r.agendado_em,
           r.data_retorno - v_antecedencia,
           uc.criado_em, uc.canal
      FROM public.fn_retornos(p_clinica) r
      JOIN public.perfis p ON p.id = r.cliente_id AND p.ativo
      JOIN public.servicos s ON s.id = r.servico_id
      LEFT JOIN public.clinica_clientes cc ON cc.clinica_id = p_clinica AND cc.cliente_id = r.cliente_id
      LEFT JOIN LATERAL (
          SELECT c.criado_em, c.canal FROM public.retornos_contatos c
           WHERE c.tipo = 'retorno' AND c.agendamento_id = r.agendamento_id
           ORDER BY c.criado_em DESC LIMIT 1
      ) uc ON true
     WHERE r.data_retorno BETWEEN v_ini AND v_fim
        OR (v_mes_atual AND r.data_retorno < v_ini AND r.situacao = 'atrasado')
     ORDER BY r.data_retorno, p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_retornos(UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_retornos(UUID, DATE) TO authenticated;

-- ── Clientes sumidas ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.listar_clientes_sumidas(p_clinica UUID, p_dias INT DEFAULT 60)
RETURNS TABLE (
    cliente_id          UUID,
    cliente_nome        TEXT,
    cliente_telefone    TEXT,
    cliente_tem_email   BOOLEAN,
    recebe_retorno      BOOLEAN,
    ultimo_agendamento_id UUID,
    ultima_visita       TIMESTAMPTZ,
    ultimo_servico      TEXT,
    visitas             BIGINT,
    total_gasto         NUMERIC,
    ultimo_contato_em   TIMESTAMPTZ,
    ultimo_contato_canal TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF p_dias IS NULL OR p_dias NOT BETWEEN 30 AND 730 THEN
        RAISE EXCEPTION '%', public.msg('retornos.dias_invalidos') USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH concl AS (
        SELECT a.id, a.cliente_id, a.servico_id, a.data_hora, a.valor_pago
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.status = 'concluido'
    ), ult AS (
        SELECT DISTINCT ON (c.cliente_id) c.cliente_id, c.id, c.data_hora, c.servico_id
          FROM concl c
         ORDER BY c.cliente_id, c.data_hora DESC
    ), tot AS (
        SELECT c.cliente_id, count(*) AS visitas, COALESCE(sum(c.valor_pago), 0) AS total
          FROM concl c GROUP BY c.cliente_id
    ), atrasados AS (
        SELECT DISTINCT r.cliente_id FROM public.fn_retornos(p_clinica) r WHERE r.situacao = 'atrasado'
    )
    SELECT u.cliente_id, p.nome_completo, p.telefone,
           (p.email IS NOT NULL AND p.email NOT LIKE '%@importado.invalid'),
           COALESCE(cc.recebe_retorno, true),
           u.id, u.data_hora, s.nome, t.visitas, t.total,
           uc.criado_em, uc.canal
      FROM ult u
      JOIN tot t ON t.cliente_id = u.cliente_id
      JOIN public.perfis p ON p.id = u.cliente_id AND p.ativo
      LEFT JOIN public.servicos s ON s.id = u.servico_id
      LEFT JOIN public.clinica_clientes cc ON cc.clinica_id = p_clinica AND cc.cliente_id = u.cliente_id
      LEFT JOIN LATERAL (
          SELECT c.criado_em, c.canal FROM public.retornos_contatos c
           WHERE c.clinica_id = p_clinica AND c.cliente_id = u.cliente_id
             AND c.tipo = 'sumida' AND c.agendamento_id = u.id
           ORDER BY c.criado_em DESC LIMIT 1
      ) uc ON true
     WHERE u.data_hora < now() - make_interval(days => p_dias)
       AND NOT EXISTS (
           SELECT 1 FROM public.agendamentos f
            WHERE f.clinica_id = p_clinica AND f.cliente_id = u.cliente_id
              AND f.status IN ('pendente', 'confirmado') AND f.data_hora >= now() - interval '1 day'
       )
       AND NOT EXISTS (SELECT 1 FROM atrasados x WHERE x.cliente_id = u.cliente_id)
       AND NOT EXISTS (
           SELECT 1 FROM public.retornos_dispensados d WHERE d.tipo = 'sumida' AND d.agendamento_id = u.id
       )
     ORDER BY u.data_hora DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_sumidas(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_sumidas(UUID, INT) TO authenticated;

-- ── Dispensar (e desfazer) ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.dispensar_retorno(
    p_clinica UUID, p_tipo TEXT, p_agendamento UUID, p_desfazer BOOLEAN DEFAULT false)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cliente UUID;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF p_tipo IS NULL OR p_tipo NOT IN ('retorno', 'sumida') THEN
        RAISE EXCEPTION '%', public.msg('retornos.tipo_invalido') USING ERRCODE = '22023';
    END IF;
    SELECT a.cliente_id INTO v_cliente FROM public.agendamentos a
     WHERE a.id = p_agendamento AND a.clinica_id = p_clinica AND a.status = 'concluido';
    IF v_cliente IS NULL THEN
        RAISE EXCEPTION '%', public.msg('retornos.atendimento_invalido') USING ERRCODE = 'P0002';
    END IF;

    IF p_desfazer THEN
        DELETE FROM public.retornos_dispensados WHERE tipo = p_tipo AND agendamento_id = p_agendamento;
    ELSE
        INSERT INTO public.retornos_dispensados (tipo, agendamento_id, clinica_id, cliente_id, criado_por)
        VALUES (p_tipo, p_agendamento, p_clinica, v_cliente, auth.uid())
        ON CONFLICT (tipo, agendamento_id) DO NOTHING;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.dispensar_retorno(UUID, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dispensar_retorno(UUID, TEXT, UUID, BOOLEAN) TO authenticated;

-- ── Envio: notificação no app e pedido do e-mail ───────────────────────────
-- Monta o texto da clínica com as variáveis. {{link}} sai da notificação: o
-- toque já abre o link.
CREATE OR REPLACE FUNCTION public.fn_retorno_texto(
    p_texto TEXT, p_cliente TEXT, p_servico TEXT, p_clinica TEXT, p_data DATE)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT btrim(regexp_replace(
        replace(replace(replace(replace(replace(p_texto,
            '{{cliente}}', COALESCE(split_part(btrim(p_cliente), ' ', 1), '')),
            '{{servico}}', COALESCE(p_servico, '')),
            '{{clinica}}', COALESCE(p_clinica, '')),
            '{{data}}', COALESCE(to_char(p_data, 'DD/MM/YYYY'), '')),
            '{{link}}', ''),
        '[ \t]+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.fn_retorno_enviar(p_contato UUID, p_app BOOLEAN, p_email BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c RECORD;
    v_texto TEXT;
    v_link TEXT;
    v_email BOOLEAN := false;
BEGIN
    SELECT rc.id, rc.clinica_id, rc.cliente_id, rc.tipo, rc.servico_id, rc.agendamento_id,
           p.nome_completo, p.email AS cliente_email,
           cl.nome_comercial, cl.slug, s.nome AS servico_nome,
           (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date + COALESCE(s.retorno_dias, 0) AS data_retorno,
           COALESCE(cfg.texto_retorno,
                    'Oi, {{cliente}}! Já está na hora do retorno de {{servico}} na {{clinica}}. Quer agendar? {{link}}') AS t_ret,
           COALESCE(cfg.texto_sumida,
                    'Oi, {{cliente}}! Sentimos sua falta na {{clinica}}. Que tal marcar um horário? {{link}}') AS t_sum
      INTO c
      FROM public.retornos_contatos rc
      JOIN public.perfis p ON p.id = rc.cliente_id
      JOIN public.clinicas cl ON cl.id = rc.clinica_id
      JOIN public.agendamentos a ON a.id = rc.agendamento_id
      LEFT JOIN public.servicos s ON s.id = rc.servico_id
      LEFT JOIN public.retornos_config cfg ON cfg.clinica_id = rc.clinica_id
     WHERE rc.id = p_contato;
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_texto := public.fn_retorno_texto(CASE WHEN c.tipo = 'retorno' THEN c.t_ret ELSE c.t_sum END,
                                       c.nome_completo, c.servico_nome, c.nome_comercial, c.data_retorno);
    v_link := '/c/' || c.slug
              || CASE WHEN c.tipo = 'retorno' AND c.servico_id IS NOT NULL
                      THEN '/servico-detalhes?id=' || c.servico_id ELSE '' END;

    IF p_app THEN
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (c.cliente_id, c.clinica_id,
                CASE WHEN c.tipo = 'retorno' THEN 'Hora do retorno' ELSE 'Sentimos sua falta' END,
                v_texto, 'retorno',
                jsonb_build_object('link', v_link, 'contatoId', c.id, 'servicoId', c.servico_id,
                                   'clinicaSlug', c.slug, 'tipoRetorno', c.tipo));
    END IF;

    IF p_email AND c.cliente_email IS NOT NULL AND c.cliente_email NOT LIKE '%@importado.invalid' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa', 'retorno_cliente', 'contatoId', c.id));
            v_email := true;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_retorno_enviar: %', SQLERRM;
        END;
        UPDATE public.retornos_contatos SET email = v_email WHERE id = c.id;
    END IF;
    RETURN v_email;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_retorno_enviar(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;

-- ── A clínica contata a cliente ────────────────────────────────────────────
-- 'whatsapp': só registra (a tela abre a conversa). 'app': notificação e
-- e-mail, se a cliente recebe e não recebeu nada pelo app nos últimos 30 dias.
CREATE OR REPLACE FUNCTION public.contatar_cliente_retorno(
    p_clinica UUID, p_tipo TEXT, p_agendamento UUID, p_canal TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag RECORD;
    v_id UUID;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF p_tipo IS NULL OR p_tipo NOT IN ('retorno', 'sumida') OR p_canal IS NULL OR p_canal NOT IN ('app', 'whatsapp') THEN
        RAISE EXCEPTION '%', public.msg('retornos.tipo_invalido') USING ERRCODE = '22023';
    END IF;
    SELECT a.cliente_id, a.servico_id INTO v_ag FROM public.agendamentos a
     WHERE a.id = p_agendamento AND a.clinica_id = p_clinica AND a.status = 'concluido';
    IF v_ag.cliente_id IS NULL THEN
        RAISE EXCEPTION '%', public.msg('retornos.atendimento_invalido') USING ERRCODE = 'P0002';
    END IF;

    IF p_canal = 'app' THEN
        IF EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = p_clinica AND cc.cliente_id = v_ag.cliente_id AND NOT cc.recebe_retorno) THEN
            RAISE EXCEPTION '%', public.msg('retornos.cliente_nao_recebe') USING ERRCODE = 'P0001';
        END IF;
        IF EXISTS (SELECT 1 FROM public.retornos_contatos c
                    WHERE c.clinica_id = p_clinica AND c.cliente_id = v_ag.cliente_id
                      AND c.canal IN ('app', 'automatico') AND c.criado_em > now() - interval '30 days') THEN
            RAISE EXCEPTION '%', public.msg('retornos.contato_recente') USING ERRCODE = 'P0001';
        END IF;
    END IF;

    INSERT INTO public.retornos_contatos (clinica_id, cliente_id, tipo, agendamento_id, servico_id, canal, criado_por)
    VALUES (p_clinica, v_ag.cliente_id, p_tipo, p_agendamento, v_ag.servico_id, p_canal, auth.uid())
    RETURNING id INTO v_id;

    IF p_canal = 'app' THEN
        PERFORM public.fn_retorno_enviar(v_id, true, true);
    END IF;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.contatar_cliente_retorno(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contatar_cliente_retorno(UUID, TEXT, UUID, TEXT) TO authenticated;

-- ── A clínica marca que a cliente não quer (ou volta a querer) ─────────────
CREATE OR REPLACE FUNCTION public.definir_recebe_retorno(p_clinica UUID, p_cliente UUID, p_recebe BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;
    UPDATE public.clinica_clientes SET recebe_retorno = COALESCE(p_recebe, true)
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('retornos.cliente_invalida') USING ERRCODE = 'P0002';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.definir_recebe_retorno(UUID, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_recebe_retorno(UUID, UUID, BOOLEAN) TO authenticated;

-- ── Link do e-mail: parar (ou voltar a receber), sem login ─────────────────
-- Abrir o link não muda nada (o leitor de e-mail abre links sozinho): a página
-- lê com retorno_info_token e só o botão chama retorno_definir_por_token.
CREATE OR REPLACE FUNCTION public.retorno_info_token(p_token UUID)
RETURNS TABLE (clinica TEXT, recebe BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT cl.nome_comercial, cc.recebe_retorno
      FROM public.clinica_clientes cc
      JOIN public.clinicas cl ON cl.id = cc.clinica_id
     WHERE cc.retorno_token = p_token;
$$;
REVOKE ALL ON FUNCTION public.retorno_info_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.retorno_info_token(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.retorno_definir_por_token(p_token UUID, p_recebe BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.clinica_clientes SET recebe_retorno = COALESCE(p_recebe, false)
     WHERE retorno_token = p_token;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('retornos.link_invalido') USING ERRCODE = 'P0002';
    END IF;
    RETURN COALESCE(p_recebe, false);
END;
$$;
REVOKE ALL ON FUNCTION public.retorno_definir_por_token(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.retorno_definir_por_token(UUID, BOOLEAN) TO anon, authenticated;

-- ── Aviso automático (cron diário) ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_avisar_retornos()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    -- Plano grátis do Resend: 100 e-mails por dia ao todo.
    c_limite_emails CONSTANT INT := 80;
    v_hoje DATE := public.fn_hoje_sp();
    v_emails INT;
    v_avisos INT := 0;
    v_id UUID;
    r RECORD;
BEGIN
    SELECT count(*) INTO v_emails FROM public.retornos_contatos
     WHERE email AND criado_em >= (v_hoje::timestamp AT TIME ZONE 'America/Sao_Paulo');

    FOR r IN
        SELECT cl.id AS clinica_id, x.agendamento_id, x.cliente_id, x.servico_id,
               COALESCE(cfg.canal_app, true) AS app, COALESCE(cfg.canal_email, true) AS email
          FROM public.clinicas cl
          LEFT JOIN public.retornos_config cfg ON cfg.clinica_id = cl.id
          CROSS JOIN LATERAL public.fn_retornos(cl.id) x
          JOIN public.perfis p ON p.id = x.cliente_id AND p.ativo
          LEFT JOIN public.clinica_clientes cc ON cc.clinica_id = cl.id AND cc.cliente_id = x.cliente_id
         WHERE cl.ativo
           AND COALESCE(cfg.ativo, true)
           AND (COALESCE(cfg.canal_app, true) OR COALESCE(cfg.canal_email, true))
           AND COALESCE(cc.recebe_retorno, true)
           AND x.situacao IN ('a_vencer', 'vence_logo', 'atrasado')
           AND v_hoje BETWEEN x.data_retorno - COALESCE(cfg.antecedencia_dias, 7) AND x.data_retorno + 3
           AND NOT EXISTS (SELECT 1 FROM public.retornos_contatos c
                            WHERE c.agendamento_id = x.agendamento_id AND c.canal = 'automatico')
         ORDER BY x.data_retorno
    LOOP
        INSERT INTO public.retornos_contatos (clinica_id, cliente_id, tipo, agendamento_id, servico_id, canal)
        VALUES (r.clinica_id, r.cliente_id, 'retorno', r.agendamento_id, r.servico_id, 'automatico')
        ON CONFLICT DO NOTHING
        RETURNING id INTO v_id;
        CONTINUE WHEN v_id IS NULL;

        IF public.fn_retorno_enviar(v_id, r.app, r.email AND v_emails < c_limite_emails) THEN
            v_emails := v_emails + 1;
        END IF;
        v_avisos := v_avisos + 1;
        v_id := NULL;
    END LOOP;
    RETURN v_avisos;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_avisar_retornos() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'avisar_retornos') THEN
        PERFORM cron.unschedule('avisar_retornos');
    END IF;
END $$;

-- 12:00 UTC = 09:00 em Brasília.
SELECT cron.schedule('avisar_retornos', '0 12 * * *', $$SELECT public.fn_avisar_retornos();$$);
