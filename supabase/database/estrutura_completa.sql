-- ============================================================================
-- ESTRUTURA COMPLETA — PLATAFORMA MULTI-CLÍNICA (clinica_estetica_web)
-- ----------------------------------------------------------------------------
-- Este arquivo é o schema canônico do projeto web. Substitui a versão
-- single-tenant do Flutter (que continua no diretório `app_clinica_estetica/`
-- inalterada, porém descontinuada). Drop-and-create — execute no SQL Editor
-- do Supabase com o database em estado vazio (ou após dropar todas as tabelas).
--
-- Principais diferenças em relação ao schema do Flutter:
--   1. Nova tabela `clinicas` (linhas representam clínicas registradas).
--   2. Nova tabela de junção `profissional_clinicas` (n‑para‑n entre `perfis`
--      e `clinicas`, com papel por vínculo).
--   3. Coluna `clinica_id UUID REFERENCES clinicas(id)` em todas as tabelas
--      operacionais (serviços, produtos, agendamentos, caixas, etc.). Clientes
--      são GLOBAIS — `perfis` de cliente NÃO tem `clinica_id`.
--   4. Novo papel `super_admin` em `perfis.tipo` para administrador da
--      plataforma (cria/edita clínicas).
--   5. RLS reescrita: `is_super_admin()`, `is_clinic_admin(clinica)`,
--      `is_clinic_member(clinica)` substituem o antigo `is_admin()`.
--   6. Triggers ajustados para propagar `clinica_id` e notificar APENAS os
--      admins da clínica relevante.
--
-- Atualização de 21/11/2026: o fim deste arquivo traz, em ordem, todas as
-- migrations de supabase/migrations/ posteriores à baseline (Fase 1 e ajustes).
-- Assim ele monta do zero o mesmo banco que está em produção. Regra: toda
-- migration nova entra também aqui, no fim, na seção "MIGRATIONS INCORPORADAS",
-- com o marcador "-- >>> <arquivo>.sql". A regra é conferida a cada PR:
--   * src/theme/estrutura-completa.test.ts: marcadores na ordem e conteúdo igual;
--   * CI "Estrutura completa": roda este arquivo num banco vazio, passa os
--     testes de supabase/tests e compara o schema com o das migrations.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. LIMPEZA TOTAL
-- ----------------------------------------------------------------------------

DROP TABLE IF EXISTS public.asaas_webhook_eventos CASCADE;
DROP TABLE IF EXISTS public.historico_estoque CASCADE;
DROP TABLE IF EXISTS public.vendas_produtos CASCADE;
DROP TABLE IF EXISTS public.produtos CASCADE;
DROP TABLE IF EXISTS public.pacote_servicos CASCADE;
DROP TABLE IF EXISTS public.pacotes_contratados CASCADE;
DROP TABLE IF EXISTS public.pacotes_templates CASCADE;
DROP TABLE IF EXISTS public.dashboard_atividades CASCADE;
DROP TABLE IF EXISTS public.bloqueios_agenda CASCADE;
DROP TABLE IF EXISTS public.avaliacoes CASCADE;
DROP TABLE IF EXISTS public.agendamentos CASCADE;
DROP TABLE IF EXISTS public.profissional_servicos CASCADE;
DROP TABLE IF EXISTS public.profissional_pacotes CASCADE;
DROP TABLE IF EXISTS public.disponibilidade_profissional CASCADE;
DROP TABLE IF EXISTS public.horarios_almoco_profissional CASCADE;
DROP TABLE IF EXISTS public.horarios_trabalho_profissional CASCADE;
DROP TABLE IF EXISTS public.horarios_clinica CASCADE;
DROP TABLE IF EXISTS public.servicos CASCADE;
DROP TABLE IF EXISTS public.categorias CASCADE;
DROP TABLE IF EXISTS public.notificacoes CASCADE;
DROP TABLE IF EXISTS public.logs_admin CASCADE;
DROP TABLE IF EXISTS public.configuracoes_clinica CASCADE;
DROP TABLE IF EXISTS public.caixas CASCADE;
DROP TABLE IF EXISTS public.contas CASCADE;
DROP TABLE IF EXISTS public.promocoes CASCADE;
DROP TABLE IF EXISTS public.assinaturas_clinicas CASCADE;
DROP TABLE IF EXISTS public.planos_assinatura CASCADE;
DROP TABLE IF EXISTS public.profissional_clinicas CASCADE;
DROP TABLE IF EXISTS public.perfis CASCADE;
DROP TABLE IF EXISTS public.clinicas CASCADE;

DROP FUNCTION IF EXISTS public.is_admin() CASCADE;
DROP FUNCTION IF EXISTS public.is_profissional() CASCADE;
DROP FUNCTION IF EXISTS public.is_super_admin() CASCADE;
DROP FUNCTION IF EXISTS public.is_clinic_admin(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_clinic_member(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.notificar_admins(TEXT, TEXT, TEXT, JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.notificar_admins(UUID, TEXT, TEXT, TEXT, JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.registrar_atividade_dashboard(TEXT, TEXT, TEXT, JSONB, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.registrar_atividade_dashboard(UUID, TEXT, TEXT, TEXT, JSONB, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.register_clinic_owner(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) CASCADE;

-- ============================================================================
-- 1. TABELAS PRINCIPAIS
-- ============================================================================

-- Clínicas registradas na plataforma. Apenas super_admin cria/edita.
CREATE TABLE public.clinicas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome_comercial  TEXT NOT NULL,
    slug            TEXT NOT NULL UNIQUE,         -- usado em URLs públicas /c/:slug
    endereco        TEXT,
    cidade          TEXT,
    uf              CHAR(2),
    telefone        TEXT,
    whatsapp        TEXT,
    email_contato   TEXT,
    cpf_cnpj        TEXT,                         -- p/ cobrança da mensalidade (Asaas)
    descricao       TEXT,
    logo_url        TEXT,
    capa_url        TEXT,
    ativo           BOOLEAN NOT NULL DEFAULT true,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_clinicas_slug ON public.clinicas(slug) WHERE ativo = true;
CREATE INDEX idx_clinicas_ativo ON public.clinicas(ativo);

-- Perfis. Clientes são globais (sem vínculo a uma clínica via FK direta).
-- Profissionais/admins são ligados via `profissional_clinicas`.
-- `super_admin` é o administrador da plataforma — não tem vínculo de clínica.
CREATE TABLE public.perfis (
    id                                  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nome_completo                       TEXT NOT NULL,
    email                               TEXT NOT NULL UNIQUE,
    telefone                            TEXT,
    cpf                                 TEXT,
    tipo                                TEXT NOT NULL DEFAULT 'cliente'
                                        CHECK (tipo IN ('cliente','profissional','admin','super_admin')),
    cargo                               TEXT,
    avatar_url                          TEXT,
    observacoes_internas                TEXT,
    ativo                               BOOLEAN NOT NULL DEFAULT true,
    -- Comissões padrão (podem ser sobrepostas por clínica via profissional_clinicas no futuro)
    comissao_produtos_percentual        DECIMAL(5,2) DEFAULT 0,
    comissao_agendamentos_percentual    DECIMAL(5,2) DEFAULT 0,
    ultimo_login                        TIMESTAMPTZ DEFAULT now(),
    criado_em                           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_perfis_tipo ON public.perfis(tipo);
CREATE INDEX idx_perfis_email ON public.perfis(email);

-- Vínculo profissional/admin ↔ clínica. Um mesmo perfil pode atuar em N
-- clínicas com papéis diferentes (admin numa, profissional em outra).
CREATE TABLE public.profissional_clinicas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profissional_id UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    papel           TEXT NOT NULL CHECK (papel IN ('admin','profissional','parceiro')),
    ativo           BOOLEAN NOT NULL DEFAULT true,
    -- Permissões granulares do profissional nesta clínica (ver 0015).
    permissoes      JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(profissional_id, clinica_id)
);

CREATE INDEX idx_profclin_profissional ON public.profissional_clinicas(profissional_id) WHERE ativo = true;
CREATE INDEX idx_profclin_clinica ON public.profissional_clinicas(clinica_id) WHERE ativo = true;

-- Planos de assinatura oferecidos pela plataforma. Editáveis pelo super_admin
-- via /super/planos. Cada clínica tem 1 vínculo ativo em `assinaturas_clinicas`.
CREATE TABLE public.planos_assinatura (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome                    TEXT NOT NULL,
    descricao               TEXT,
    preco_mensal            DECIMAL(10,2) NOT NULL DEFAULT 0,
    -- Preço "de" (cheio) para exibir promoção riscada. NULL = sem promoção.
    preco_original          DECIMAL(10,2),
    -- Limites do plano (NULL = sem limite). Ex.: 3 profissionais no Starter.
    max_profissionais       INT,
    max_admins              INT,
    max_clientes_ativos     INT,
    -- Lista livre de features pra exibir nos cards de plano.
    recursos                JSONB DEFAULT '[]'::jsonb,
    ordem                   INT NOT NULL DEFAULT 0,
    ativo                   BOOLEAN NOT NULL DEFAULT true,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_planos_ativo ON public.planos_assinatura(ativo, ordem);

-- Assinatura ativa de uma clínica. Status determina se a clínica pode operar:
--   trial        — em período gratuito (até trial_ate)
--   ativa        — pagamento em dia
--   inadimplente — falha de pagamento (acesso temporariamente restrito)
--   cancelada    — dono cancelou
--   expirada     — trial passou sem conversão
-- O campo `clinicas.ativo` espelha "trial OR ativa" — fica false quando expira.
CREATE TABLE public.assinaturas_clinicas (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id                  UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    plano_id                    UUID NOT NULL REFERENCES public.planos_assinatura(id),
    status                      TEXT NOT NULL DEFAULT 'trial'
                                CHECK (status IN ('trial','ativa','inadimplente','cancelada','expirada')),
    ciclo                       TEXT CHECK (ciclo IS NULL OR ciclo IN ('mensal','semestral','anual')),
    forma_pagamento             TEXT CHECK (forma_pagamento IS NULL OR forma_pagamento IN ('cartao','pix','boleto')),
    -- Quando o acesso será/foi bloqueado por inadimplência (vencimento + carência).
    bloqueio_em                 TIMESTAMPTZ,
    -- Cartão salvo (apenas exibição): bandeira, últimos 4 e validade "MM/AA".
    card_brand                  TEXT,
    card_last4                  TEXT,
    card_exp                    TEXT,
    trial_ate                   TIMESTAMPTZ,
    data_inicio                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    proximo_vencimento          TIMESTAMPTZ,
    valor_pago_ultimo           DECIMAL(10,2),
    -- IDs do gateway de pagamento (Stripe/Pagar.me/etc) — pra integração futura.
    gateway_subscription_id     TEXT,
    gateway_customer_id         TEXT,
    metadata                    JSONB DEFAULT '{}'::jsonb,
    criado_em                   TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_assinaturas_status ON public.assinaturas_clinicas(status);
CREATE INDEX idx_assinaturas_trial ON public.assinaturas_clinicas(trial_ate) WHERE status = 'trial';

-- ============================================================================
-- 2. TABELAS OPERACIONAIS — todas com clinica_id NOT NULL
-- ============================================================================

CREATE TABLE public.categorias (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    icone_url   TEXT,
    ordem       INT DEFAULT 0,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (clinica_id, nome)
);
CREATE INDEX idx_categorias_clinica ON public.categorias(clinica_id);

CREATE TABLE public.servicos (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome                    TEXT NOT NULL,
    descricao               TEXT,
    preco                   DECIMAL(10,2) NOT NULL,
    preco_promocional       DECIMAL(10,2),
    data_inicio_promocao    TIMESTAMPTZ,
    data_fim_promocao       TIMESTAMPTZ,
    duracao_minutos         INT DEFAULT 60,
    categoria_id            UUID REFERENCES public.categorias(id) ON DELETE SET NULL,
    ativo                   BOOLEAN DEFAULT true,
    imagem_url              TEXT,
    admin_promocao_id       UUID REFERENCES public.perfis(id),
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_servicos_clinica ON public.servicos(clinica_id);
CREATE INDEX idx_servicos_categoria ON public.servicos(categoria_id);

CREATE TABLE public.pacotes_templates (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo                  TEXT NOT NULL,
    descricao               TEXT,
    valor_total             DECIMAL(10,2) NOT NULL,
    valor_promocional       DECIMAL(10,2),
    data_inicio_promocao    TIMESTAMPTZ,
    data_fim_promocao       TIMESTAMPTZ,
    quantidade_sessoes      INT NOT NULL,
    imagem_url              TEXT,
    categoria_id            UUID REFERENCES public.categorias(id) ON DELETE SET NULL,
    ativo                   BOOLEAN NOT NULL DEFAULT true,
    comissao_percentual     DOUBLE PRECISION DEFAULT 0,
    admin_promocao_id       UUID REFERENCES public.perfis(id),
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pacotes_clinica ON public.pacotes_templates(clinica_id);

CREATE TABLE public.pacote_servicos (
    pacote_id           UUID NOT NULL REFERENCES public.pacotes_templates(id) ON DELETE CASCADE,
    servico_id          UUID NOT NULL REFERENCES public.servicos(id) ON DELETE CASCADE,
    quantidade_sessoes  INT NOT NULL DEFAULT 1 CHECK (quantidade_sessoes BETWEEN 1 AND 20),
    PRIMARY KEY (pacote_id, servico_id)
);

CREATE TABLE public.pacotes_contratados (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    template_id             UUID REFERENCES public.pacotes_templates(id) ON DELETE SET NULL,
    cliente_id              UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    valor_pago              DECIMAL(10,2) NOT NULL,
    sessoes_totais          INT NOT NULL,
    sessoes_realizadas      INT NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','finalizado','cancelado')),
    caixa_id                UUID,
    comissao_percentual     DOUBLE PRECISION DEFAULT 0,
    forma_pagamento         TEXT,
    parcelas                INT NOT NULL DEFAULT 1,
    pago                    BOOLEAN NOT NULL DEFAULT false,
    pago_em                 TIMESTAMPTZ,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pc_clinica ON public.pacotes_contratados(clinica_id);
CREATE INDEX idx_pc_cliente ON public.pacotes_contratados(cliente_id);

CREATE TABLE public.caixas (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id          UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    usuario_id          UUID NOT NULL REFERENCES public.perfis(id),
    aberto_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    fechado_em          TIMESTAMPTZ,
    saldo_inicial       DECIMAL(10,2) NOT NULL DEFAULT 0,
    total_entradas      DECIMAL(10,2) DEFAULT 0,
    total_saidas        DECIMAL(10,2) DEFAULT 0,
    saldo_final_real    DECIMAL(10,2),
    status              TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','fechado')),
    observacoes         TEXT
);
CREATE INDEX idx_caixas_clinica_status ON public.caixas(clinica_id, status);

CREATE TABLE public.agendamentos (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id              UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id         UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    servico_id              UUID NOT NULL REFERENCES public.servicos(id) ON DELETE CASCADE,
    data_hora               TIMESTAMPTZ NOT NULL,
    valor_total             DECIMAL(10,2),
    status                  TEXT NOT NULL DEFAULT 'pendente'
                            CHECK (status IN ('pendente','confirmado','cancelado','concluido','ausente','no_show')),
    forma_pagamento         TEXT CHECK (forma_pagamento IN ('pix','cartao_credito','cartao_debito','dinheiro','convenio')),
    parcelas                INT DEFAULT 1,
    convenio_nome           TEXT,
    observacoes             TEXT,
    caixa_id                UUID REFERENCES public.caixas(id),
    data_pagamento          TIMESTAMPTZ,
    pago                    BOOLEAN DEFAULT false,
    valor_pago              DECIMAL(10,2) NOT NULL DEFAULT 0,
    pagamento_tipo          TEXT CHECK (pagamento_tipo IS NULL OR pagamento_tipo IN ('total','sinal')),
    valor_comissao          DECIMAL(10,2) DEFAULT 0,
    pacote_contratado_id    UUID REFERENCES public.pacotes_contratados(id) ON DELETE SET NULL,
    sessao_numero           INT,
    valor_original          DECIMAL(10,2),
    desconto_valor          DECIMAL(10,2) DEFAULT 0 CHECK (desconto_valor >= 0),
    desconto_tipo           TEXT CHECK (desconto_tipo IN ('percentual','reais')),
    desconto_motivo         TEXT,
    desconto_aplicado_por   UUID REFERENCES public.perfis(id),
    desconto_aplicado_em    TIMESTAMPTZ,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_data_hora_futura CHECK (data_hora >= criado_em - interval '1 minute')
);
CREATE INDEX idx_ag_clinica ON public.agendamentos(clinica_id);
CREATE INDEX idx_ag_cliente ON public.agendamentos(cliente_id);
CREATE INDEX idx_ag_profissional ON public.agendamentos(profissional_id);
CREATE INDEX idx_ag_data_hora ON public.agendamentos(data_hora);
-- Acelera a checagem cross-clínica de conflito por profissional (trigger
-- `verificar_disponibilidade_agendamento`): mesmo profissional não pode
-- ter dois agendamentos sobrepostos, ainda que sejam em clínicas distintas.
CREATE INDEX idx_ag_prof_dt ON public.agendamentos(profissional_id, data_hora)
    WHERE status NOT IN ('cancelado','ausente');

CREATE TABLE public.avaliacoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agendamento_id  UUID NOT NULL UNIQUE REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id),
    profissional_id UUID NOT NULL REFERENCES public.perfis(id),
    nota            INT NOT NULL CHECK (nota BETWEEN 1 AND 5),
    comentario      TEXT,
    tags            JSONB DEFAULT '[]'::jsonb,
    fotos           JSONB DEFAULT '[]'::jsonb,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_avaliacoes_clinica ON public.avaliacoes(clinica_id);

-- ----------------------------------------------------------------------------
-- 3. APOIO E CONFIGURAÇÃO
-- ----------------------------------------------------------------------------

CREATE TABLE public.profissional_servicos (
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE CASCADE,
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE CASCADE,
    PRIMARY KEY (profissional_id, servico_id)
);

CREATE TABLE public.profissional_pacotes (
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE CASCADE,
    pacote_id       UUID REFERENCES public.pacotes_templates(id) ON DELETE CASCADE,
    PRIMARY KEY (profissional_id, pacote_id)
);

-- Horários de trabalho/almoço: por (profissional, clínica, dia_semana) — assim
-- o mesmo profissional pode ter agenda diferente em cada clínica que atende.
CREATE TABLE public.horarios_trabalho_profissional (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profissional_id UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    dia_semana      INT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio     TIME NOT NULL DEFAULT '08:00:00',
    hora_fim        TIME NOT NULL DEFAULT '18:00:00',
    fechado         BOOLEAN DEFAULT false,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(profissional_id, clinica_id, dia_semana)
);
CREATE INDEX idx_work_prof ON public.horarios_trabalho_profissional(profissional_id, clinica_id);

CREATE TABLE public.horarios_almoco_profissional (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profissional_id UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    dia_semana      INT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio     TIME NOT NULL DEFAULT '12:00:00',
    hora_fim        TIME NOT NULL DEFAULT '13:00:00',
    ativo           BOOLEAN DEFAULT true,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(profissional_id, clinica_id, dia_semana)
);
CREATE INDEX idx_lunch_prof ON public.horarios_almoco_profissional(profissional_id, clinica_id);

CREATE TABLE public.horarios_clinica (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    dia_semana  INT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL DEFAULT '08:00',
    hora_fim    TIME NOT NULL DEFAULT '18:00',
    fechado     BOOLEAN DEFAULT false,
    UNIQUE (clinica_id, dia_semana)
);
CREATE INDEX idx_hclinica_clinica ON public.horarios_clinica(clinica_id);

CREATE TABLE public.bloqueios_agenda (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE CASCADE,
    usuario_id      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_por      UUID REFERENCES public.perfis(id),
    data            DATE NOT NULL,
    hora_inicio     TIME,
    hora_fim        TIME,
    dia_todo        BOOLEAN DEFAULT true,
    motivo          TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bloqueios_clinica_data ON public.bloqueios_agenda(clinica_id, data);

COMMENT ON COLUMN public.bloqueios_agenda.profissional_id IS
  'Se definido, o bloqueio aplica-se apenas a este profissional. Se NULL, aplica-se a toda a clínica.';

-- Notificações são pessoais (chegam para um user_id), mas guardamos a clínica
-- para que filtros como "todas as notificações desta clínica" funcionem.
CREATE TABLE public.notificacoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    remetente_id    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    clinica_id      UUID REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo          TEXT NOT NULL,
    mensagem        TEXT NOT NULL,
    tipo            TEXT NOT NULL DEFAULT 'sistema',
    is_lida         BOOLEAN DEFAULT FALSE,
    data_criacao    TIMESTAMPTZ DEFAULT now(),
    metadata        JSONB DEFAULT '{}'::jsonb
);
CREATE INDEX idx_notif_user ON public.notificacoes(user_id, is_lida);

CREATE TABLE public.configuracoes_clinica (
    id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id                      UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome_comercial                  TEXT NOT NULL,
    endereco                        TEXT,            -- composto a partir dos campos abaixo
    cep                             TEXT,
    rua                             TEXT,
    numero                          TEXT,
    bairro                          TEXT,
    cidade                          TEXT,
    uf                              TEXT,
    sobre                           TEXT,
    -- {"wifi":bool,"estacionamento":bool,"acessibilidade":bool,"atendimento_crianca":bool}
    comodidades                     JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- {"pix":bool,"debito":bool,"credito":bool,"dinheiro":bool}
    formas_pagamento                JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- [{"rede":"instagram","handle":"sua.clinica"}, ...]
    redes_sociais                   JSONB NOT NULL DEFAULT '[]'::jsonb,
    telefone_fixo                   TEXT,
    telefone_fixo_ativo             BOOLEAN DEFAULT TRUE,
    whatsapp                        TEXT,
    email_contato                   TEXT,
    logo_url                        TEXT,
    descricao                       TEXT,
    taxa_debito                     DECIMAL(5,2) DEFAULT 0,
    taxa_credito                    DECIMAL(5,2) DEFAULT 0,
    taxa_credito_parcelado          DECIMAL(5,2) DEFAULT 0,
    taxa_pix                        DECIMAL(5,2) DEFAULT 0,
    desconto_maximo_percentual      DECIMAL(5,2) DEFAULT 100
                                    CHECK (desconto_maximo_percentual BETWEEN 0 AND 100),
    atualizado_em                   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.logs_admin (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID REFERENCES public.clinicas(id) ON DELETE SET NULL,
    admin_id        UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    admin_nome      TEXT,
    acao            TEXT NOT NULL,
    detalhes        TEXT,
    tabela_afetada  TEXT,
    item_id         TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_logs_clinica ON public.logs_admin(clinica_id);

CREATE TABLE public.promocoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo          TEXT NOT NULL,
    subtitulo       TEXT NOT NULL,
    imagem_url      TEXT NOT NULL,
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    pacote_id       UUID REFERENCES public.pacotes_templates(id) ON DELETE SET NULL,
    ordem           INT NOT NULL DEFAULT 0,
    ativo           BOOLEAN NOT NULL DEFAULT true,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_promo_clinica_ativo ON public.promocoes(clinica_id, ativo);

CREATE TABLE public.contas (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id          UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    titulo              TEXT NOT NULL,
    descricao           TEXT,
    valor               DECIMAL(10,2) NOT NULL,
    tipo_conta          TEXT NOT NULL CHECK (tipo_conta IN ('pagar','receber')),
    status_pagamento    TEXT NOT NULL DEFAULT 'pendente'
                        CHECK (status_pagamento IN ('pendente','pago','atrasado')),
    categoria           TEXT,
    forma_pagamento     TEXT,
    cliente_id          UUID REFERENCES public.perfis(id),
    profissional_id     UUID REFERENCES public.perfis(id),
    data_vencimento     DATE NOT NULL,
    data_pagamento      TIMESTAMPTZ,
    caixa_id            UUID REFERENCES public.caixas(id),
    metadata            JSONB DEFAULT '{}'::jsonb,
    criado_por          UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_contas_clinica ON public.contas(clinica_id);
CREATE INDEX idx_contas_caixa ON public.contas(caixa_id);

CREATE TABLE public.produtos (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome                    TEXT NOT NULL,
    descricao               TEXT,
    preco_custo             DECIMAL(10,2),
    preco_venda             DECIMAL(10,2) NOT NULL,
    comissao_percentual     DECIMAL(5,2) DEFAULT 0,
    estoque_atual           INT DEFAULT 0,
    estoque_minimo          INT DEFAULT 0,
    data_vencimento         DATE,
    imagem_url              TEXT,
    categoria               TEXT,
    codigo_barras           TEXT,
    ativo                   BOOLEAN NOT NULL DEFAULT true,
    criado_em               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_produtos_clinica ON public.produtos(clinica_id);

CREATE TABLE public.historico_estoque (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    produto_id          UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
    clinica_id          UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    tipo_movimentacao   TEXT NOT NULL CHECK (tipo_movimentacao IN ('entrada','saida','ajuste')),
    quantidade          INT NOT NULL,
    motivo              TEXT,
    criado_por          UUID REFERENCES public.perfis(id),
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.vendas_produtos (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id                  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    produto_id                  UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
    caixa_id                    UUID NOT NULL REFERENCES public.caixas(id),
    cliente_id                  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    profissional_id             UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    usuario_id                  UUID REFERENCES public.perfis(id),
    quantidade                  INT NOT NULL DEFAULT 1,
    valor_unitario              DECIMAL(10,2) NOT NULL,
    valor_total                 DECIMAL(10,2) NOT NULL,
    forma_pagamento             TEXT DEFAULT 'dinheiro',
    parcelas                    INT NOT NULL DEFAULT 1,
    comissao_aplicada           DECIMAL(5,2) DEFAULT 0,
    valor_comissao_bruta        DECIMAL(10,2) DEFAULT 0,
    valor_comissao_liquida      DECIMAL(10,2) DEFAULT 0,
    criado_em                   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vendas_clinica ON public.vendas_produtos(clinica_id);

CREATE TABLE public.dashboard_atividades (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id  UUID REFERENCES public.clinicas(id) ON DELETE CASCADE,
    tipo        TEXT NOT NULL,
    titulo      TEXT NOT NULL,
    descricao   TEXT,
    metadata    JSONB DEFAULT '{}'::jsonb,
    is_lida     BOOLEAN DEFAULT FALSE,
    user_id     UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_dash_clinica_criado ON public.dashboard_atividades(clinica_id, criado_em DESC);

-- ============================================================================
-- 4. HELPERS DE RLS
-- ============================================================================

-- Super-admin: papel global, sem vínculo de clínica.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo = 'super_admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Admin de uma clínica específica (papel='admin' e ativo na junção).
CREATE OR REPLACE FUNCTION public.is_clinic_admin(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas
        WHERE profissional_id = auth.uid()
          AND clinica_id = p_clinica
          AND papel = 'admin'
          AND ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Membro de uma clínica (admin, profissional ou parceiro) — pode ver dados
-- operacionais da clínica mesmo sem privilégio de admin.
CREATE OR REPLACE FUNCTION public.is_clinic_member(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas
        WHERE profissional_id = auth.uid()
          AND clinica_id = p_clinica
          AND ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Profissional (qualquer clínica). Útil quando a policy não tem clinica_id
-- na linha (ex.: SELECT cliente).
CREATE OR REPLACE FUNCTION public.is_profissional()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo IN ('profissional','admin')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- 5. ENABLE RLS
-- ============================================================================

ALTER TABLE public.clinicas                         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfis                           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profissional_clinicas            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planos_assinatura                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinaturas_clinicas             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias                       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servicos                         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pacotes_templates                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pacote_servicos                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pacotes_contratados              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caixas                           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agendamentos                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avaliacoes                       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profissional_servicos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profissional_pacotes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_trabalho_profissional   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_almoco_profissional     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_clinica                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bloqueios_agenda                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes_clinica            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logs_admin                       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocoes                        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contas                           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos                         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_estoque                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas_produtos                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_atividades             ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 6. POLICIES
-- ============================================================================

-- ---------- clinicas ----------
-- Qualquer um vê as clínicas ATIVAS (lista pública pra escolher).
CREATE POLICY "Clinicas: público vê ativas" ON public.clinicas
    FOR SELECT USING (ativo = true);
CREATE POLICY "Clinicas: super_admin gerencia" ON public.clinicas
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
CREATE POLICY "Clinicas: admin vê próprias" ON public.clinicas
    FOR SELECT TO authenticated USING (public.is_clinic_member(id));

-- ---------- perfis ----------
CREATE POLICY "Perfis: ver próprio" ON public.perfis
    FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Perfis: atualizar próprio" ON public.perfis
    FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
-- Admin da clínica atualiza perfis de membros e clientes vinculados (ver 0017).
CREATE POLICY "Perfis: admin atualiza membros e clientes" ON public.perfis
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_admin(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.agendamentos a
            WHERE a.cliente_id = public.perfis.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_admin(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.agendamentos a
            WHERE a.cliente_id = public.perfis.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    );
CREATE POLICY "Perfis: super_admin tudo" ON public.perfis
    FOR ALL TO authenticated USING (public.is_super_admin());
-- Admin de uma clínica vê os perfis vinculados àquela clínica (profissionais e clientes que agendaram lá).
CREATE POLICY "Perfis: admin vê membros e clientes da clínica" ON public.perfis
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_member(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.agendamentos a
            WHERE a.cliente_id = public.perfis.id
              AND public.is_clinic_member(a.clinica_id)
        )
    );
-- Profissional pode ver clientes (necessário para fluxo de novo agendamento).
CREATE POLICY "Perfis: profissional vê clientes" ON public.perfis
    FOR SELECT TO authenticated USING (public.is_profissional() AND tipo = 'cliente');
-- Cliente (e visitante) vê profissionais/admins ativos — necessário pra
-- listar quem atende cada serviço no fluxo de agendamento, e pra mostrar
-- a seção "nossa equipe" pública da clínica.
CREATE POLICY "Perfis: público vê profissionais ativos" ON public.perfis
    FOR SELECT USING (tipo IN ('profissional','admin') AND ativo = true);
-- Inserção: o trigger handle_new_user roda como SECURITY DEFINER. Permitimos
-- INSERT pelo próprio (caso o app insira diretamente) ou super_admin.
CREATE POLICY "Perfis: inserir" ON public.perfis
    FOR INSERT WITH CHECK (auth.uid() = id OR public.is_super_admin());

-- ---------- profissional_clinicas ----------
CREATE POLICY "PC: super_admin tudo" ON public.profissional_clinicas
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
CREATE POLICY "PC: admin da clínica gerencia" ON public.profissional_clinicas
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id))
    WITH CHECK (public.is_clinic_admin(clinica_id));
CREATE POLICY "PC: ver próprio vínculo" ON public.profissional_clinicas
    FOR SELECT TO authenticated USING (auth.uid() = profissional_id);

-- ---------- planos_assinatura ----------
-- Lista de planos é pública (qualquer visitante na página /cadastro-clinica precisa ver).
CREATE POLICY "Planos: público vê ativos" ON public.planos_assinatura
    FOR SELECT USING (ativo = true);
CREATE POLICY "Planos: super_admin gerencia" ON public.planos_assinatura
    FOR ALL TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- ---------- assinaturas_clinicas ----------
-- Admin da clínica e super_admin podem ver. INSERT acontece via RPC SECURITY DEFINER.
CREATE POLICY "Assinaturas: super_admin tudo" ON public.assinaturas_clinicas
    FOR ALL TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());
CREATE POLICY "Assinaturas: admin da clínica vê" ON public.assinaturas_clinicas
    FOR SELECT TO authenticated USING (public.is_clinic_admin(clinica_id));

-- ---------- categorias / servicos / pacotes / promocoes (público pra leitura) ----------
CREATE POLICY "Categorias: público" ON public.categorias FOR SELECT USING (true);
CREATE POLICY "Categorias: admin da clínica gerencia" ON public.categorias
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE POLICY "Servicos: público" ON public.servicos FOR SELECT USING (true);
CREATE POLICY "Servicos: admin da clínica gerencia" ON public.servicos
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE POLICY "Pacotes: público" ON public.pacotes_templates FOR SELECT USING (true);
CREATE POLICY "Pacotes: admin da clínica gerencia" ON public.pacotes_templates
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE POLICY "Pacote_servicos: público" ON public.pacote_servicos FOR SELECT USING (true);
CREATE POLICY "Pacote_servicos: admin gerencia" ON public.pacote_servicos
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.pacotes_templates p
        WHERE p.id = pacote_servicos.pacote_id
          AND (public.is_clinic_admin(p.clinica_id) OR public.is_super_admin())
    ));

CREATE POLICY "Promocoes: público ativas" ON public.promocoes FOR SELECT USING (ativo = true);
CREATE POLICY "Promocoes: admin da clínica gerencia" ON public.promocoes
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- pacotes_contratados ----------
CREATE POLICY "Pcontr: cliente vê os seus" ON public.pacotes_contratados
    FOR SELECT TO authenticated USING (auth.uid() = cliente_id);
CREATE POLICY "Pcontr: membro da clínica vê" ON public.pacotes_contratados
    FOR SELECT TO authenticated USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Pcontr: cliente contrata" ON public.pacotes_contratados
    FOR INSERT WITH CHECK (auth.uid() = cliente_id);
CREATE POLICY "Pcontr: admin/cliente atualiza" ON public.pacotes_contratados
    FOR UPDATE USING (auth.uid() = cliente_id OR public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- agendamentos ----------
CREATE POLICY "Ag: cliente vê os seus" ON public.agendamentos
    FOR SELECT TO authenticated USING (auth.uid() = cliente_id);
CREATE POLICY "Ag: profissional vê os seus" ON public.agendamentos
    FOR SELECT TO authenticated USING (auth.uid() = profissional_id);
CREATE POLICY "Ag: membro da clínica vê" ON public.agendamentos
    FOR SELECT TO authenticated USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Ag: cliente cria os seus" ON public.agendamentos
    FOR INSERT WITH CHECK (auth.uid() = cliente_id);
CREATE POLICY "Ag: admin/profissional da clínica cria" ON public.agendamentos
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Ag: dono/clínica atualiza" ON public.agendamentos
    FOR UPDATE TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ---------- avaliacoes ----------
CREATE POLICY "Av: público lê" ON public.avaliacoes FOR SELECT USING (true);
CREATE POLICY "Av: cliente cria" ON public.avaliacoes
    FOR INSERT WITH CHECK (auth.uid() = cliente_id);
CREATE POLICY "Av: cliente atualiza" ON public.avaliacoes
    FOR UPDATE USING (auth.uid() = cliente_id);

-- ---------- profissional_servicos / pacotes ----------
CREATE POLICY "PS: público" ON public.profissional_servicos FOR SELECT USING (true);
CREATE POLICY "PS: admin gerencia" ON public.profissional_servicos
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.servicos s
        WHERE s.id = profissional_servicos.servico_id
          AND (public.is_clinic_admin(s.clinica_id) OR public.is_super_admin())
    ));
CREATE POLICY "PP: público" ON public.profissional_pacotes FOR SELECT USING (true);
CREATE POLICY "PP: admin gerencia" ON public.profissional_pacotes
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.pacotes_templates p
        WHERE p.id = profissional_pacotes.pacote_id
          AND (public.is_clinic_admin(p.clinica_id) OR public.is_super_admin())
    ));

-- ---------- horários (trabalho/almoço/clínica) ----------
CREATE POLICY "HTrab: público lê" ON public.horarios_trabalho_profissional FOR SELECT USING (true);
CREATE POLICY "HTrab: profissional/admin gerencia" ON public.horarios_trabalho_profissional
    FOR ALL TO authenticated
    USING (auth.uid() = profissional_id OR public.is_clinic_admin(clinica_id) OR public.is_super_admin());
CREATE POLICY "HAlmoco: público lê" ON public.horarios_almoco_profissional FOR SELECT USING (true);
CREATE POLICY "HAlmoco: profissional/admin gerencia" ON public.horarios_almoco_profissional
    FOR ALL TO authenticated
    USING (auth.uid() = profissional_id OR public.is_clinic_admin(clinica_id) OR public.is_super_admin());
CREATE POLICY "HClin: público lê" ON public.horarios_clinica FOR SELECT USING (true);
CREATE POLICY "HClin: admin gerencia" ON public.horarios_clinica
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- bloqueios_agenda ----------
CREATE POLICY "Bloq: público lê" ON public.bloqueios_agenda FOR SELECT USING (true);
CREATE POLICY "Bloq: profissional gerencia próprios" ON public.bloqueios_agenda
    FOR ALL TO authenticated
    USING (auth.uid() = profissional_id)
    WITH CHECK (auth.uid() = profissional_id);
CREATE POLICY "Bloq: admin da clínica gerencia" ON public.bloqueios_agenda
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- notificações ----------
CREATE POLICY "Notif: ver próprias" ON public.notificacoes
    FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Notif: atualizar próprias" ON public.notificacoes
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Notif: sistema insere" ON public.notificacoes
    FOR INSERT WITH CHECK (true);

-- ---------- configuracoes_clinica ----------
CREATE POLICY "Config: público lê" ON public.configuracoes_clinica FOR SELECT USING (true);
CREATE POLICY "Config: admin gerencia" ON public.configuracoes_clinica
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- logs_admin / dashboard_atividades ----------
CREATE POLICY "Logs: admin da clínica lê" ON public.logs_admin
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
CREATE POLICY "Logs: admin insere" ON public.logs_admin
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE POLICY "Dash: membro lê" ON public.dashboard_atividades
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Dash: membro gerencia" ON public.dashboard_atividades
    FOR ALL TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- Permissão granular do profissional (admin/super sempre true). Ver 0016.
CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas
        WHERE profissional_id = auth.uid()
          AND clinica_id = p_clinica
          AND ativo = true
          AND COALESCE((permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ---------- caixas / contas / vendas_produtos / produtos ----------
-- Caixa: ler = membro (mantém pagamento de atendimento); abrir/fechar/sangria = flag 'caixa'.
CREATE POLICY "Caixa: membro lê" ON public.caixas
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Caixa: permissao insere" ON public.caixas
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));
CREATE POLICY "Caixa: permissao atualiza" ON public.caixas
    FOR UPDATE TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'))
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));
CREATE POLICY "Caixa: permissao exclui" ON public.caixas
    FOR DELETE TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'));

CREATE POLICY "Conta: leitura" ON public.contas
    FOR SELECT TO authenticated
    USING (
        public.is_clinic_admin(clinica_id)
        OR public.is_super_admin()
        OR auth.uid() = profissional_id
        OR public.has_permissao(clinica_id, 'caixa')
    );
CREATE POLICY "Conta: gerencia" ON public.contas
    FOR ALL TO authenticated
    USING (public.has_permissao(clinica_id, 'caixa'))
    WITH CHECK (public.has_permissao(clinica_id, 'caixa'));

CREATE POLICY "Prod: público vê ativos" ON public.produtos FOR SELECT USING (ativo = true);
CREATE POLICY "Prod: admin gerencia" ON public.produtos
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE POLICY "Hist: membro lê" ON public.historico_estoque
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE POLICY "Venda: cliente vê suas" ON public.vendas_produtos
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());
CREATE POLICY "Venda: permissao insere" ON public.vendas_produtos
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'vender_produtos'));
CREATE POLICY "Venda: admin atualiza" ON public.vendas_produtos
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ============================================================================
-- 7. FUNÇÕES E TRIGGERS
-- ============================================================================

-- Notificação direcionada aos admins de UMA clínica específica.
CREATE OR REPLACE FUNCTION public.notificar_admins(
    p_clinica   UUID,
    p_titulo    TEXT,
    p_mensagem  TEXT,
    p_tipo      TEXT DEFAULT 'sistema',
    p_metadata  JSONB DEFAULT '{}'::jsonb
) RETURNS void AS $$
DECLARE
    v_admin_id UUID;
BEGIN
    FOR v_admin_id IN
        SELECT profissional_id FROM public.profissional_clinicas
        WHERE clinica_id = p_clinica AND papel = 'admin' AND ativo = true
    LOOP
        INSERT INTO public.notificacoes (user_id, titulo, mensagem, tipo, clinica_id, metadata)
        VALUES (v_admin_id, p_titulo, p_mensagem, p_tipo, p_clinica, p_metadata);
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Registra atividade no dashboard de UMA clínica.
CREATE OR REPLACE FUNCTION public.registrar_atividade_dashboard(
    p_clinica   UUID,
    p_tipo      TEXT,
    p_titulo    TEXT,
    p_descricao TEXT,
    p_metadata  JSONB DEFAULT NULL,
    p_user_id   UUID DEFAULT NULL
) RETURNS void AS $$
BEGIN
    INSERT INTO public.dashboard_atividades (clinica_id, tipo, titulo, descricao, metadata, user_id)
    VALUES (p_clinica, p_tipo, p_titulo, p_descricao, p_metadata, COALESCE(p_user_id, auth.uid()));
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'registrar_atividade_dashboard: %', SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- Auditoria de alterações → feed de atividades do admin (quem alterou o quê).
-- Defensivo: erro no log nunca quebra a operação. Só loga usuários autenticados.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_audit_entidade()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT;
    v_papel   TEXT;
    v_clinica UUID;
    v_label   TEXT;
    v_entname TEXT;
    v_row     JSONB;
    v_old     JSONB;
    v_new     JSONB;
    v_changes JSONB := '[]'::jsonb;
    v_key     TEXT;
    v_acao    TEXT;
BEGIN
    IF v_actor IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
    v_row := to_jsonb(COALESCE(NEW, OLD));

    v_clinica := NULLIF(v_row->>'clinica_id', '')::uuid;
    IF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_servicos' THEN
        SELECT clinica_id INTO v_clinica FROM public.servicos WHERE id = (v_row->>'servico_id')::uuid;
    ELSIF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_pacotes' THEN
        SELECT clinica_id INTO v_clinica FROM public.pacotes_templates WHERE id = (v_row->>'pacote_id')::uuid;
    END IF;
    IF v_clinica IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    CASE TG_TABLE_NAME
        WHEN 'servicos' THEN v_label := 'Serviço'; v_entname := v_row->>'nome';
        WHEN 'produtos' THEN v_label := 'Produto'; v_entname := v_row->>'nome';
        WHEN 'pacotes_templates' THEN v_label := 'Pacote'; v_entname := v_row->>'titulo';
        WHEN 'categorias' THEN v_label := 'Categoria'; v_entname := v_row->>'nome';
        WHEN 'promocoes' THEN v_label := 'Promoção'; v_entname := v_row->>'titulo';
        WHEN 'horarios_clinica' THEN v_label := 'Horário de funcionamento'; v_entname := NULL;
        WHEN 'bloqueios_agenda' THEN v_label := 'Bloqueio na agenda'; v_entname := v_row->>'motivo';
        WHEN 'configuracoes_clinica' THEN v_label := 'Configurações da clínica'; v_entname := NULL;
        WHEN 'profissional_servicos' THEN v_label := 'Vínculo de serviço'; v_entname := NULL;
        WHEN 'profissional_pacotes' THEN v_label := 'Vínculo de pacote'; v_entname := NULL;
        ELSE v_label := initcap(replace(TG_TABLE_NAME, '_', ' ')); v_entname := v_row->>'nome';
    END CASE;

    IF TG_OP = 'UPDATE' THEN
        v_old := to_jsonb(OLD);
        v_new := to_jsonb(NEW);
        FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
            IF v_key NOT IN ('atualizado_em', 'criado_em', 'id', 'endereco')
               AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
                v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
            END IF;
        END LOOP;
        IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;
        v_acao := 'atualizou';
    ELSIF TG_OP = 'INSERT' THEN
        v_acao := 'criou';
    ELSE
        v_acao := 'removeu';
    END IF;

    PERFORM public.registrar_atividade_dashboard(
        v_clinica, 'edicao',
        v_label || CASE WHEN COALESCE(v_entname, '') <> '' THEN ' — ' || v_entname ELSE '' END,
        COALESCE(v_nome, 'Usuário') || ' ' || v_acao || ' ' || lower(v_label)
            || CASE WHEN COALESCE(v_entname, '') <> '' THEN ' "' || v_entname || '"' ELSE '' END || '.',
        jsonb_build_object(
            'entidade', v_label,
            'operacao', CASE TG_OP WHEN 'INSERT' THEN 'Criação' WHEN 'UPDATE' THEN 'Edição' ELSE 'Remoção' END,
            'registro_id', v_row->>'id',
            'ator_nome', v_nome,
            'ator_papel', v_papel,
            'changes', v_changes
        ),
        v_actor
    );
    RETURN COALESCE(NEW, OLD);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_entidade(%): %', TG_TABLE_NAME, SQLERRM;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'servicos','produtos','pacotes_templates','categorias','promocoes',
        'horarios_clinica','bloqueios_agenda','configuracoes_clinica',
        'profissional_servicos','profissional_pacotes'
    ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%1$s ON public.%1$s;', t);
        EXECUTE format(
            'CREATE TRIGGER trg_audit_%1$s AFTER INSERT OR UPDATE OR DELETE ON public.%1$s '
            || 'FOR EACH ROW EXECUTE FUNCTION public.fn_audit_entidade();', t);
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.fn_audit_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT; v_papel TEXT;
    v_cliente TEXT; v_servico TEXT;
    v_titulo  TEXT; v_acao TEXT;
    v_changes JSONB := '[]'::jsonb;
BEGIN
    IF v_actor IS NULL THEN RETURN NEW; END IF;

    IF OLD.data_hora IS DISTINCT FROM NEW.data_hora THEN
        v_acao := 'remarcou'; v_titulo := 'Agendamento remarcado';
        v_changes := v_changes || jsonb_build_object('field', 'data_hora', 'old', OLD.data_hora, 'new', NEW.data_hora);
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('cancelado', 'concluido') THEN
        v_acao   := CASE NEW.status WHEN 'cancelado' THEN 'cancelou' ELSE 'concluiu' END;
        v_titulo := CASE NEW.status WHEN 'cancelado' THEN 'Agendamento cancelado' ELSE 'Agendamento concluído' END;
        v_changes := v_changes || jsonb_build_object('field', 'status', 'old', OLD.status, 'new', NEW.status);
    ELSE
        RETURN NEW;
    END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;
    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'mudanca_status', v_titulo,
        COALESCE(v_nome, 'Usuário') || ' ' || v_acao || ' o agendamento de '
            || COALESCE(v_servico, 'serviço') || ' (' || COALESCE(v_cliente, 'cliente') || ').',
        jsonb_build_object(
            'entidade', 'Agendamento', 'ator_nome', v_nome, 'ator_papel', v_papel,
            'cliente', v_cliente, 'procedimento', v_servico, 'agendamento_id', NEW.id,
            'data_hora', NEW.data_hora, 'changes', v_changes
        ),
        v_actor
    );
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_agendamento: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_audit_agendamento ON public.agendamentos;
CREATE TRIGGER trg_audit_agendamento
AFTER UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_agendamento();

CREATE OR REPLACE FUNCTION public.fn_audit_perfil()
RETURNS TRIGGER AS $$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT; v_papel TEXT;
    v_old     JSONB; v_new JSONB; v_changes JSONB := '[]'::jsonb; v_key TEXT;
    v_cli     RECORD;
BEGIN
    IF v_actor IS NULL THEN RETURN NEW; END IF;
    IF NEW.tipo NOT IN ('profissional', 'admin', 'parceiro') THEN RETURN NEW; END IF;

    v_old := to_jsonb(OLD); v_new := to_jsonb(NEW);
    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
        IF v_key NOT IN ('ultimo_login', 'criado_em', 'id')
           AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
            v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
        END IF;
    END LOOP;
    IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    FOR v_cli IN
        SELECT clinica_id FROM public.profissional_clinicas WHERE profissional_id = NEW.id AND ativo = true
    LOOP
        PERFORM public.registrar_atividade_dashboard(
            v_cli.clinica_id, 'profissional',
            'Profissional — ' || COALESCE(NEW.nome_completo, ''),
            COALESCE(v_nome, 'Usuário') || ' atualizou o profissional "' || COALESCE(NEW.nome_completo, '') || '".',
            jsonb_build_object(
                'entidade', 'Profissional', 'ator_nome', v_nome, 'ator_papel', v_papel,
                'registro_id', NEW.id, 'changes', v_changes
            ),
            v_actor
        );
    END LOOP;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_perfil: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_audit_perfil ON public.perfis;
CREATE TRIGGER trg_audit_perfil
AFTER UPDATE ON public.perfis
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_perfil();

-- Verifica conflito de horário do profissional. INTENCIONALMENTE não filtra
-- por `clinica_id`: um mesmo profissional NÃO pode estar em dois agendamentos
-- sobrepostos, ainda que sejam em clínicas diferentes (regra do produto).
CREATE OR REPLACE FUNCTION public.verificar_disponibilidade_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_dur INT;
    v_fim TIMESTAMPTZ;
    v_conf INT;
BEGIN
    IF NEW.status IN ('cancelado','ausente') THEN
        RETURN NEW;
    END IF;
    SELECT duracao_minutos INTO v_dur FROM public.servicos WHERE id = NEW.servico_id;
    IF v_dur IS NULL THEN v_dur := 60; END IF;
    v_fim := NEW.data_hora + (v_dur || ' minutes')::interval;

    SELECT COUNT(*) INTO v_conf
    FROM public.agendamentos a
    JOIN public.servicos s ON a.servico_id = s.id
    WHERE a.profissional_id = NEW.profissional_id
      AND a.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND a.status NOT IN ('cancelado','ausente')
      AND a.data_hora < v_fim
      AND (a.data_hora + (COALESCE(s.duracao_minutos, 60) || ' minutes')::interval) > NEW.data_hora;

    IF v_conf > 0 THEN
        RAISE EXCEPTION 'Horário indisponível: este profissional já tem outro atendimento sobreposto (mesmo em clínica diferente).';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_check_disponibilidade ON public.agendamentos;
CREATE TRIGGER trg_check_disponibilidade
BEFORE INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.verificar_disponibilidade_agendamento();

-- Rejeita agendamento que cai no intervalo de almoço do profissional (na clínica
-- e dia da semana correspondentes). Converte para o fuso da clínica antes de
-- comparar com o TIME local do almoço. Ver database/migration_almoco_agendamento.sql.
CREATE OR REPLACE FUNCTION public.verificar_almoco_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_dur     INT;
    v_tz      TEXT := 'America/Sao_Paulo';
    v_local   TIMESTAMP;
    v_dow     INT;
    v_ini_t   TIME;
    v_fim_t   TIME;
    v_lunch   RECORD;
BEGIN
    IF NEW.status IN ('cancelado','ausente') THEN
        RETURN NEW;
    END IF;

    SELECT duracao_minutos INTO v_dur FROM public.servicos WHERE id = NEW.servico_id;
    IF v_dur IS NULL THEN v_dur := 60; END IF;

    v_local := NEW.data_hora AT TIME ZONE v_tz;
    v_dow   := EXTRACT(DOW FROM v_local)::INT;
    v_ini_t := v_local::time;
    v_fim_t := (v_local + (v_dur || ' minutes')::interval)::time;

    SELECT hora_inicio, hora_fim
      INTO v_lunch
      FROM public.horarios_almoco_profissional
     WHERE profissional_id = NEW.profissional_id
       AND clinica_id      = NEW.clinica_id
       AND dia_semana      = v_dow
       AND ativo           = true
     LIMIT 1;

    IF FOUND
       AND v_lunch.hora_inicio IS NOT NULL
       AND v_lunch.hora_fim   IS NOT NULL
       AND v_lunch.hora_fim > v_lunch.hora_inicio
    THEN
        IF v_ini_t < v_lunch.hora_fim AND v_fim_t > v_lunch.hora_inicio THEN
            RAISE EXCEPTION 'Horário indisponível: este horário cai no intervalo de almoço do profissional.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_check_almoco ON public.agendamentos;
CREATE TRIGGER trg_check_almoco
BEFORE INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.verificar_almoco_agendamento();

-- Recalcula a comissão do profissional quando o valor_total muda.
CREATE OR REPLACE FUNCTION public.fn_recalcular_comissao_agendamento()
RETURNS TRIGGER AS $$
DECLARE v_pct DECIMAL(5,2);
BEGIN
    IF NEW.status = 'cancelado' OR NEW.valor_total IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT'
       OR (TG_OP = 'UPDATE' AND (
              COALESCE(OLD.valor_total, -1) IS DISTINCT FROM COALESCE(NEW.valor_total, -1)
              OR (NEW.pago = true AND COALESCE(OLD.pago, false) = false)
              OR (NEW.status = 'concluido' AND COALESCE(OLD.status, '') <> 'concluido')
          )) THEN
        SELECT comissao_agendamentos_percentual INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;
        NEW.valor_comissao := ROUND((NEW.valor_total * COALESCE(v_pct, 0) / 100)::numeric, 2);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_recalcular_comissao ON public.agendamentos;
CREATE TRIGGER trg_recalcular_comissao
BEFORE INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_recalcular_comissao_agendamento();

-- Sinal pago online (pago=false): lança o valor do sinal em `contas` como
-- receita ONLINE (caixa_id = NULL).
CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
              AND (metadata->>'fase') = 'sinal'
        ) THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NULL,
            'Sinal: ' || COALESCE(v_servico, 'Serviço'),
            'Sinal pago online — Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_pago, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'sinal')
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_sinal_online ON public.agendamentos;
CREATE TRIGGER trg_sinal_online
AFTER UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_sinal_online();

-- Quando um agendamento vira pago/concluído, espelha em `contas` (mantém a
-- mesma `clinica_id`). Lança apenas o RESTANTE ainda não lançado (valor_total −
-- já lançado), de modo que um sinal pago online não seja contado em dobro.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente   TEXT;
    v_servico   TEXT;
    v_ja        NUMERIC;
    v_restante  NUMERIC;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        SELECT COALESCE(SUM(valor), 0) INTO v_ja
        FROM public.contas
        WHERE categoria = 'procedimento'
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento — Cliente: ' || COALESCE(v_cliente, 'N/A')
                || CASE WHEN v_ja > 0 THEN ' (restante após sinal)' ELSE '' END,
            v_restante, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || v_restante || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', v_restante),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_venda_agendamento_financeiro ON public.agendamentos;
CREATE TRIGGER trg_venda_agendamento_financeiro
AFTER UPDATE ON public.agendamentos
FOR EACH ROW
WHEN (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
EXECUTE FUNCTION public.fn_processar_venda_agendamento();

-- Venda de produto: atualiza estoque, cria histórico e registra em `contas`,
-- tudo na mesma clinica_id.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_produto TEXT;
    v_estoque INT;
    v_minimo INT;
    v_pct DECIMAL;
    v_com DECIMAL;
    v_net DECIMAL;
BEGIN
    SELECT nome, estoque_atual, estoque_minimo, comissao_percentual
        INTO v_produto, v_estoque, v_minimo, v_pct
    FROM public.produtos WHERE id = NEW.produto_id;

    IF NEW.profissional_id IS NOT NULL THEN
        v_com := (NEW.valor_total * COALESCE(v_pct, 0)) / 100;
        v_net := NEW.valor_total - v_com;
    ELSE
        v_com := 0; v_net := NEW.valor_total;
    END IF;

    UPDATE public.vendas_produtos
        SET valor_comissao_bruta = v_com, valor_comissao_liquida = v_net
        WHERE id = NEW.id;

    UPDATE public.produtos
        SET estoque_atual = COALESCE(estoque_atual, 0) - NEW.quantidade
        WHERE id = NEW.produto_id;

    INSERT INTO public.historico_estoque (
        produto_id, clinica_id, tipo_movimentacao, quantidade, motivo, criado_por
    ) VALUES (
        NEW.produto_id, NEW.clinica_id, 'saida', NEW.quantidade,
        'Venda direta (Ref: ' || NEW.id || ')', NEW.profissional_id
    );

    INSERT INTO public.contas (
        clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
        categoria, forma_pagamento, cliente_id, profissional_id,
        data_vencimento, data_pagamento, caixa_id, metadata
    ) VALUES (
        NEW.clinica_id,
        'Venda: ' || COALESCE(v_produto, 'Produto'),
        'Venda de ' || NEW.quantidade || ' unid. (comissão ' || COALESCE(v_pct, 0) || '%)',
        NEW.valor_total, 'receber', 'pago', 'venda_produto',
        NEW.forma_pagamento, NEW.cliente_id, NEW.profissional_id,
        CURRENT_DATE, now(), NEW.caixa_id,
        jsonb_build_object('venda_id', NEW.id, 'tipo', 'venda_produto', 'produto_id', NEW.produto_id)
    );

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'venda', 'Venda',
        'Produto ' || COALESCE(v_produto, 'Indefinido') || ' vendido por R$ ' || NEW.valor_total,
        jsonb_build_object('venda_id', NEW.id, 'produto', v_produto)
    );

    IF (v_estoque - NEW.quantidade <= v_minimo) THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Estoque baixo!',
            'O produto ' || v_produto || ' atingiu estoque crítico (' ||
            (v_estoque - NEW.quantidade) || ' un).',
            'estoque_baixo'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_venda_produto_processamento ON public.vendas_produtos;
CREATE TRIGGER trg_venda_produto_processamento
AFTER INSERT ON public.vendas_produtos
FOR EACH ROW EXECUTE FUNCTION public.fn_processar_venda_produto();

-- Decrementa sessão de pacote quando agendamento é concluído + credita a
-- comissão proporcional da sessão ao profissional que atendeu.
CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF (OLD.status != 'concluido' AND NEW.status = 'concluido' AND NEW.pacote_contratado_id IS NOT NULL) THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa). O % vem do
        -- PROFISSIONAL que realizou a sessão (ver 0018), não do pacote.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;

        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND((v_valor / v_total) * v_pct / 100, 2)
            WHERE id = NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_atualizar_pacote ON public.agendamentos;
CREATE TRIGGER trg_atualizar_pacote
AFTER UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_atualizar_sessao_pacote();

-- Pagamento de pacote → lança UMA entrada no caixa e marca sessões como pagas.
CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
BEGIN
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.contas
        WHERE categoria = 'pacote'
          AND (metadata->>'pacote_contratado_id') = NEW.id::text
    ) THEN
        RETURN NEW;
    END IF;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    INSERT INTO public.contas (
        clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
        forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
        cliente_id, profissional_id, metadata
    ) VALUES (
        NEW.clinica_id, NEW.caixa_id,
        'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
        'Pagamento de pacote — Cliente: ' || COALESCE(v_cliente, 'N/A') ||
            CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
        NEW.valor_pago, 'receber', 'pacote',
        COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
        COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
        NEW.cliente_id, NEW.profissional_id,
        jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
    );

    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
        'R$ ' || NEW.valor_pago || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_titulo, 'Pacote') || ')',
        jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', NEW.valor_pago),
        NEW.profissional_id
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_pagamento_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_pagamento_pacote
AFTER UPDATE ON public.pacotes_contratados
FOR EACH ROW
WHEN (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
EXECUTE FUNCTION public.fn_processar_pagamento_pacote();

-- Novas sessões herdam o "pago" de um contrato de pacote já pago.
CREATE OR REPLACE FUNCTION public.fn_agendamento_herda_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_pago BOOLEAN;
BEGIN
    IF NEW.pacote_contratado_id IS NOT NULL AND (NEW.pago = false OR NEW.pago IS NULL) THEN
        SELECT pago INTO v_pago FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF v_pago THEN
            NEW.pago := true;
            NEW.data_pagamento := COALESCE(NEW.data_pagamento, now());
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_ag_herda_pag_pacote ON public.agendamentos;
CREATE TRIGGER trg_ag_herda_pag_pacote
BEFORE INSERT ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_agendamento_herda_pagamento_pacote();

-- Cria perfil automaticamente quando um usuário é criado via Auth (signup
-- normal: cliente). Outros papéis vêm via RPC do super-admin.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    DELETE FROM public.perfis WHERE email = NEW.email AND id <> NEW.id;
    INSERT INTO public.perfis (id, nome_completo, email, tipo, avatar_url, telefone, cargo, ativo)
    VALUES (
        NEW.id,
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name',
                              NEW.raw_user_meta_data->>'nome_completo', 'Usuário Novo')), ''),
        NEW.email,
        COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data->>'tipo'), ''), 'cliente'),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'telefone',
                              NEW.raw_user_meta_data->>'phone', NEW.phone, '')), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'cargo'), ''),
        true
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Atualiza ultimo_login (chamado pelo app no signin).
CREATE OR REPLACE FUNCTION public.atualizar_ultimo_login(p_user_id UUID)
RETURNS void AS $$
BEGIN
    UPDATE public.perfis
    SET ultimo_login = now(), ativo = true
    WHERE id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- 8. RPC: GESTÃO DE USUÁRIOS PELO SUPER-ADMIN OU ADMIN DE CLÍNICA
-- ============================================================================

-- Cria usuário de Auth + perfil. Caller: super_admin ou admin da clínica
-- (passar p_clinica). Para clientes (sem clínica), passe p_clinica = NULL.
CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
BEGIN
    -- Autorização: super_admin OU admin daquela clínica
    IF NOT public.is_super_admin() AND (p_clinica IS NULL OR NOT public.is_clinic_admin(p_clinica)) THEN
        RAISE EXCEPTION 'Sem permissão para cadastrar usuário nesta clínica.';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
        RAISE EXCEPTION 'E-mail % já cadastrado.', p_email;
    END IF;

    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_email,
        crypt(p_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url, 'tipo', p_tipo),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        format('{"sub":"%s","email":"%s"}', v_user_id::text, p_email)::jsonb,
        'email', now(), now(), now(), p_email
    );

    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, p_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        p_comissao_produtos_percentual, p_comissao_agendamentos_percentual,
        NULLIF(BTRIM(p_avatar_url), ''), p_observacoes, p_ativo, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        comissao_produtos_percentual = COALESCE(EXCLUDED.comissao_produtos_percentual, public.perfis.comissao_produtos_percentual),
        comissao_agendamentos_percentual = COALESCE(EXCLUDED.comissao_agendamentos_percentual, public.perfis.comissao_agendamentos_percentual),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        ativo = COALESCE(EXCLUDED.ativo, public.perfis.ativo);

    -- Vincular à clínica se aplicável (profissional/admin/parceiro)
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional','admin') THEN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
        VALUES (v_user_id, p_clinica, p_papel)
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 8b. RPC: auto-cadastro de clínica (dono + clínica + assinatura em trial)
-- ----------------------------------------------------------------------------
-- Chamado pelo fluxo público /cadastro-clinica. Cria atomicamente:
--   1. auth.users + perfis (tipo='admin')
--   2. clinicas (ativo=true)
--   3. profissional_clinicas (papel='admin')
--   4. configuracoes_clinica (linha padrão)
--   5. assinaturas_clinicas (status='trial', trial_ate=now+N dias)
--
-- Retorna o ID do user criado. O FE faz login normal em seguida.

CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 14
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION 'Senha precisa ter ao menos 6 caracteres.';
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION 'Slug da clínica obrigatório.';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_owner_email) THEN
        RAISE EXCEPTION 'E-mail % já cadastrado.', p_owner_email;
    END IF;
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION 'Slug % já está em uso. Escolha outro.', p_clinica_slug;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION 'Plano selecionado inválido.';
    END IF;

    -- 1. Cria auth.user
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_owner_email,
        crypt(p_owner_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        format('{"sub":"%s","email":"%s"}', v_user_id::text, p_owner_email)::jsonb,
        'email', now(), now(), now(), p_owner_email
    );

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, p_owner_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    v_trial_ate := now() + (p_trial_dias || ' days')::interval;
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO anon, authenticated;

-- ============================================================================
-- 9. RPC AUXILIAR: ocupação da clínica (para o calendário)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_clinic_occupied_slots(
    p_clinica       UUID,
    p_start_time    TIMESTAMPTZ,
    p_end_time      TIMESTAMPTZ
) RETURNS TABLE (data_hora TIMESTAMPTZ, duracao_minutos INT)
SECURITY DEFINER SET search_path = public AS $$
BEGIN
    RETURN QUERY
    SELECT a.data_hora, s.duracao_minutos
    FROM public.agendamentos a
    JOIN public.servicos s ON a.servico_id = s.id
    WHERE a.clinica_id = p_clinica
      AND a.data_hora >= p_start_time
      AND a.data_hora <= p_end_time
      AND a.status NOT IN ('cancelado','ausente');
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.get_clinic_occupied_slots(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, anon;

-- Retorna os slots ocupados de UM profissional num intervalo, cruzando TODAS
-- as clínicas em que ele atende. Roda como SECURITY DEFINER para que qualquer
-- cliente possa consultar disponibilidade sem precisar enxergar agendamentos
-- de outros clientes via RLS.
CREATE OR REPLACE FUNCTION public.get_professional_occupied_slots(
    p_profissional UUID,
    p_start_time   TIMESTAMPTZ,
    p_end_time     TIMESTAMPTZ
) RETURNS TABLE (data_hora TIMESTAMPTZ, duracao_minutos INT)
SECURITY DEFINER SET search_path = public AS $$
BEGIN
    RETURN QUERY
    SELECT a.data_hora, COALESCE(s.duracao_minutos, 60)::INT
    FROM public.agendamentos a
    JOIN public.servicos s ON a.servico_id = s.id
    WHERE a.profissional_id = p_profissional
      AND a.data_hora >= p_start_time
      AND a.data_hora <= p_end_time
      AND a.status NOT IN ('cancelado','ausente');
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.get_professional_occupied_slots(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, anon;

-- Avaliações de uma clínica com nome/avatar do cliente (vitrine pública).
-- SECURITY DEFINER porque perfis de clientes não são públicos via RLS.
CREATE OR REPLACE FUNCTION public.get_clinic_reviews(
    p_clinica UUID,
    p_limit   INT DEFAULT 50
) RETURNS TABLE (
    id               UUID,
    nota             INT,
    comentario       TEXT,
    tags             JSONB,
    criado_em        TIMESTAMPTZ,
    cliente_nome     TEXT,
    cliente_avatar   TEXT,
    servico_nome     TEXT,
    profissional_nome TEXT
) SECURITY DEFINER SET search_path = public AS $$
    SELECT
        a.id, a.nota, a.comentario, a.tags, a.criado_em,
        c.nome_completo, c.avatar_url,
        s.nome, p.nome_completo
    FROM public.avaliacoes a
    LEFT JOIN public.perfis       c  ON c.id  = a.cliente_id
    LEFT JOIN public.agendamentos ag ON ag.id = a.agendamento_id
    LEFT JOIN public.servicos     s  ON s.id  = ag.servico_id
    LEFT JOIN public.perfis       p  ON p.id  = a.profissional_id
    WHERE a.clinica_id = p_clinica
    ORDER BY a.criado_em DESC
    LIMIT GREATEST(p_limit, 0);
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_clinic_reviews(UUID, INT) TO anon, authenticated;

-- Profissionais ativos (papel 'profissional') de uma clínica.
-- SECURITY DEFINER porque profissional_clinicas não é público via RLS.
CREATE OR REPLACE FUNCTION public.get_clinic_professionals(
    p_clinica UUID
) RETURNS TABLE (
    id          UUID,
    nome        TEXT,
    avatar_url  TEXT,
    cargo       TEXT
) SECURITY DEFINER SET search_path = public AS $$
    SELECT p.id, p.nome_completo, p.avatar_url, p.cargo
    FROM public.profissional_clinicas pc
    JOIN public.perfis p ON p.id = pc.profissional_id
    WHERE pc.clinica_id = p_clinica
      AND pc.ativo = true
      AND pc.papel = 'profissional'
      AND p.ativo = true
    ORDER BY p.nome_completo;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_clinic_professionals(UUID) TO anon, authenticated;

-- Permite ao ADMIN da clínica gravar endereço/cidade/uf em `clinicas`
-- (escrita restrita a super_admin via RLS). Mantém a lista de clínicas em
-- sincronia com o endereço configurado nas Configurações do admin.
CREATE OR REPLACE FUNCTION public.update_clinic_address(
    p_clinica  UUID,
    p_endereco TEXT,
    p_cidade   TEXT,
    p_uf       TEXT
) RETURNS void SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para atualizar o endereço desta clínica.';
    END IF;
    UPDATE public.clinicas
    SET endereco      = NULLIF(BTRIM(COALESCE(p_endereco, '')), ''),
        cidade        = NULLIF(BTRIM(COALESCE(p_cidade, '')), ''),
        uf            = NULLIF(UPPER(BTRIM(COALESCE(p_uf, ''))), ''),
        atualizado_em = now()
    WHERE id = p_clinica;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.update_clinic_address(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- ============================================================================
-- 10. STORAGE BUCKETS
-- ============================================================================

INSERT INTO storage.buckets (id, name, public) VALUES
    ('perfis',      'perfis',      true),
    ('servicos',    'servicos',    true),
    ('produtos',    'produtos',    true),
    ('promocoes',   'promocoes',   true),
    ('avaliacoes',  'avaliacoes',  true),
    ('clinicas',    'clinicas',    true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Storage: leitura pública" ON storage.objects;
CREATE POLICY "Storage: leitura pública" ON storage.objects
    FOR SELECT
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas'));

DROP POLICY IF EXISTS "Storage: upload autenticado" ON storage.objects;
CREATE POLICY "Storage: upload autenticado" ON storage.objects
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Storage: update autenticado" ON storage.objects;
CREATE POLICY "Storage: update autenticado" ON storage.objects
    FOR UPDATE WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Storage: delete autenticado" ON storage.objects;
CREATE POLICY "Storage: delete autenticado" ON storage.objects
    FOR DELETE USING (auth.role() = 'authenticated');

-- ============================================================================
-- 11. SEED MÍNIMO (somente planos — SEM clínicas demo)
-- ----------------------------------------------------------------------------
-- Banco inicia LIMPO: nenhuma clínica/cliente de exemplo. Após executar:
--   1. Faça signup do email do super_admin pelo app (ou via auth UI).
--   2. Rode manualmente: UPDATE public.perfis SET tipo='super_admin' WHERE email='<seu>';
--   3. Crie sua clínica pelo cadastro (/cadastro-clinica) ou em /super/clinicas.
-- ============================================================================

-- Planos de assinatura
INSERT INTO public.planos_assinatura (id, nome, descricao, preco_mensal, preco_original, max_profissionais, max_admins, recursos, ordem, ativo) VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Starter',     'Pra clínicas pequenas começando.',          19.99, 34.99,  3, 1,
        '["3 profissionais", "1 administrador", "Agendamento online", "Lembretes no WhatsApp"]'::jsonb, 1, true),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Pro',         'Pra clínicas em crescimento.',              39.99, 64.99, 10, 3,
        '["10 profissionais", "3 administradores", "Tudo do Starter", "Pacotes e produtos", "Relatórios avançados"]'::jsonb, 2, true),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Empresarial', 'Sem limites — pra redes e franquias.',      49.99, 94.99, 20, 5,
        '["20 profissionais", "5 administradores", "Acesso a todos os recursos", "NF-e", "Integração WhatsApp", "Relatórios completos"]'::jsonb, 3, true)
ON CONFLICT (id) DO NOTHING;

-- (Sem clínicas/configurações/horários/categorias de exemplo: o banco começa
--  vazio e você cria sua própria clínica pelo cadastro.)

-- ============================================================================
-- 12. GRANTS
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.clinicas TO anon, authenticated;
GRANT SELECT ON public.perfis TO anon, authenticated;
GRANT UPDATE, INSERT ON public.perfis TO authenticated;
GRANT ALL ON public.contas, public.caixas, public.dashboard_atividades,
              public.vendas_produtos, public.historico_estoque, public.produtos
       TO authenticated, service_role;

-- ============================================================================
-- 13. LEMBRETES AUTOMÁTICOS VIA WHATSAPP
-- Configuração por clínica + log de envios. Envio feito pela Edge Function
-- `send-whatsapp-reminders` (cron). Ver database/migration_lembretes_whatsapp.sql.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lembretes_config (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id          UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo               BOOLEAN NOT NULL DEFAULT false,
    antecedencia_horas  INT NOT NULL DEFAULT 24 CHECK (antecedencia_horas BETWEEN 1 AND 168),
    template_mensagem   TEXT NOT NULL DEFAULT
        'Olá {{cliente}}! 👋 Passando para lembrar do seu agendamento na {{clinica}}: {{servico}} com {{profissional}} em {{data}} às {{hora}}. Qualquer coisa, é só responder. Até lá! 😊',
    criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lembretes_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id  UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    telefone        TEXT,
    mensagem        TEXT,
    status          TEXT NOT NULL DEFAULT 'simulado'
                    CHECK (status IN ('simulado','enviado','falha','sem_telefone')),
    provider        TEXT NOT NULL DEFAULT 'simulado',
    erro            TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (agendamento_id)
);
CREATE INDEX IF NOT EXISTS idx_lembretes_log_clinica
    ON public.lembretes_log(clinica_id, criado_em DESC);

ALTER TABLE public.lembretes_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lembretes_log    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lembretes_config: admin gerencia" ON public.lembretes_config;
CREATE POLICY "Lembretes_config: admin gerencia" ON public.lembretes_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Lembretes_log: membro lê" ON public.lembretes_log;
CREATE POLICY "Lembretes_log: membro lê" ON public.lembretes_log
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ---------- Confirmação/cancelamento por link do lembrete ----------
-- Token público por agendamento + RPCs para a página pública (cliente sem login).
-- Ver database/migration_lembretes_confirmacao.sql.
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS acao_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS idx_agendamentos_acao_token
    ON public.agendamentos(acao_token);

CREATE OR REPLACE FUNCTION public.agendamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v JSONB;
BEGIN
    SELECT jsonb_build_object(
        'cliente_nome',      c.nome_completo,
        'servico_nome',      s.nome,
        'profissional_nome', p.nome_completo,
        'data_hora',         a.data_hora,
        'status',            a.status,
        'clinica_nome',      cl.nome_comercial,
        'clinica_whatsapp',  COALESCE(cfg.whatsapp, cl.whatsapp)
    )
    INTO v
    FROM public.agendamentos a
    JOIN public.perfis c        ON c.id = a.cliente_id
    LEFT JOIN public.servicos s ON s.id = a.servico_id
    LEFT JOIN public.perfis p   ON p.id = a.profissional_id
    JOIN public.clinicas cl     ON cl.id = a.clinica_id
    LEFT JOIN public.configuracoes_clinica cfg ON cfg.clinica_id = a.clinica_id
    WHERE a.acao_token = p_token;

    IF v IS NULL THEN
        RETURN jsonb_build_object('erro', 'nao_encontrado');
    END IF;
    RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    a RECORD;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF p_acao = 'confirmar' THEN
        IF a.status NOT IN ('pendente', 'confirmado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'confirmado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'confirmado');

    ELSIF p_acao = 'cancelar' THEN
        IF a.status IN ('concluido', 'cancelado') THEN
            RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', a.status);
        END IF;
        UPDATE public.agendamentos SET status = 'cancelado' WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado');

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.agendamento_por_token(UUID)        TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated;

-- ============================================================================
-- MODELOS DE FICHA personalizáveis por clínica (schema em JSONB).
-- A clínica cria/edita modelos (admin + profissional). Ver database/migration_modelos_ficha.sql.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.modelos_ficha (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id    UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome          TEXT NOT NULL,
    descricao     TEXT,
    schema        JSONB NOT NULL DEFAULT '{}'::jsonb,
    ativo         BOOLEAN NOT NULL DEFAULT true,
    ordem         INTEGER NOT NULL DEFAULT 0,
    criado_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL DEFAULT auth.uid(),
    compartilhado BOOLEAN NOT NULL DEFAULT true,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_modelos_ficha_clinica
    ON public.modelos_ficha(clinica_id, ordem) WHERE ativo;

CREATE OR REPLACE FUNCTION public.modelos_ficha_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_modelos_ficha_touch ON public.modelos_ficha;
CREATE TRIGGER trg_modelos_ficha_touch
    BEFORE UPDATE ON public.modelos_ficha
    FOR EACH ROW EXECUTE FUNCTION public.modelos_ficha_touch();

ALTER TABLE public.modelos_ficha ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Modelos: ver" ON public.modelos_ficha;
CREATE POLICY "Modelos: ver" ON public.modelos_ficha
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_clinic_member(clinica_id) AND (compartilhado OR criado_por = auth.uid()))
    );

DROP POLICY IF EXISTS "Modelos: criar" ON public.modelos_ficha;
CREATE POLICY "Modelos: criar" ON public.modelos_ficha
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "Modelos: atualizar" ON public.modelos_ficha;
CREATE POLICY "Modelos: atualizar" ON public.modelos_ficha
    FOR UPDATE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid())
    WITH CHECK (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());

DROP POLICY IF EXISTS "Modelos: excluir" ON public.modelos_ficha;
CREATE POLICY "Modelos: excluir" ON public.modelos_ficha
    FOR DELETE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());

-- ============================================================================
-- PRONTUÁRIO / FICHA DE ANAMNESE — Fase 1
-- Versionada (N fichas por cliente). Respostas em 2 JSONB por papel:
-- respostas_cliente (auto-relato) e respostas_profissional (avaliação técnica).
-- Cliente vê/edita só a parte dele; equipe da clínica vê/edita tudo (trigger garante).
-- modelo_id/modelo_nome/schema_snapshot ligam a ficha ao modelo personalizável.
-- Ver database/migration_fichas_anamnese.sql e migration_modelos_ficha.sql.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.fichas_anamnese (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id             UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id             UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id        UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id         UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    modelo_id              UUID REFERENCES public.modelos_ficha(id) ON DELETE SET NULL,
    modelo_nome            TEXT,
    tipo                   TEXT NOT NULL DEFAULT 'facial',
    schema_versao          INTEGER NOT NULL DEFAULT 1,
    schema_snapshot        JSONB,
    respostas_cliente      JSONB NOT NULL DEFAULT '{}'::jsonb,
    respostas_profissional JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em              TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fichas_anamnese_cliente
    ON public.fichas_anamnese(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_fichas_anamnese_agendamento
    ON public.fichas_anamnese(agendamento_id);

CREATE OR REPLACE FUNCTION public.fichas_anamnese_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_fichas_anamnese_touch ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_touch
    BEFORE UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fichas_anamnese_touch();

CREATE OR REPLACE FUNCTION public.fichas_anamnese_guard()
RETURNS TRIGGER AS $$
DECLARE
    is_staff BOOLEAN;
BEGIN
    is_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    IF is_staff THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.respostas_profissional := '{}'::jsonb;
        NEW.profissional_id := NULL;
    ELSE
        NEW.respostas_profissional := OLD.respostas_profissional;
        NEW.profissional_id := OLD.profissional_id;
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.tipo := OLD.tipo;
        NEW.agendamento_id := OLD.agendamento_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_fichas_anamnese_guard ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_guard
    BEFORE INSERT OR UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fichas_anamnese_guard();

ALTER TABLE public.fichas_anamnese ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Fichas: ver" ON public.fichas_anamnese;
CREATE POLICY "Fichas: ver" ON public.fichas_anamnese
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: criar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: criar" ON public.fichas_anamnese
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: atualizar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: atualizar" ON public.fichas_anamnese
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id)
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);

DROP POLICY IF EXISTS "Fichas: excluir" ON public.fichas_anamnese;
CREATE POLICY "Fichas: excluir" ON public.fichas_anamnese
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ============================================================================
-- TERMO DE CONSENTIMENTO DIGITAL (Fase 3)
-- termos_modelo: modelos de termo por clínica (nome + texto).
-- termos_assinados: termo assinado (snapshot do texto + assinatura base64),
-- vinculado a um atendimento. IMUTÁVEL (sem UPDATE). Ver migration_termos_consentimento.sql.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.termos_modelo (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id    UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    nome          TEXT NOT NULL,
    descricao     TEXT,
    conteudo      TEXT NOT NULL DEFAULT '',
    ativo         BOOLEAN NOT NULL DEFAULT true,
    ordem         INTEGER NOT NULL DEFAULT 0,
    criado_por    UUID REFERENCES public.perfis(id) ON DELETE SET NULL DEFAULT auth.uid(),
    compartilhado BOOLEAN NOT NULL DEFAULT true,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_termos_modelo_clinica
    ON public.termos_modelo(clinica_id, ordem) WHERE ativo;

CREATE OR REPLACE FUNCTION public.termos_modelo_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_termos_modelo_touch ON public.termos_modelo;
CREATE TRIGGER trg_termos_modelo_touch
    BEFORE UPDATE ON public.termos_modelo
    FOR EACH ROW EXECUTE FUNCTION public.termos_modelo_touch();

ALTER TABLE public.termos_modelo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TermosModelo: ver" ON public.termos_modelo;
CREATE POLICY "TermosModelo: ver" ON public.termos_modelo
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_clinic_member(clinica_id) AND (compartilhado OR criado_por = auth.uid()))
    );
DROP POLICY IF EXISTS "TermosModelo: criar" ON public.termos_modelo;
CREATE POLICY "TermosModelo: criar" ON public.termos_modelo
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "TermosModelo: atualizar" ON public.termos_modelo;
CREATE POLICY "TermosModelo: atualizar" ON public.termos_modelo
    FOR UPDATE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid())
    WITH CHECK (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());
DROP POLICY IF EXISTS "TermosModelo: excluir" ON public.termos_modelo;
CREATE POLICY "TermosModelo: excluir" ON public.termos_modelo
    FOR DELETE TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR criado_por = auth.uid());

CREATE TABLE IF NOT EXISTS public.termos_assinados (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id         UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id     UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    modelo_id          UUID REFERENCES public.termos_modelo(id) ON DELETE SET NULL,
    titulo             TEXT NOT NULL,
    conteudo_snapshot  TEXT NOT NULL,
    assinante_nome     TEXT NOT NULL,
    assinatura_imagem  TEXT NOT NULL,
    assinado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_termos_assinados_cliente
    ON public.termos_assinados(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_termos_assinados_agendamento
    ON public.termos_assinados(agendamento_id);

ALTER TABLE public.termos_assinados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Termos: ver" ON public.termos_assinados;
CREATE POLICY "Termos: ver" ON public.termos_assinados
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "Termos: criar" ON public.termos_assinados;
CREATE POLICY "Termos: criar" ON public.termos_assinados
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
-- Sem policy de UPDATE: termo assinado é imutável.
DROP POLICY IF EXISTS "Termos: excluir" ON public.termos_assinados;
CREATE POLICY "Termos: excluir" ON public.termos_assinados
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ============================================================================
-- FOTOS ANTES/DEPOIS (Fase 2)
-- fotos_sessoes: álbum por sessão (cliente, opcionalmente vinculado a atendimento).
-- fotos_arquivos: N fotos marcadas antes/depois. Imagens no bucket PRIVADO
-- 'antes-depois' (exibidas via URL assinada); path {clinica_id}/{cliente_id}/{sessao_id}/...
-- Ver database/migration_fotos_antes_depois.sql.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.fotos_sessoes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id  UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    titulo          TEXT NOT NULL,
    descricao       TEXT,
    regiao          TEXT,
    data_sessao     DATE,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fotos_sessoes_cliente
    ON public.fotos_sessoes(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_fotos_sessoes_agendamento
    ON public.fotos_sessoes(agendamento_id);

CREATE OR REPLACE FUNCTION public.fotos_sessoes_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_fotos_sessoes_touch ON public.fotos_sessoes;
CREATE TRIGGER trg_fotos_sessoes_touch
    BEFORE UPDATE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.fotos_sessoes_touch();

ALTER TABLE public.fotos_sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "FotosSessoes: ver" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: ver" ON public.fotos_sessoes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "FotosSessoes: criar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: criar" ON public.fotos_sessoes
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "FotosSessoes: atualizar" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: atualizar" ON public.fotos_sessoes
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "FotosSessoes: excluir" ON public.fotos_sessoes;
CREATE POLICY "FotosSessoes: excluir" ON public.fotos_sessoes
    FOR DELETE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.fotos_arquivos (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sessao_id    UUID NOT NULL REFERENCES public.fotos_sessoes(id) ON DELETE CASCADE,
    momento      TEXT NOT NULL CHECK (momento IN ('antes', 'depois')),
    storage_path TEXT NOT NULL,
    legenda      TEXT,
    ordem        INTEGER NOT NULL DEFAULT 0,
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fotos_arquivos_sessao
    ON public.fotos_arquivos(sessao_id, momento, ordem);

ALTER TABLE public.fotos_arquivos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "FotosArquivos: ver" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: ver" ON public.fotos_arquivos
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin() OR auth.uid() = s.cliente_id)
    ));
DROP POLICY IF EXISTS "FotosArquivos: criar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: criar" ON public.fotos_arquivos
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));
DROP POLICY IF EXISTS "FotosArquivos: atualizar" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: atualizar" ON public.fotos_arquivos
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));
DROP POLICY IF EXISTS "FotosArquivos: excluir" ON public.fotos_arquivos;
CREATE POLICY "FotosArquivos: excluir" ON public.fotos_arquivos
    FOR DELETE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.fotos_sessoes s
        WHERE s.id = sessao_id
          AND (public.is_clinic_member(s.clinica_id) OR public.is_super_admin())
    ));

-- Bucket PRIVADO + policies (path: {clinica_id}/{cliente_id}/{sessao_id}/...)
INSERT INTO storage.buckets (id, name, public) VALUES ('antes-depois', 'antes-depois', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Fotos AD: ver" ON storage.objects;
CREATE POLICY "Fotos AD: ver" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'antes-depois'
        AND (
            public.is_clinic_member((storage.foldername(name))[1]::uuid)
            OR public.is_super_admin()
            OR auth.uid()::text = (storage.foldername(name))[2]
        )
    );
DROP POLICY IF EXISTS "Fotos AD: upload" ON storage.objects;
CREATE POLICY "Fotos AD: upload" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'antes-depois'
        AND (public.is_clinic_member((storage.foldername(name))[1]::uuid) OR public.is_super_admin())
    );
DROP POLICY IF EXISTS "Fotos AD: excluir" ON storage.objects;
CREATE POLICY "Fotos AD: excluir" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'antes-depois'
        AND (public.is_clinic_member((storage.foldername(name))[1]::uuid) OR public.is_super_admin())
    );

-- ============================================================================
-- NFS-e (emissão fiscal) configurável por clínica
-- nfse_config: config fiscal por clínica (dados não-secretos; token do provedor
--   fica nas secrets da Edge Function). nfse_notas: log das notas emitidas.
-- A emissão de fato é feita por Edge Function por provedor (pendente de deploy).
-- Ver database/migration_nfse.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nfse_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.nfse_config (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id            UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo                 BOOLEAN NOT NULL DEFAULT false,
    provedor              TEXT NOT NULL DEFAULT 'focus_nfe',
    ambiente              TEXT NOT NULL DEFAULT 'homologacao' CHECK (ambiente IN ('homologacao','producao')),
    razao_social          TEXT,
    cnpj                  TEXT,
    inscricao_municipal   TEXT,
    regime_tributario     TEXT,
    codigo_servico        TEXT,
    aliquota_iss          NUMERIC(5,2) NOT NULL DEFAULT 0,
    descricao_padrao      TEXT,
    criado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em         TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_nfse_config_touch ON public.nfse_config;
CREATE TRIGGER trg_nfse_config_touch
    BEFORE UPDATE ON public.nfse_config
    FOR EACH ROW EXECUTE FUNCTION public.nfse_touch();

ALTER TABLE public.nfse_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "NFSe_config: admin gerencia" ON public.nfse_config;
CREATE POLICY "NFSe_config: admin gerencia" ON public.nfse_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.nfse_notas (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id           UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id       UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    venda_produto_id     UUID REFERENCES public.vendas_produtos(id) ON DELETE SET NULL,
    cliente_id           UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    descricao            TEXT,
    valor                NUMERIC(10,2) NOT NULL DEFAULT 0,
    status               TEXT NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente','processando','emitida','erro','cancelada')),
    numero               TEXT,
    codigo_verificacao   TEXT,
    url_pdf              TEXT,
    mensagem             TEXT,
    criado_por           UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nfse_notas_clinica ON public.nfse_notas(clinica_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_nfse_notas_agendamento ON public.nfse_notas(agendamento_id);
DROP TRIGGER IF EXISTS trg_nfse_notas_touch ON public.nfse_notas;
CREATE TRIGGER trg_nfse_notas_touch
    BEFORE UPDATE ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.nfse_touch();

ALTER TABLE public.nfse_notas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "NFSe_notas: membro lê" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: membro lê" ON public.nfse_notas
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin() OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "NFSe_notas: membro cria" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: membro cria" ON public.nfse_notas
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "NFSe_notas: admin atualiza" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: admin atualiza" ON public.nfse_notas
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "NFSe_notas: admin exclui" ON public.nfse_notas;
CREATE POLICY "NFSe_notas: admin exclui" ON public.nfse_notas
    FOR DELETE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ============================================================================
-- PAGAMENTO ONLINE por clínica (Modelo A: cada clínica usa a própria conta no
-- gateway). pagamentos_config guarda a config por clínica (chave secreta só-admin
-- via RLS); get_pagamento_config_publico devolve só os campos não-sensíveis ao
-- checkout do cliente. Ver database/migration_pagamentos_config.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.pagamentos_config_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.pagamentos_config (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id        UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo             BOOLEAN NOT NULL DEFAULT false,
    provedor          TEXT NOT NULL DEFAULT 'manual'
                      CHECK (provedor IN ('asaas','pagarme','mercadopago','stripe','manual')),
    ambiente          TEXT NOT NULL DEFAULT 'sandbox'
                      CHECK (ambiente IN ('sandbox','producao')),
    chave_api         TEXT,
    chave_publica     TEXT,
    aceita_pix        BOOLEAN NOT NULL DEFAULT true,
    aceita_cartao     BOOLEAN NOT NULL DEFAULT true,
    permite_sinal     BOOLEAN NOT NULL DEFAULT false,
    percentual_sinal  NUMERIC(5,2) NOT NULL DEFAULT 50,
    criado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_pagamentos_config_touch ON public.pagamentos_config;
CREATE TRIGGER trg_pagamentos_config_touch
    BEFORE UPDATE ON public.pagamentos_config
    FOR EACH ROW EXECUTE FUNCTION public.pagamentos_config_touch();

ALTER TABLE public.pagamentos_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "PagCfg: admin gerencia" ON public.pagamentos_config;
CREATE POLICY "PagCfg: admin gerencia" ON public.pagamentos_config
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.get_pagamento_config_publico(
    p_clinica UUID
) RETURNS TABLE (
    ativo            BOOLEAN,
    provedor         TEXT,
    ambiente         TEXT,
    aceita_pix       BOOLEAN,
    aceita_cartao    BOOLEAN,
    permite_sinal    BOOLEAN,
    percentual_sinal NUMERIC
) SECURITY DEFINER SET search_path = public AS $$
    SELECT ativo, provedor, ambiente, aceita_pix, aceita_cartao, permite_sinal, percentual_sinal
    FROM public.pagamentos_config
    WHERE clinica_id = p_clinica
    LIMIT 1;
$$ LANGUAGE sql STABLE;

GRANT EXECUTE ON FUNCTION public.get_pagamento_config_publico(UUID) TO anon, authenticated;

-- ============================================================================
-- LGPD — Registro de consentimento (aceite de Política de Privacidade e Termos).
-- Ver database/migration_lgpd_consentimentos.sql.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.consentimentos (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    email        TEXT NOT NULL,
    documento    TEXT NOT NULL,
    versao       TEXT NOT NULL,
    contexto     TEXT,
    user_agent   TEXT,
    aceito_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consentimentos_user ON public.consentimentos(user_id);
CREATE INDEX IF NOT EXISTS idx_consentimentos_email ON public.consentimentos(lower(email));

ALTER TABLE public.consentimentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Consent: titular le" ON public.consentimentos;
CREATE POLICY "Consent: titular le" ON public.consentimentos
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID;
    v_id  UUID;
BEGIN
    SELECT id INTO v_uid FROM public.perfis WHERE lower(email) = lower(p_email) LIMIT 1;
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, p_email, p_documento, p_versao, p_contexto, p_user_agent)
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- LGPD — Direitos do titular (ver database/migration_lgpd_direitos.sql).
CREATE OR REPLACE FUNCTION public.exportar_meus_dados()
RETURNS JSONB
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_out JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Não autenticado.';
    END IF;
    SELECT jsonb_build_object(
        'gerado_em', now(),
        'perfil', (SELECT to_jsonb(p) - 'comissao_produtos_percentual' - 'comissao_agendamentos_percentual' FROM public.perfis p WHERE p.id = v_uid),
        'agendamentos', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM public.agendamentos a WHERE a.cliente_id = v_uid),
        'avaliacoes', (SELECT COALESCE(jsonb_agg(to_jsonb(av)), '[]'::jsonb) FROM public.avaliacoes av WHERE av.cliente_id = v_uid),
        'fichas_anamnese', (SELECT COALESCE(jsonb_agg(to_jsonb(f)), '[]'::jsonb) FROM public.fichas_anamnese f WHERE f.cliente_id = v_uid),
        'termos_assinados', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM public.termos_assinados t WHERE t.cliente_id = v_uid),
        'fotos_sessoes', (SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb) FROM public.fotos_sessoes s WHERE s.cliente_id = v_uid),
        'pacotes_contratados', (SELECT COALESCE(jsonb_agg(to_jsonb(pc)), '[]'::jsonb) FROM public.pacotes_contratados pc WHERE pc.cliente_id = v_uid),
        'consentimentos', (SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM public.consentimentos c WHERE c.user_id = v_uid)
    ) INTO v_out;
    RETURN v_out;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION public.exportar_meus_dados() TO authenticated;

CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
RETURNS VOID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_tipo  TEXT;
    v_email TEXT;
    v_freed TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Não autenticado.';
    END IF;
    SELECT tipo, email INTO v_tipo, v_email FROM public.perfis WHERE id = v_uid;
    IF v_tipo IS DISTINCT FROM 'cliente' THEN
        RAISE EXCEPTION 'Apenas contas de cliente podem usar a autoexclusão.';
    END IF;
    -- Placeholder único que libera o e-mail real para um novo cadastro do zero.
    v_freed := 'encerrada+' || v_uid::text || '@conta-encerrada.local';
    UPDATE public.agendamentos SET status = 'cancelado'
     WHERE cliente_id = v_uid AND data_hora > now() AND status NOT IN ('cancelado','concluido');
    -- Desativa o acesso e libera o e-mail (mantém nome + histórico p/ a clínica).
    UPDATE public.perfis SET ativo = false, email = v_freed WHERE id = v_uid;
    -- Libera o e-mail no Auth para permitir um novo signup com o mesmo e-mail.
    UPDATE auth.users
       SET email = v_freed, email_change = '', email_change_token_new = ''
     WHERE id = v_uid;
    UPDATE auth.identities
       SET identity_data = jsonb_set(COALESCE(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_freed), true),
           provider_id = CASE WHEN provider_id = v_email THEN v_freed ELSE provider_id END
     WHERE user_id = v_uid AND provider = 'email';
    -- Auditoria com o e-mail REAL.
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '1', 'autoexclusao_cliente');
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION public.excluir_meus_dados() TO authenticated;

-- ============================================================================
-- LISTA DE ESPERA — clientes aguardando vaga; equipe "encaixa" ao abrir horário.
-- Ver database/migration_lista_espera.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.lista_espera_touch()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.lista_espera (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    servico_id      UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    profissional_id UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    preferencia     TEXT,
    dias_semana     SMALLINT[] NOT NULL DEFAULT '{}',
    hora_inicio     TIME,
    hora_fim        TIME,
    observacoes     TEXT,
    status          TEXT NOT NULL DEFAULT 'aguardando'
                    CHECK (status IN ('aguardando', 'encaixado', 'cancelado')),
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lista_espera_clinica
    ON public.lista_espera(clinica_id, status, criado_em);

DROP TRIGGER IF EXISTS trg_lista_espera_touch ON public.lista_espera;
CREATE TRIGGER trg_lista_espera_touch
    BEFORE UPDATE ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.lista_espera_touch();

ALTER TABLE public.lista_espera ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ListaEspera: ver" ON public.lista_espera;
CREATE POLICY "ListaEspera: ver" ON public.lista_espera
    FOR SELECT TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera') OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: criar" ON public.lista_espera;
CREATE POLICY "ListaEspera: criar" ON public.lista_espera
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permissao(clinica_id, 'lista_espera') OR auth.uid() = cliente_id);
DROP POLICY IF EXISTS "ListaEspera: atualizar" ON public.lista_espera;
CREATE POLICY "ListaEspera: atualizar" ON public.lista_espera
    FOR UPDATE TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera'))
    WITH CHECK (public.has_permissao(clinica_id, 'lista_espera'));
DROP POLICY IF EXISTS "ListaEspera: excluir" ON public.lista_espera;
CREATE POLICY "ListaEspera: excluir" ON public.lista_espera
    FOR DELETE TO authenticated
    USING (public.has_permissao(clinica_id, 'lista_espera'));

-- ===========================================================================
-- PUSH SUBSCRIPTIONS (Web Push / PWA) — ver 0013_push_subscriptions.sql
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL UNIQUE,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    user_agent  TEXT,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo_uso  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
    ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Push: ver proprias" ON public.push_subscriptions;
CREATE POLICY "Push: ver proprias" ON public.push_subscriptions
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: criar proprias" ON public.push_subscriptions;
CREATE POLICY "Push: criar proprias" ON public.push_subscriptions
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: atualizar proprias" ON public.push_subscriptions;
CREATE POLICY "Push: atualizar proprias" ON public.push_subscriptions
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Push: excluir proprias" ON public.push_subscriptions;
CREATE POLICY "Push: excluir proprias" ON public.push_subscriptions
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.fn_notificacao_push()
RETURNS TRIGGER AS $$
DECLARE
    base_url TEXT;
    svc_key  TEXT;
BEGIN
    BEGIN
        base_url := current_setting('app.settings.functions_url', true);
        svc_key  := current_setting('app.settings.service_role_key', true);
        IF base_url IS NULL OR svc_key IS NULL OR base_url = '' OR svc_key = '' THEN
            RETURN NEW;
        END IF;
        PERFORM net.http_post(
            url     := base_url || '/send-push',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || svc_key
            ),
            body    := jsonb_build_object(
                'userId', NEW.user_id,
                'title',  NEW.titulo,
                'body',   NEW.mensagem,
                'url',    COALESCE(NEW.metadata->>'url', '/')
            )
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_notificacao_push ON public.notificacoes;
CREATE TRIGGER trg_notificacao_push
    AFTER INSERT ON public.notificacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_notificacao_push();

-- ============================================================================
-- FIDELIDADE (pontos + recompensas por clínica) — ver database/migration_fidelidade.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.fidelidade_config (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id              UUID NOT NULL UNIQUE REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ativo                   BOOLEAN NOT NULL DEFAULT false,
    pontos_por_real         NUMERIC(10,2) NOT NULL DEFAULT 0,
    pontos_por_atendimento  INT NOT NULL DEFAULT 0,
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
    valor           NUMERIC(10,2),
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
    pontos          INT NOT NULL,
    tipo            TEXT NOT NULL CHECK (tipo IN ('ganho','resgate','ajuste')),
    origem          TEXT NOT NULL DEFAULT 'manual'
                    CHECK (origem IN ('agendamento','produto','pacote','manual','resgate')),
    agendamento_id  UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    recompensa_id   UUID REFERENCES public.fidelidade_recompensas(id) ON DELETE SET NULL,
    ref_id          UUID,
    descricao       TEXT,
    criado_por      UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fid_trans_cli ON public.fidelidade_transacoes(clinica_id, cliente_id);

CREATE OR REPLACE VIEW public.v_fidelidade_saldos
WITH (security_invoker = true) AS
SELECT clinica_id, cliente_id, COALESCE(SUM(pontos), 0)::INT AS saldo
FROM public.fidelidade_transacoes
GROUP BY clinica_id, cliente_id;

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

DROP POLICY IF EXISTS "Fid trans: leitura" ON public.fidelidade_transacoes;
CREATE POLICY "Fid trans: leitura" ON public.fidelidade_transacoes
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_fidelidade_notificar(p_user UUID, p_clinica UUID, p_pts INT)
RETURNS VOID AS $$
DECLARE v_nome TEXT;
BEGIN
    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (p_user, p_clinica, 'Você ganhou pontos!',
        '+' || p_pts || ' pontos' || COALESCE(' em ' || v_nome, '') || '.', 'fidelidade',
        jsonb_build_object('i18n', jsonb_build_object('titleKey','notif.points.title','msgKey','notif.points.msg',
            'params', jsonb_build_object('pontos', p_pts, 'clinica', COALESCE(v_nome, '')))));
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_agendamento()
RETURNS TRIGGER AS $$
DECLARE v_cfg RECORD; v_pts INT;
BEGIN
    IF NEW.status <> 'concluido' OR COALESCE(NEW.pago, false) = false THEN RETURN NEW; END IF;
    IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM public.fidelidade_transacoes
               WHERE tipo='ganho' AND origem='agendamento' AND agendamento_id = NEW.id) THEN RETURN NEW; END IF;
    v_pts := FLOOR(COALESCE(NEW.valor_total,0) * v_cfg.pontos_por_real)::INT + COALESCE(v_cfg.pontos_por_atendimento,0);
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, descricao)
        VALUES (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'agendamento', NEW.id, 'Atendimento concluído');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_fidelidade_ganho_agendamento ON public.agendamentos;
CREATE TRIGGER trg_fidelidade_ganho_agendamento
AFTER INSERT OR UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_agendamento();

CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_produto()
RETURNS TRIGGER AS $$
DECLARE v_cfg RECORD; v_pts INT;
BEGIN
    IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false OR v_cfg.inclui_produtos = false THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM public.fidelidade_transacoes WHERE origem='produto' AND ref_id = NEW.id) THEN RETURN NEW; END IF;
    v_pts := FLOOR(COALESCE(NEW.valor_total,0) * v_cfg.pontos_por_real)::INT;
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
        VALUES (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'produto', NEW.id, 'Compra de produto');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_fidelidade_ganho_produto ON public.vendas_produtos;
CREATE TRIGGER trg_fidelidade_ganho_produto
AFTER INSERT ON public.vendas_produtos
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_produto();

CREATE OR REPLACE FUNCTION public.fn_fidelidade_ganho_pacote()
RETURNS TRIGGER AS $$
DECLARE v_cfg RECORD; v_pts INT;
BEGIN
    IF COALESCE(NEW.pago,false) = false OR NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = NEW.clinica_id;
    IF NOT FOUND OR v_cfg.ativo = false OR v_cfg.inclui_pacotes = false THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM public.fidelidade_transacoes WHERE origem='pacote' AND ref_id = NEW.id) THEN RETURN NEW; END IF;
    v_pts := FLOOR(COALESCE(NEW.valor_pago,0) * v_cfg.pontos_por_real)::INT;
    IF v_pts > 0 THEN
        INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
        VALUES (NEW.clinica_id, NEW.cliente_id, v_pts, 'ganho', 'pacote', NEW.id, 'Contratação de pacote');
        PERFORM public.fn_fidelidade_notificar(NEW.cliente_id, NEW.clinica_id, v_pts);
    END IF;
    RETURN NEW;
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_fidelidade_ganho_pacote ON public.pacotes_contratados;
CREATE TRIGGER trg_fidelidade_ganho_pacote
AFTER INSERT OR UPDATE ON public.pacotes_contratados
FOR EACH ROW EXECUTE FUNCTION public.fn_fidelidade_ganho_pacote();

CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
AS $$
DECLARE v_cfg RECORD; v_rec RECORD; v_saldo INT;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config WHERE clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas
    WHERE id = p_recompensa AND clinica_id = p_clinica AND ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    SELECT COALESCE(SUM(t.pontos),0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
    WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;
    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.fidelidade_ajustar(
    p_clinica UUID, p_cliente UUID, p_pontos INT, p_motivo TEXT DEFAULT NULL
) RETURNS VOID
AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para ajustar pontos.';
    END IF;
    IF p_pontos = 0 THEN RETURN; END IF;
    INSERT INTO public.fidelidade_transacoes (clinica_id, cliente_id, pontos, tipo, origem, criado_por, descricao)
    VALUES (p_clinica, p_cliente, p_pontos, 'ajuste', 'manual', auth.uid(), COALESCE(p_motivo, 'Ajuste manual'));
END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
GRANT EXECUTE ON FUNCTION public.fidelidade_ajustar(UUID, UUID, INT, TEXT) TO authenticated;

-- ============================================================================
-- ENFORCEMENT DE LIMITES DE PLANO NO BACKEND (P0.2)
-- Espelha database/migration_plan_enforcement.sql. Comportamento permissivo
-- quando a clínica não tem plano conhecido; super_admin sempre passa.
-- ============================================================================

-- Normaliza token: minúsculas + remove acentos (sem depender de unaccent).
CREATE OR REPLACE FUNCTION public.fn_norm_token(p TEXT)
RETURNS TEXT AS $$
    SELECT lower(translate(COALESCE(p, ''),
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'));
$$ LANGUAGE sql IMMUTABLE;

-- Limites do plano vigente de uma clínica (linha vazia = sem limite).
CREATE OR REPLACE FUNCTION public.fn_clinic_plan_limits(p_clinica UUID)
RETURNS TABLE(max_profissionais INT, max_admins INT, recursos JSONB)
AS $$
    SELECT pa.max_profissionais, pa.max_admins, pa.recursos
    FROM public.assinaturas_clinicas ac
    JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
    WHERE ac.clinica_id = p_clinica
    LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- A clínica tem a feature paga? (espelha src/features/flags/catalog.ts)
CREATE OR REPLACE FUNCTION public.fn_clinic_has_feature(p_clinica UUID, p_feature TEXT)
RETURNS BOOLEAN AS $$
DECLARE
    v_recursos JSONB;
    v_tokens   TEXT[];
    v_match    TEXT[];
    m          TEXT;
BEGIN
    SELECT pa.recursos INTO v_recursos
    FROM public.assinaturas_clinicas ac
    JOIN public.planos_assinatura pa ON pa.id = ac.plano_id
    WHERE ac.clinica_id = p_clinica
    LIMIT 1;

    IF v_recursos IS NULL OR jsonb_array_length(v_recursos) = 0 THEN
        RETURN TRUE; -- sem plano conhecido → não bloqueia
    END IF;

    SELECT array_agg(public.fn_norm_token(value))
      INTO v_tokens
      FROM jsonb_array_elements_text(v_recursos) AS t(value);

    IF EXISTS (SELECT 1 FROM unnest(v_tokens) x WHERE x LIKE '%acesso a todos os recursos%') THEN
        RETURN TRUE;
    END IF;

    v_match := CASE p_feature
        WHEN 'nfe'                  THEN ARRAY['nf-e', 'nfe', 'nota fiscal']
        WHEN 'pacotes_produtos'     THEN ARRAY['pacotes e produtos', 'pacotes', 'tudo do pro']
        WHEN 'promocoes_destaque'   THEN ARRAY['promocoes em destaque', 'promocoes', 'tudo do pro']
        WHEN 'relatorios_avancados' THEN ARRAY['relatorios avancados', 'relatorios completos', 'tudo do pro']
        ELSE ARRAY[]::TEXT[]
    END;

    FOREACH m IN ARRAY v_match LOOP
        IF EXISTS (SELECT 1 FROM unnest(v_tokens) x WHERE x LIKE '%' || public.fn_norm_token(m) || '%') THEN
            RETURN TRUE;
        END IF;
    END LOOP;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Limite de equipe (profissionais / administradores).
CREATE OR REPLACE FUNCTION public.fn_enforce_plan_team_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_lim   RECORD;
    v_count INT;
BEGIN
    IF NEW.ativo IS NOT TRUE OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_lim FROM public.fn_clinic_plan_limits(NEW.clinica_id);

    IF NEW.papel = 'admin' AND v_lim.max_admins IS NOT NULL THEN
        SELECT count(*) INTO v_count
        FROM public.profissional_clinicas
        WHERE clinica_id = NEW.clinica_id AND papel = 'admin' AND ativo
          AND profissional_id <> NEW.profissional_id;
        IF v_count >= v_lim.max_admins THEN
            RAISE EXCEPTION 'plan_limit_admins:%', v_lim.max_admins USING ERRCODE = 'check_violation';
        END IF;
    ELSIF NEW.papel = 'profissional' AND v_lim.max_profissionais IS NOT NULL THEN
        SELECT count(*) INTO v_count
        FROM public.profissional_clinicas
        WHERE clinica_id = NEW.clinica_id AND papel = 'profissional' AND ativo
          AND profissional_id <> NEW.profissional_id;
        IF v_count >= v_lim.max_profissionais THEN
            RAISE EXCEPTION 'plan_limit_profissionais:%', v_lim.max_profissionais USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_plan_team_limit ON public.profissional_clinicas;
CREATE TRIGGER trg_plan_team_limit
    BEFORE INSERT OR UPDATE OF papel, ativo ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_plan_team_limit();

-- Feature flags pagas — bloqueio na criação.
CREATE OR REPLACE FUNCTION public.fn_enforce_feature_pacotes_produtos()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_super_admin() THEN RETURN NEW; END IF;
    IF NOT public.fn_clinic_has_feature(NEW.clinica_id, 'pacotes_produtos') THEN
        RAISE EXCEPTION 'plan_feature_required:pacotes_produtos' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_feature_produtos ON public.produtos;
CREATE TRIGGER trg_feature_produtos
    BEFORE INSERT ON public.produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_pacotes_produtos();

DROP TRIGGER IF EXISTS trg_feature_pacotes ON public.pacotes_templates;
CREATE TRIGGER trg_feature_pacotes
    BEFORE INSERT ON public.pacotes_templates
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_pacotes_produtos();

CREATE OR REPLACE FUNCTION public.fn_enforce_feature_nfe()
RETURNS TRIGGER AS $$
BEGIN
    IF public.is_super_admin() THEN RETURN NEW; END IF;
    IF NOT public.fn_clinic_has_feature(NEW.clinica_id, 'nfe') THEN
        RAISE EXCEPTION 'plan_feature_required:nfe' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_feature_nfe ON public.nfse_notas;
CREATE TRIGGER trg_feature_nfe
    BEFORE INSERT ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_feature_nfe();

-- ============================================================================
-- GATEWAY DE PAGAMENTO REAL (P0.1) — transações
-- Espelha database/migration_pagamentos_gateway.sql.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.pagamentos_transacoes (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    agendamento_id     UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    cliente_id         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    provedor           TEXT NOT NULL DEFAULT 'asaas',
    gateway_payment_id TEXT,
    metodo             TEXT NOT NULL CHECK (metodo IN ('pix','cartao_credito')),
    tipo               TEXT NOT NULL DEFAULT 'total' CHECK (tipo IN ('total','sinal')),
    parcelas           INT NOT NULL DEFAULT 1,
    valor              NUMERIC(10,2) NOT NULL DEFAULT 0,
    status             TEXT NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente','confirmado','falhou','estornado')),
    pix_payload        TEXT,
    pix_qr_base64      TEXT,
    desconto           JSONB,
    mensagem           TEXT,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pgtx_gateway_id
    ON public.pagamentos_transacoes(provedor, gateway_payment_id)
    WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pgtx_agendamento ON public.pagamentos_transacoes(agendamento_id);
CREATE INDEX IF NOT EXISTS idx_pgtx_cliente ON public.pagamentos_transacoes(cliente_id);

CREATE OR REPLACE FUNCTION public.fn_pgtx_touch()
RETURNS TRIGGER AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_pgtx_touch ON public.pagamentos_transacoes;
CREATE TRIGGER trg_pgtx_touch
    BEFORE UPDATE ON public.pagamentos_transacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_pgtx_touch();

ALTER TABLE public.pagamentos_transacoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pgtx: dono ou membro lê" ON public.pagamentos_transacoes;
CREATE POLICY "pgtx: dono ou membro lê" ON public.pagamentos_transacoes
    FOR SELECT TO authenticated
    USING (auth.uid() = cliente_id OR public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ============================================================================
-- COBRANÇA DA MENSALIDADE DO SAAS (fluxo 2) — espelha migration_saas_billing.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.planos_precos_ciclo (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plano_id               UUID NOT NULL REFERENCES public.planos_assinatura(id) ON DELETE CASCADE,
    ciclo                  TEXT NOT NULL CHECK (ciclo IN ('mensal','semestral','anual')),
    preco_mensal           NUMERIC(10,2) NOT NULL,
    preco_mensal_original  NUMERIC(10,2),
    ativo                  BOOLEAN NOT NULL DEFAULT true,
    UNIQUE (plano_id, ciclo)
);
INSERT INTO public.planos_precos_ciclo (plano_id, ciclo, preco_mensal, preco_mensal_original) VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'mensal',    34.99, NULL),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'semestral', 19.99, 34.99),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'anual',     15.99, 34.99),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'mensal',    64.99, NULL),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'semestral', 39.99, 64.99),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'anual',     31.99, 64.99),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'mensal',    94.99, NULL),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'semestral', 49.99, 94.99),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'anual',     39.99, 94.99)
ON CONFLICT (plano_id, ciclo) DO NOTHING;

ALTER TABLE public.planos_precos_ciclo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Precos ciclo: público lê" ON public.planos_precos_ciclo;
CREATE POLICY "Precos ciclo: público lê" ON public.planos_precos_ciclo FOR SELECT USING (true);
DROP POLICY IF EXISTS "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo;
CREATE POLICY "Precos ciclo: super_admin gerencia" ON public.planos_precos_ciclo
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.assinaturas_faturas (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    gateway_payment_id TEXT,
    descricao          TEXT,
    valor              NUMERIC(10,2) NOT NULL DEFAULT 0,
    status             TEXT NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente','pago','vencido','cancelado','estornado')),
    vencimento         DATE,
    pago_em            TIMESTAMPTZ,
    forma_pagamento    TEXT,
    pix_payload        TEXT,
    url_fatura         TEXT,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_assfat_gateway_id
    ON public.assinaturas_faturas(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_assfat_clinica ON public.assinaturas_faturas(clinica_id, criado_em DESC);

CREATE OR REPLACE FUNCTION public.fn_assfat_touch()
RETURNS TRIGGER AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_assfat_touch ON public.assinaturas_faturas;
CREATE TRIGGER trg_assfat_touch
    BEFORE UPDATE ON public.assinaturas_faturas
    FOR EACH ROW EXECUTE FUNCTION public.fn_assfat_touch();

ALTER TABLE public.assinaturas_faturas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Faturas: admin da clínica vê" ON public.assinaturas_faturas;
CREATE POLICY "Faturas: admin da clínica vê" ON public.assinaturas_faturas
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ---------- Formas de pagamento da clínica (múltiplos cartões tokenizados) ----------
CREATE TABLE IF NOT EXISTS public.formas_pagamento_clinica (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id           UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    brand                TEXT,
    last4                TEXT,
    exp                  TEXT,
    gateway_token        TEXT,
    gateway_customer_id  TEXT,
    principal            BOOLEAN NOT NULL DEFAULT false,
    ativo                BOOLEAN NOT NULL DEFAULT true,
    criado_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_formas_pag_clinica
    ON public.formas_pagamento_clinica(clinica_id) WHERE ativo;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_forma_principal
    ON public.formas_pagamento_clinica(clinica_id) WHERE principal AND ativo;

CREATE OR REPLACE FUNCTION public.formas_pagamento_touch()
RETURNS TRIGGER AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_formas_pag_touch ON public.formas_pagamento_clinica;
CREATE TRIGGER trg_formas_pag_touch
    BEFORE UPDATE ON public.formas_pagamento_clinica
    FOR EACH ROW EXECUTE FUNCTION public.formas_pagamento_touch();

ALTER TABLE public.formas_pagamento_clinica ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Formas: membro lê" ON public.formas_pagamento_clinica;
CREATE POLICY "Formas: membro lê" ON public.formas_pagamento_clinica
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Formas: admin gerencia" ON public.formas_pagamento_clinica;
CREATE POLICY "Formas: admin gerencia" ON public.formas_pagamento_clinica
    FOR ALL TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
GRANT ALL ON public.formas_pagamento_clinica TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND trial_ate IS NOT NULL AND trial_ate < now();

    -- 'cancelada' mantém acesso até o fim do período pago; depois cai (ELSE false).
    UPDATE public.clinicas c
       SET ativo = CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END
      FROM public.assinaturas_clinicas a
     WHERE a.clinica_id = c.id
       AND c.ativo <> (CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate >= now()) THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em >= now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ===========================================================================
-- Métricas da plataforma para o SUPER ADMIN (ver migration_super_admin_dashboard.sql).
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.super_admin_dashboard(p_desde timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kpis jsonb;
  v_serie jsonb;
  v_clinicas jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  WITH ass AS (
    SELECT a.status,
           COALESCE(ppc.preco_mensal, pa.preco_mensal, 0) AS valor_mensal
    FROM public.assinaturas_clinicas a
    LEFT JOIN public.planos_assinatura pa ON pa.id = a.plano_id
    LEFT JOIN public.planos_precos_ciclo ppc
      ON ppc.plano_id = a.plano_id AND ppc.ciclo = a.ciclo AND ppc.ativo = true
  ),
  fat AS (
    SELECT SUM(v) AS faturamento FROM (
      SELECT COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos
      WHERE pago = true
        AND (p_desde IS NULL OR COALESCE(data_pagamento, criado_em) >= p_desde)
      UNION ALL
      SELECT COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
      WHERE (p_desde IS NULL OR criado_em >= p_desde)
    ) x
  )
  SELECT jsonb_build_object(
    'clinicas_total',      (SELECT count(*) FROM public.clinicas),
    'clinicas_ativas',     (SELECT count(*) FROM public.clinicas WHERE ativo),
    'clientes_total',      (SELECT count(*) FROM public.perfis WHERE tipo = 'cliente'),
    'profissionais_total', (SELECT count(DISTINCT profissional_id) FROM public.profissional_clinicas WHERE papel = 'profissional' AND ativo),
    'admins_total',        (SELECT count(DISTINCT profissional_id) FROM public.profissional_clinicas WHERE papel = 'admin' AND ativo),
    'mrr',                 (SELECT COALESCE(SUM(valor_mensal), 0) FROM ass WHERE status = 'ativa'),
    'inadimplentes_valor', (SELECT COALESCE(SUM(valor_mensal), 0) FROM ass WHERE status = 'inadimplente'),
    'faturamento_periodo', (SELECT COALESCE(faturamento, 0) FROM fat),
    'assinaturas', jsonb_build_object(
      'trial',        (SELECT count(*) FROM ass WHERE status = 'trial'),
      'ativa',        (SELECT count(*) FROM ass WHERE status = 'ativa'),
      'inadimplente', (SELECT count(*) FROM ass WHERE status = 'inadimplente'),
      'cancelada',    (SELECT count(*) FROM ass WHERE status = 'cancelada'),
      'expirada',     (SELECT count(*) FROM ass WHERE status = 'expirada')
    )
  ) INTO v_kpis;

  WITH meses AS (
    SELECT date_trunc('month', (now() - (n || ' months')::interval)) AS mes
    FROM generate_series(0, 11) AS n
  ),
  novas AS (
    SELECT date_trunc('month', criado_em) AS mes, count(*) AS novas_clinicas
    FROM public.clinicas GROUP BY 1
  ),
  receita AS (
    SELECT date_trunc('month', d) AS mes, SUM(v) AS faturamento FROM (
      SELECT COALESCE(data_pagamento, criado_em) AS d, COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos WHERE pago = true
      UNION ALL
      SELECT criado_em AS d, COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
    ) y GROUP BY 1
  )
  SELECT jsonb_agg(jsonb_build_object(
    'mes',            to_char(m.mes, 'YYYY-MM'),
    'novas_clinicas', COALESCE(n.novas_clinicas, 0),
    'faturamento',    COALESCE(r.faturamento, 0)
  ) ORDER BY m.mes)
  INTO v_serie
  FROM meses m
  LEFT JOIN novas n   ON n.mes = m.mes
  LEFT JOIN receita r ON r.mes = m.mes;

  WITH ass AS (
    SELECT a.clinica_id, a.status, a.ciclo, a.trial_ate, a.proximo_vencimento,
           COALESCE(ppc.preco_mensal, pa.preco_mensal, 0) AS valor_mensal,
           pa.nome AS plano_nome
    FROM public.assinaturas_clinicas a
    LEFT JOIN public.planos_assinatura pa ON pa.id = a.plano_id
    LEFT JOIN public.planos_precos_ciclo ppc
      ON ppc.plano_id = a.plano_id AND ppc.ciclo = a.ciclo AND ppc.ativo = true
  ),
  fat AS (
    SELECT clinica_id, SUM(v) AS faturamento FROM (
      SELECT clinica_id, COALESCE(valor_pago, 0) AS v
      FROM public.agendamentos
      WHERE pago = true AND (p_desde IS NULL OR COALESCE(data_pagamento, criado_em) >= p_desde)
      UNION ALL
      SELECT clinica_id, COALESCE(valor_total, 0) AS v
      FROM public.vendas_produtos
      WHERE (p_desde IS NULL OR criado_em >= p_desde)
    ) x GROUP BY clinica_id
  ),
  profs AS (
    SELECT clinica_id, count(*) FILTER (WHERE papel = 'profissional' AND ativo) AS profissionais
    FROM public.profissional_clinicas GROUP BY clinica_id
  ),
  cli AS (
    SELECT clinica_id, count(DISTINCT cliente_id) AS clientes
    FROM public.agendamentos GROUP BY clinica_id
  )
  SELECT jsonb_agg(jsonb_build_object(
    'id',                 c.id,
    'nome',               c.nome_comercial,
    'ativo',              c.ativo,
    'plano',              ass.plano_nome,
    'status',             ass.status,
    'ciclo',              ass.ciclo,
    'trial_ate',          ass.trial_ate,
    'proximo_vencimento', ass.proximo_vencimento,
    'valor_mensal',       COALESCE(ass.valor_mensal, 0),
    'faturamento',        COALESCE(fat.faturamento, 0),
    'profissionais',      COALESCE(profs.profissionais, 0),
    'clientes',           COALESCE(cli.clientes, 0)
  ) ORDER BY COALESCE(fat.faturamento, 0) DESC, c.nome_comercial)
  INTO v_clinicas
  FROM public.clinicas c
  LEFT JOIN ass   ON ass.clinica_id   = c.id
  LEFT JOIN fat   ON fat.clinica_id   = c.id
  LEFT JOIN profs ON profs.clinica_id = c.id
  LEFT JOIN cli   ON cli.clinica_id   = c.id;

  RETURN jsonb_build_object(
    'kpis',     v_kpis,
    'serie',    COALESCE(v_serie, '[]'::jsonb),
    'clinicas', COALESCE(v_clinicas, '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_dashboard(timestamptz) TO authenticated;

-- ===========================================================================
-- Aba "Clientes" do super admin (ver migration_super_admin_clientes.sql).
-- Lista clientes globais (perfis.tipo='cliente') + agregados de uso.
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.super_admin_clientes(p_busca text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_busca  text := NULLIF(btrim(p_busca), '');
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.criado_em DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      p.id,
      p.nome_completo,
      p.email,
      p.telefone,
      p.cpf,
      p.ativo,
      p.avatar_url,
      p.criado_em,
      p.ultimo_login,
      COALESCE(ag.total, 0)    AS total_agendamentos,
      COALESCE(ag.clinicas, 0) AS clinicas_distintas,
      ag.ultimo                AS ultimo_agendamento,
      COALESCE(ag.gasto, 0)    AS total_gasto
    FROM public.perfis p
    LEFT JOIN LATERAL (
      SELECT
        count(*)                                              AS total,
        count(DISTINCT a.clinica_id)                          AS clinicas,
        max(a.data_hora)                                      AS ultimo,
        COALESCE(sum(a.valor_pago) FILTER (WHERE a.pago), 0)  AS gasto
      FROM public.agendamentos a
      WHERE a.cliente_id = p.id
    ) ag ON true
    WHERE p.tipo = 'cliente'
      AND (
        v_busca IS NULL
        OR p.nome_completo ILIKE '%' || v_busca || '%'
        OR p.email         ILIKE '%' || v_busca || '%'
        OR p.telefone      ILIKE '%' || v_busca || '%'
        OR p.cpf           ILIKE '%' || v_busca || '%'
      )
  ) c;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_clientes(text) TO authenticated;

-- ===========================================================================
-- Cupons de desconto da mensalidade (ver migration_cupons.sql).
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.cupons (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo        TEXT NOT NULL UNIQUE,
    tipo          TEXT NOT NULL CHECK (tipo IN ('percentual', 'reais')),
    valor         NUMERIC(10,2) NOT NULL CHECK (valor > 0),
    descricao     TEXT,
    ativo         BOOLEAN NOT NULL DEFAULT true,
    validade      DATE,
    max_usos      INT,
    usos          INT NOT NULL DEFAULT 0,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cupons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons: super_admin gerencia" ON public.cupons;
CREATE POLICY "Cupons: super_admin gerencia" ON public.cupons
    FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE c RECORD;
BEGIN
    SELECT * INTO c FROM public.cupons WHERE upper(codigo) = upper(btrim(p_codigo)) LIMIT 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); END IF;
    IF NOT c.ativo THEN RETURN jsonb_build_object('ok', false, 'motivo', 'inativo'); END IF;
    IF c.validade IS NOT NULL AND c.validade < current_date THEN RETURN jsonb_build_object('ok', false, 'motivo', 'expirado'); END IF;
    IF c.max_usos IS NOT NULL AND c.usos >= c.max_usos THEN RETURN jsonb_build_object('ok', false, 'motivo', 'esgotado'); END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor);
END;
$$;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text) TO anon, authenticated;

-- FIM

-- ############################################################################
-- MIGRATIONS INCORPORADAS (supabase/migrations/, depois da baseline)
-- ############################################################################

-- ============================================================================
-- >>> 20261119010000_cron_push_vault.sql
-- ============================================================================
-- ============================================================================
-- Agendamentos (pg_cron), chamadas HTTP (pg_net) e segredos no Vault
-- ----------------------------------------------------------------------------
-- O banco chama Edge Functions em três casos:
--   * push a cada nova notificação  (trigger trg_notificacao_push → send-push)
--   * lembretes de WhatsApp de hora em hora (cron → send-whatsapp-reminders)
--   * transições de assinatura, 1x por dia (cron → função SQL, sem HTTP)
--
-- As credenciais ficam no Vault, nunca no SQL versionado. Segredos esperados
-- (criados fora das migrations, com vault.create_secret):
--   functions_url  https://<ref>.supabase.co/functions/v1
--   anon_key       JWT anon legado (público; só passa no verify_jwt do gateway)
--   cron_secret    mesmo valor do secret CRON_SECRET das Edge Functions
--
-- Usamos o CRON_SECRET em vez da service_role: se vazar, só dispara push e
-- lembretes, sem dar acesso ao banco.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- Helper: chama uma Edge Function com as credenciais do Vault.
-- Retorna o id da requisição do pg_net, ou NULL se faltar algum segredo.
-- Uso interno (triggers e cron): ninguém do app pode executar.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_url    TEXT;
    v_anon   TEXT;
    v_secret TEXT;
BEGIN
    SELECT decrypted_secret INTO v_url    FROM vault.decrypted_secrets WHERE name = 'functions_url';
    SELECT decrypted_secret INTO v_anon   FROM vault.decrypted_secrets WHERE name = 'anon_key';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret';

    IF v_url IS NULL OR v_anon IS NULL OR v_secret IS NULL THEN
        RAISE WARNING 'invoke_edge_function(%): segredos do Vault ausentes', p_name;
        RETURN NULL;
    END IF;

    RETURN net.http_post(
        url     := rtrim(v_url, '/') || '/' || p_name,
        headers := jsonb_build_object(
            'Content-Type',  'application/json',
            'Authorization', 'Bearer ' || v_anon,
            'x-cron-secret', v_secret
        ),
        body    := p_body
    );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_edge_function(TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Push automático: o trigger passa a usar o helper (antes lia app.settings.*,
-- que não pode ser definido no Supabase hospedado). Falha de push nunca
-- bloqueia o INSERT da notificação.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notificacao_push()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    BEGIN
        PERFORM public.invoke_edge_function('send-push', jsonb_build_object(
            'userId', NEW.user_id,
            'title',  NEW.titulo,
            'body',   NEW.mensagem,
            'url',    COALESCE(NEW.metadata->>'url', '/')
        ));
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_notificacao_push: %', SQLERRM;
    END;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- Jobs (horários em UTC; Brasília = UTC-3)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembretes_whatsapp') THEN
        PERFORM cron.unschedule('lembretes_whatsapp');
    END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'processar_assinaturas_vencidas') THEN
        PERFORM cron.unschedule('processar_assinaturas_vencidas');
    END IF;
END $$;

-- De hora em hora, no minuto 0 (casa com REMINDER_WINDOW_MINUTES=60).
SELECT cron.schedule('lembretes_whatsapp', '0 * * * *',
    $$SELECT public.invoke_edge_function('send-whatsapp-reminders');$$);

-- 03:07 UTC = 00:07 em Brasília.
SELECT cron.schedule('processar_assinaturas_vencidas', '7 3 * * *',
    $$SELECT public.fn_processar_assinaturas_vencidas();$$);

-- ============================================================================
-- >>> 20261120000000_fase1_blindar.sql
-- ============================================================================
-- ============================================================================
-- FASE 1 — Blindar dinheiro e privilégios
-- ----------------------------------------------------------------------------
-- Falhas fechadas aqui:
--   A. Qualquer usuário trocava o próprio perfis.tipo (ex.: para super_admin),
--      e o admin de uma clínica podia fazer o mesmo com clientes e membros.
--   B. O cliente editava qualquer coluna do próprio agendamento (pago,
--      valor_pago, valor_total, status...).
--   C. O cliente criava agendamento já pago, com o preço que quisesse, ou
--      apontando para o contrato de pacote de outra pessoa.
--   D. O cliente criava/editava o próprio contrato de pacote (valor, sessões,
--      pago), e as sessões herdavam o "pago".
--   E. O desconto de fidelidade era calculado no navegador e aceito pelo
--      process-payment.
--
-- Como as travas funcionam: os triggers de guarda são SECURITY INVOKER e só
-- agem quando quem executa é 'authenticated' ou 'anon' (requisição direta do
-- app). RPCs SECURITY DEFINER (rodam como o dono das funções), Edge Functions
-- (service_role) e triggers internos passam livres: são código nosso.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Novas colunas
-- ----------------------------------------------------------------------------
ALTER TABLE public.configuracoes_clinica
    ADD COLUMN IF NOT EXISTS prazo_cancelamento_horas INT NOT NULL DEFAULT 24
        CHECK (prazo_cancelamento_horas BETWEEN 0 AND 720);
COMMENT ON COLUMN public.configuracoes_clinica.prazo_cancelamento_horas IS
    'Antecedência mínima (h) para o cliente cancelar/reagendar sozinho. 0 = até o horário.';

ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS reembolso_pendente BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.agendamentos.reembolso_pendente IS
    'Cancelado pelo cliente depois de pagar (total ou sinal): a clínica precisa reembolsar.';

-- Quem está executando é o app (requisição direta), e não código do servidor?
CREATE OR REPLACE FUNCTION public.fn_requisicao_do_app()
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT current_user IN ('authenticated', 'anon'); $$;

-- ----------------------------------------------------------------------------
-- 1. Preço vigente (fonte única de verdade, igual ao isServicePromo do front)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_promo_vigente(
    p_preco NUMERIC, p_promo NUMERIC, p_inicio TIMESTAMPTZ, p_fim TIMESTAMPTZ
) RETURNS NUMERIC
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_promo IS NOT NULL AND p_promo < p_preco
         AND (p_inicio IS NULL OR p_inicio <= now())
         AND (p_fim IS NULL OR (p_fim AT TIME ZONE 'America/Sao_Paulo')::date
                               >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
        THEN p_promo
        ELSE p_preco
    END;
$$;

CREATE OR REPLACE FUNCTION public.fn_preco_vigente_servico(p_servico UUID)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.fn_promo_vigente(s.preco, s.preco_promocional, s.data_inicio_promocao, s.data_fim_promocao)
      FROM public.servicos s WHERE s.id = p_servico;
$$;

-- ----------------------------------------------------------------------------
-- 2. perfis: ninguém muda o próprio papel; tipo só por super_admin ou servidor
-- ----------------------------------------------------------------------------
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_perfil ON public.perfis;
CREATE TRIGGER trg_aa_guard_perfil
    BEFORE INSERT OR UPDATE ON public.perfis
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_perfil();

-- O tipo passa a acompanhar o vínculo com a clínica (antes era o front que
-- atualizava perfis.tipo). Mesmas regras de src/repositories/clinicas.ts:
-- super_admin nunca muda; admin não vira profissional; cliente sobe de papel.
CREATE OR REPLACE FUNCTION public.fn_sync_tipo_por_vinculo()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_atual TEXT;
    v_novo  TEXT;
BEGIN
    IF NOT NEW.ativo OR NEW.papel NOT IN ('admin', 'profissional') THEN
        RETURN NEW;
    END IF;
    SELECT tipo INTO v_atual FROM public.perfis WHERE id = NEW.profissional_id;
    IF v_atual IS NULL OR v_atual = 'super_admin' THEN RETURN NEW; END IF;
    IF v_atual = 'admin' AND NEW.papel = 'profissional' THEN RETURN NEW; END IF;
    v_novo := NEW.papel;
    IF v_atual IS DISTINCT FROM v_novo THEN
        UPDATE public.perfis SET tipo = v_novo WHERE id = NEW.profissional_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tipo_por_vinculo ON public.profissional_clinicas;
CREATE TRIGGER trg_sync_tipo_por_vinculo
    AFTER INSERT OR UPDATE OF papel, ativo ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_sync_tipo_por_vinculo();

-- ----------------------------------------------------------------------------
-- 3. agendamentos
-- ----------------------------------------------------------------------------
-- Cliente não edita mais agendamento por UPDATE direto: cancelar e reagendar
-- passam pelas RPCs abaixo. Equipe da clínica continua editando.
DROP POLICY IF EXISTS "Ag: dono/clínica atualiza" ON public.agendamentos;
DROP POLICY IF EXISTS "Ag: clínica atualiza" ON public.agendamentos;
CREATE POLICY "Ag: clínica atualiza" ON public.agendamentos
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION 'Não é permitido mover um agendamento para outra clínica.';
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    -- Equipe sem a permissão "caixa": muda status e dados do atendimento, mas
    -- os campos de dinheiro ficam como estavam (Concluir não vira "pago").
    IF v_staff AND NOT v_caixa THEN
        IF TG_OP = 'UPDATE' THEN
            NEW.pago                  := OLD.pago;
            NEW.valor_pago            := OLD.valor_pago;
            NEW.data_pagamento        := OLD.data_pagamento;
            NEW.forma_pagamento       := OLD.forma_pagamento;
            NEW.parcelas              := OLD.parcelas;
            NEW.convenio_nome         := OLD.convenio_nome;
            NEW.pagamento_tipo        := OLD.pagamento_tipo;
            NEW.caixa_id              := OLD.caixa_id;
            NEW.valor_total           := OLD.valor_total;
            NEW.valor_original        := OLD.valor_original;
            NEW.valor_comissao        := OLD.valor_comissao;
            NEW.desconto_valor        := OLD.desconto_valor;
            NEW.desconto_tipo         := OLD.desconto_tipo;
            NEW.desconto_motivo       := OLD.desconto_motivo;
            NEW.desconto_aplicado_por := OLD.desconto_aplicado_por;
            NEW.desconto_aplicado_em  := OLD.desconto_aplicado_em;
        ELSE
            NEW.pago := false; NEW.valor_pago := 0; NEW.data_pagamento := NULL;
            NEW.caixa_id := NULL; NEW.pagamento_tipo := NULL;
        END IF;
        RETURN NEW;
    END IF;

    IF v_staff THEN
        RETURN NEW;
    END IF;

    -- Daqui para baixo: cliente. Pela policy, ele só chega aqui num INSERT.
    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este agendamento.';
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.profissional_clinicas
         WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id AND ativo
    ) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.';
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION 'Pacote inválido para este agendamento.';
        END IF;
        NEW.valor_total := 0;   -- sessão de pacote: o valor está no contrato
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW.pago                  := false;
    NEW.valor_pago            := 0;
    NEW.data_pagamento        := NULL;
    NEW.forma_pagamento       := NULL;
    NEW.parcelas              := 1;
    NEW.convenio_nome         := NULL;
    NEW.caixa_id              := NULL;
    NEW.pagamento_tipo        := NULL;
    NEW.valor_original        := NULL;
    NEW.valor_comissao        := 0;
    NEW.desconto_valor        := 0;
    NEW.desconto_tipo         := NULL;
    NEW.desconto_motivo       := NULL;
    NEW.desconto_aplicado_por := NULL;
    NEW.desconto_aplicado_em  := NULL;
    NEW.reembolso_pendente    := false;
    RETURN NEW;
END;
$$;

-- "aa" no nome: triggers BEFORE rodam em ordem alfabética, e a guarda precisa
-- vir antes de herda_pag_pacote e recalcular_comissao.
DROP TRIGGER IF EXISTS trg_aa_guard_agendamento ON public.agendamentos;
CREATE TRIGGER trg_aa_guard_agendamento
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_agendamento();

-- ----------------------------------------------------------------------------
-- 4. Cancelar e reagendar pelo cliente (RPCs com prazo da clínica)
-- ----------------------------------------------------------------------------
-- Erros com mensagem fixa para o front traduzir:
--   nao_encontrado | sem_permissao | status_invalido | prazo_expirado |
--   data_invalida | horario_bloqueado
CREATE OR REPLACE FUNCTION public.fn_checar_prazo_cliente(p_agendamento UUID)
RETURNS public.agendamentos
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_prazo INT;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.status NOT IN ('pendente', 'confirmado') THEN RAISE EXCEPTION 'status_invalido'; END IF;

    SELECT prazo_cancelamento_horas INTO v_prazo
      FROM public.configuracoes_clinica WHERE clinica_id = a.clinica_id;
    v_prazo := COALESCE(v_prazo, 24);
    IF a.data_hora - make_interval(hours => v_prazo) <= now() OR a.data_hora <= now() THEN
        RAISE EXCEPTION 'prazo_expirado' USING DETAIL = v_prazo::text;
    END IF;
    RETURN a;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checar_prazo_cliente(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cliente_cancelar_agendamento(p_agendamento UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a          public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);
    v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;

    UPDATE public.agendamentos
       SET status = 'cancelado', reembolso_pendente = v_reembolso
     WHERE id = a.id;

    RETURN jsonb_build_object('status', 'cancelado', 'reembolso_pendente', v_reembolso);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_cancelar_agendamento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_agendamento(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cliente_reagendar_agendamento(p_agendamento UUID, p_nova_data TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
    IF p_nova_data IS NULL OR p_nova_data <= now() THEN RAISE EXCEPTION 'data_invalida'; END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);

    -- Bloqueios de agenda do profissional (dia todo ou faixa de horário).
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = a.servico_id;
    v_local := p_nova_data AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    IF EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = a.clinica_id
           AND (b.profissional_id = a.profissional_id OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    ) THEN
        RAISE EXCEPTION 'horario_bloqueado';
    END IF;

    -- Conflito com outro atendimento e almoço: os triggers existentes
    -- (trg_check_disponibilidade, trg_check_almoco) validam no UPDATE.
    UPDATE public.agendamentos SET data_hora = p_nova_data WHERE id = a.id;

    RETURN jsonb_build_object('status', a.status, 'data_hora', p_nova_data);
END;
$$;
REVOKE ALL ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_reagendar_agendamento(UUID, TIMESTAMPTZ) TO authenticated;

-- Cancelar pelo link do lembrete segue as mesmas regras de prazo e reembolso.
CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE acao_token = p_token;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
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
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. pacotes_contratados
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Pcontr: admin/cliente atualiza" ON public.pacotes_contratados;
DROP POLICY IF EXISTS "Pcontr: admin atualiza" ON public.pacotes_contratados;
CREATE POLICY "Pcontr: admin atualiza" ON public.pacotes_contratados
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_guard_pacote_contratado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_tpl RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app()
       OR public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Cliente contratando: valores e sessões vêm do modelo do pacote.
    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este contrato.';
    END IF;

    SELECT clinica_id, ativo, valor_total, valor_promocional, data_inicio_promocao,
           data_fim_promocao, quantidade_sessoes, comissao_percentual
      INTO v_tpl
      FROM public.pacotes_templates WHERE id = NEW.template_id;
    IF NOT FOUND OR v_tpl.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_tpl.ativo THEN
        RAISE EXCEPTION 'Pacote indisponível nesta clínica.';
    END IF;

    NEW.valor_pago          := public.fn_promo_vigente(v_tpl.valor_total, v_tpl.valor_promocional,
                                                       v_tpl.data_inicio_promocao, v_tpl.data_fim_promocao);
    NEW.sessoes_totais      := v_tpl.quantidade_sessoes;
    NEW.sessoes_realizadas  := 0;
    NEW.status              := 'ativo';
    NEW.pago                := false;
    NEW.pago_em             := NULL;
    NEW.caixa_id            := NULL;
    NEW.forma_pagamento     := NULL;
    NEW.parcelas            := 1;
    NEW.comissao_percentual := COALESCE(v_tpl.comissao_percentual, 0);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_pacote_contratado ON public.pacotes_contratados;
CREATE TRIGGER trg_aa_guard_pacote_contratado
    BEFORE INSERT OR UPDATE ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_pacote_contratado();

-- ----------------------------------------------------------------------------
-- 6. Fidelidade: o desconto do resgate é gravado no agendamento pelo servidor
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;
        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
           OR COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            WHEN 'produto_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ============================================================================
-- >>> 20261120000100_fase1_fix_vinculo.sql
-- ============================================================================
-- A guarda de agendamentos roda como o cliente (SECURITY INVOKER) e o RLS
-- esconde profissional_clinicas dele: todo agendamento de cliente era recusado.
-- A checagem do vínculo passa por uma função SECURITY DEFINER.

CREATE OR REPLACE FUNCTION public.fn_profissional_atende(p_profissional UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profissional_clinicas
         WHERE profissional_id = p_profissional AND clinica_id = p_clinica AND ativo
    );
$$;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION 'Não é permitido mover um agendamento para outra clínica.';
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff AND NOT v_caixa THEN
        IF TG_OP = 'UPDATE' THEN
            NEW.pago                  := OLD.pago;
            NEW.valor_pago            := OLD.valor_pago;
            NEW.data_pagamento        := OLD.data_pagamento;
            NEW.forma_pagamento       := OLD.forma_pagamento;
            NEW.parcelas              := OLD.parcelas;
            NEW.convenio_nome         := OLD.convenio_nome;
            NEW.pagamento_tipo        := OLD.pagamento_tipo;
            NEW.caixa_id              := OLD.caixa_id;
            NEW.valor_total           := OLD.valor_total;
            NEW.valor_original        := OLD.valor_original;
            NEW.valor_comissao        := OLD.valor_comissao;
            NEW.desconto_valor        := OLD.desconto_valor;
            NEW.desconto_tipo         := OLD.desconto_tipo;
            NEW.desconto_motivo       := OLD.desconto_motivo;
            NEW.desconto_aplicado_por := OLD.desconto_aplicado_por;
            NEW.desconto_aplicado_em  := OLD.desconto_aplicado_em;
        ELSE
            NEW.pago := false; NEW.valor_pago := 0; NEW.data_pagamento := NULL;
            NEW.caixa_id := NULL; NEW.pagamento_tipo := NULL;
        END IF;
        RETURN NEW;
    END IF;

    IF v_staff THEN
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este agendamento.';
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.';
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION 'Pacote inválido para este agendamento.';
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW.pago                  := false;
    NEW.valor_pago            := 0;
    NEW.data_pagamento        := NULL;
    NEW.forma_pagamento       := NULL;
    NEW.parcelas              := 1;
    NEW.convenio_nome         := NULL;
    NEW.caixa_id              := NULL;
    NEW.pagamento_tipo        := NULL;
    NEW.valor_original        := NULL;
    NEW.valor_comissao        := 0;
    NEW.desconto_valor        := 0;
    NEW.desconto_tipo         := NULL;
    NEW.desconto_motivo       := NULL;
    NEW.desconto_aplicado_por := NULL;
    NEW.desconto_aplicado_em  := NULL;
    NEW.reembolso_pendente    := false;
    RETURN NEW;
END;
$$;

-- ============================================================================
-- >>> 20261120010000_fase1_asaas_vault.sql
-- ============================================================================
-- ============================================================================
-- Fase 1 — Asaas: chave de API e token de webhook no Vault + idempotência
-- ----------------------------------------------------------------------------
-- * pagamentos_config.chave_api (texto puro) sai da tabela. A chave e o token
--   do webhook de cada clínica ficam no Vault; a tabela guarda só os ids dos
--   segredos e os 4 últimos dígitos da chave (para exibir no painel).
-- * Só o service_role (Edge Functions) lê/grava os segredos, via
--   pagamento_segredos / pagamento_salvar_segredos / pagamento_remover_segredos.
-- * asaas_webhook_eventos: cada evento recebido do Asaas é registrado pelo id;
--   reenvios do mesmo evento são ignorados.
-- ============================================================================

ALTER TABLE public.pagamentos_config
    ADD COLUMN IF NOT EXISTS chave_api_secret_id     UUID,
    ADD COLUMN IF NOT EXISTS webhook_token_secret_id UUID,
    ADD COLUMN IF NOT EXISTS chave_api_final         TEXT,
    ADD COLUMN IF NOT EXISTS webhook_id              TEXT,
    ADD COLUMN IF NOT EXISTS webhook_registrado_em   TIMESTAMPTZ;

-- Migra chaves já gravadas em texto puro para o Vault.
DO $$
DECLARE
    r   RECORD;
    sid UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'pagamentos_config'
                 AND column_name = 'chave_api') THEN
        FOR r IN EXECUTE
            'SELECT id, clinica_id, chave_api FROM public.pagamentos_config
              WHERE coalesce(chave_api, '''') <> '''''
        LOOP
            sid := vault.create_secret(r.chave_api, 'asaas_api:' || r.clinica_id,
                                       'Chave de API Asaas da clínica');
            UPDATE public.pagamentos_config
               SET chave_api_secret_id = sid, chave_api_final = right(r.chave_api, 4)
             WHERE id = r.id;
        END LOOP;
        ALTER TABLE public.pagamentos_config DROP COLUMN chave_api;
    END IF;
END $$;

-- ── Trava: o app (admin) não mexe nas colunas de segredo/webhook ───────────
CREATE OR REPLACE FUNCTION public.fn_guard_pagamentos_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.chave_api_secret_id     := NULL;
        NEW.webhook_token_secret_id := NULL;
        NEW.chave_api_final         := NULL;
        NEW.webhook_id              := NULL;
        NEW.webhook_registrado_em   := NULL;
    ELSE
        NEW.chave_api_secret_id     := OLD.chave_api_secret_id;
        NEW.webhook_token_secret_id := OLD.webhook_token_secret_id;
        NEW.chave_api_final         := OLD.chave_api_final;
        NEW.webhook_id              := OLD.webhook_id;
        NEW.webhook_registrado_em   := OLD.webhook_registrado_em;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_pagamentos_config ON public.pagamentos_config;
CREATE TRIGGER trg_aa_guard_pagamentos_config
    BEFORE INSERT OR UPDATE ON public.pagamentos_config
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_pagamentos_config();

-- ── Leitura dos segredos (só service_role) ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.pagamento_segredos(p_clinica UUID)
RETURNS TABLE (
    ativo         BOOLEAN,
    provedor      TEXT,
    ambiente      TEXT,
    chave_api     TEXT,
    webhook_token TEXT,
    webhook_id    TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.ativo, c.provedor, c.ambiente,
           (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.id = c.chave_api_secret_id),
           (SELECT s.decrypted_secret FROM vault.decrypted_secrets s WHERE s.id = c.webhook_token_secret_id),
           c.webhook_id
      FROM public.pagamentos_config c
     WHERE c.clinica_id = p_clinica
     LIMIT 1;
$$;

-- ── Gravação dos segredos (só service_role) ────────────────────────────────
CREATE OR REPLACE FUNCTION public.pagamento_salvar_segredos(
    p_clinica    UUID,
    p_ambiente   TEXT,
    p_chave_api  TEXT,
    p_token      TEXT,
    p_webhook_id TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg       public.pagamentos_config%ROWTYPE;
    v_chave_sid UUID;
    v_token_sid UUID;
BEGIN
    IF coalesce(p_chave_api, '') = '' OR coalesce(p_token, '') = '' THEN
        RAISE EXCEPTION 'segredo_vazio';
    END IF;

    INSERT INTO public.pagamentos_config (clinica_id, provedor, ambiente)
    VALUES (p_clinica, 'asaas', coalesce(p_ambiente, 'sandbox'))
    ON CONFLICT (clinica_id) DO NOTHING;

    SELECT * INTO v_cfg FROM public.pagamentos_config WHERE clinica_id = p_clinica FOR UPDATE;

    IF v_cfg.chave_api_secret_id IS NULL THEN
        v_chave_sid := vault.create_secret(p_chave_api, 'asaas_api:' || p_clinica,
                                           'Chave de API Asaas da clínica');
    ELSE
        v_chave_sid := v_cfg.chave_api_secret_id;
        PERFORM vault.update_secret(v_chave_sid, p_chave_api);
    END IF;

    IF v_cfg.webhook_token_secret_id IS NULL THEN
        v_token_sid := vault.create_secret(p_token, 'asaas_webhook:' || p_clinica,
                                           'Token do webhook Asaas da clínica');
    ELSE
        v_token_sid := v_cfg.webhook_token_secret_id;
        PERFORM vault.update_secret(v_token_sid, p_token);
    END IF;

    UPDATE public.pagamentos_config
       SET provedor                = 'asaas',
           ambiente                = coalesce(p_ambiente, ambiente),
           chave_api_secret_id     = v_chave_sid,
           webhook_token_secret_id = v_token_sid,
           chave_api_final         = right(p_chave_api, 4),
           webhook_id              = p_webhook_id,
           webhook_registrado_em   = now()
     WHERE clinica_id = p_clinica;
END;
$$;

CREATE OR REPLACE FUNCTION public.pagamento_remover_segredos(p_clinica UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg public.pagamentos_config%ROWTYPE;
BEGIN
    SELECT * INTO v_cfg FROM public.pagamentos_config WHERE clinica_id = p_clinica FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    DELETE FROM vault.secrets
     WHERE id IN (v_cfg.chave_api_secret_id, v_cfg.webhook_token_secret_id);
    UPDATE public.pagamentos_config
       SET ativo = false,
           chave_api_secret_id = NULL, webhook_token_secret_id = NULL,
           chave_api_final = NULL, webhook_id = NULL, webhook_registrado_em = NULL
     WHERE clinica_id = p_clinica;
END;
$$;

REVOKE ALL ON FUNCTION public.pagamento_segredos(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pagamento_salvar_segredos(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pagamento_remover_segredos(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pagamento_segredos(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.pagamento_salvar_segredos(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.pagamento_remover_segredos(UUID) TO service_role;

-- ── Idempotência dos webhooks ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.asaas_webhook_eventos (
    evento_id   TEXT PRIMARY KEY,
    origem      TEXT NOT NULL CHECK (origem IN ('clinica', 'plataforma')),
    clinica_id  UUID REFERENCES public.clinicas(id) ON DELETE SET NULL,
    evento      TEXT,
    payment_id  TEXT,
    recebido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.asaas_webhook_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asaas_webhook_eventos FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_asaas_webhook_eventos_recebido
    ON public.asaas_webhook_eventos (recebido_em);

-- ============================================================================
-- >>> 20261120020000_fase1_notificacoes.sql
-- ============================================================================
-- ============================================================================
-- Fase 1 — Notificações e feed de atividades
-- ----------------------------------------------------------------------------
-- Antes: policy "Notif: sistema insere" WITH CHECK (true) deixava QUALQUER um
-- (inclusive sem login) criar notificação para qualquer usuário, e as funções
-- notificar_admins / fn_fidelidade_notificar / registrar_atividade_dashboard
-- podiam ser chamadas por anon.
--
-- Agora:
-- * Usuário logado cria notificação só para si mesmo, ou — se for membro
--   (admin/profissional) de uma clínica — para membros e clientes dessa clínica.
-- * Remetente, data e "lida" são definidos pelo servidor.
-- * Avisos que o CLIENTE gerava pelo navegador (novo agendamento, cancelamento)
--   passam a ser criados por trigger no banco.
-- * notificar_admins / fn_fidelidade_notificar: só uso interno.
-- * registrar_atividade_dashboard: só interno; o app usa registrar_atividade
--   (exige vínculo com a clínica e grava em nome de quem chamou).
-- ============================================================================

-- ── Quem pode notificar quem ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_pode_notificar(p_dest UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_dest = auth.uid()
        OR public.is_super_admin()
        OR EXISTS (
            SELECT 1
              FROM public.profissional_clinicas me
             WHERE me.profissional_id = auth.uid()
               AND me.ativo
               AND (p_clinica IS NULL OR me.clinica_id = p_clinica)
               AND (
                    EXISTS (SELECT 1 FROM public.profissional_clinicas d
                             WHERE d.clinica_id = me.clinica_id AND d.profissional_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.agendamentos a
                             WHERE a.clinica_id = me.clinica_id AND a.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                             WHERE pc.clinica_id = me.clinica_id AND pc.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.lista_espera le
                             WHERE le.clinica_id = me.clinica_id AND le.cliente_id = p_dest)
                 OR EXISTS (SELECT 1 FROM public.vendas_produtos vp
                             WHERE vp.clinica_id = me.clinica_id AND vp.cliente_id = p_dest)
               )
        );
$$;
REVOKE ALL ON FUNCTION public.fn_pode_notificar(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pode_notificar(UUID, UUID) TO authenticated;

DROP POLICY IF EXISTS "Notif: sistema insere" ON public.notificacoes;
DROP POLICY IF EXISTS "Notif: app insere" ON public.notificacoes;
CREATE POLICY "Notif: app insere" ON public.notificacoes
    FOR INSERT TO authenticated
    WITH CHECK (public.fn_pode_notificar(user_id, clinica_id));

-- ── Campos controlados pelo servidor ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_guard_notificacao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.remetente_id := auth.uid();
        NEW.data_criacao := now();
        NEW.is_lida      := false;
    ELSE
        -- O destinatário só marca como lida; o conteúdo não muda.
        NEW.user_id      := OLD.user_id;
        NEW.remetente_id := OLD.remetente_id;
        NEW.clinica_id   := OLD.clinica_id;
        NEW.titulo       := OLD.titulo;
        NEW.mensagem     := OLD.mensagem;
        NEW.tipo         := OLD.tipo;
        NEW.data_criacao := OLD.data_criacao;
        NEW.metadata     := OLD.metadata;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_notificacao ON public.notificacoes;
CREATE TRIGGER trg_aa_guard_notificacao
    BEFORE INSERT OR UPDATE ON public.notificacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_notificacao();

-- ── Funções internas: fora do alcance do app ───────────────────────────────
REVOKE ALL ON FUNCTION public.notificar_admins(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_fidelidade_notificar(UUID, UUID, INT) FROM PUBLIC, anon, authenticated;

-- ── Feed de atividades ─────────────────────────────────────────────────────
-- registrar_atividade_dashboard vira só interno (os triggers de auditoria que a
-- usam são SECURITY DEFINER e continuam funcionando). O app usa
-- registrar_atividade, que exige vínculo com a clínica e grava em nome de quem
-- chamou.
REVOKE ALL ON FUNCTION public.registrar_atividade_dashboard(UUID, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_atividade(
    p_clinica   UUID,
    p_tipo      TEXT,
    p_titulo    TEXT,
    p_descricao TEXT,
    p_metadata  JSONB DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'sem_permissao';
    END IF;
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()
            OR EXISTS (SELECT 1 FROM public.agendamentos a
                        WHERE a.clinica_id = p_clinica AND a.cliente_id = auth.uid())) THEN
        RAISE EXCEPTION 'sem_permissao';
    END IF;
    PERFORM public.registrar_atividade_dashboard(
        p_clinica, left(p_tipo, 50), left(p_titulo, 200), left(p_descricao, 1000), p_metadata, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_atividade(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_atividade(UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- ── Avisos gerados pelo cliente → trigger no banco ─────────────────────────
CREATE OR REPLACE FUNCTION public.fn_notificar_evento_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_servico TEXT;
    v_prof    TEXT;
    v_ini     TIMESTAMP;
    v_fim     TIMESTAMP;
    v_dur     INT;
    v_quando  TEXT;
BEGIN
    -- Só eventos feitos pelo próprio cliente (admin/profissional já avisam pela tela).
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM NEW.cliente_id THEN
        RETURN NEW;
    END IF;

    SELECT s.nome, COALESCE(s.duracao_minutos, 60) INTO v_servico, v_dur
      FROM public.servicos s WHERE s.id = NEW.servico_id;
    SELECT p.nome_completo INTO v_prof FROM public.perfis p WHERE p.id = NEW.profissional_id;
    v_ini := NEW.data_hora AT TIME ZONE 'America/Sao_Paulo';
    v_fim := v_ini + make_interval(mins => COALESCE(v_dur, 60));
    v_quando := to_char(v_ini, 'HH24:MI') || ' - ' || to_char(v_fim, 'HH24:MI')
                || ' no dia ' || to_char(v_ini, 'DD/MM/YYYY');

    IF TG_OP = 'INSERT' THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Novo Agendamento',
            'Um novo agendamento foi feito para ' || COALESCE(v_servico, 'um serviço') || ' às ' || v_quando || '.',
            'agendamento', jsonb_build_object('agendamentoId', NEW.id));
        IF NEW.profissional_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                            WHERE pc.clinica_id = NEW.clinica_id AND pc.profissional_id = NEW.profissional_id
                              AND pc.papel = 'admin' AND pc.ativo) THEN
            INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
            VALUES (NEW.profissional_id, NEW.clinica_id, 'Novo Agendamento',
                    'Você tem um novo agendamento: ' || COALESCE(v_servico, 'serviço') || ' às ' || v_quando || '.',
                    'agendamento', jsonb_build_object('agendamentoId', NEW.id));
        END IF;
    ELSIF NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado' THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Agendamento Cancelado',
            'O agendamento de ' || COALESCE(v_servico, 'um serviço') || COALESCE(' com ' || v_prof, '')
            || ' às ' || v_quando || ' foi cancelado pelo cliente.'
            || CASE WHEN NEW.reembolso_pendente THEN ' Reembolso pendente.' ELSE '' END,
            'cancelamento', jsonb_build_object('agendamentoId', NEW.id));
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notificar_evento_cliente ON public.agendamentos;
CREATE TRIGGER trg_notificar_evento_cliente
    AFTER INSERT OR UPDATE OF status ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_notificar_evento_cliente();

-- ============================================================================
-- >>> 20261120030000_fase1_endurecer.sql
-- ============================================================================
-- ============================================================================
-- Fase 1 — endurecimento final
-- ----------------------------------------------------------------------------
-- 1. formas_pagamento_clinica (cartão da assinatura da clínica): qualquer
--    membro (inclusive profissional) lia gateway_token/gateway_customer_id, e o
--    admin podia gravar direto na tabela. Toda escrita já passa pelas Edge
--    Functions (payment-method / subscription-create, service_role); o app só
--    precisa ler bandeira, final e validade.
-- 2. search_path fixo nas funções que ainda não tinham (linter do Supabase).
-- ============================================================================

-- ── 1. Cartão da assinatura ────────────────────────────────────────────────
DROP POLICY IF EXISTS "Formas: admin gerencia" ON public.formas_pagamento_clinica;
REVOKE ALL ON public.formas_pagamento_clinica FROM anon, authenticated;
GRANT SELECT (id, clinica_id, brand, last4, exp, principal, ativo, criado_em, atualizado_em)
    ON public.formas_pagamento_clinica TO authenticated;
GRANT ALL ON public.formas_pagamento_clinica TO service_role;

-- ── 2. search_path fixo ────────────────────────────────────────────────────
ALTER FUNCTION public.fichas_anamnese_touch()     SET search_path = '';
ALTER FUNCTION public.fn_assfat_touch()           SET search_path = '';
ALTER FUNCTION public.fn_norm_token(TEXT)         SET search_path = '';
ALTER FUNCTION public.fn_pgtx_touch()             SET search_path = '';
ALTER FUNCTION public.formas_pagamento_touch()    SET search_path = '';
ALTER FUNCTION public.fotos_sessoes_touch()       SET search_path = '';
ALTER FUNCTION public.lista_espera_touch()        SET search_path = '';
ALTER FUNCTION public.modelos_ficha_touch()       SET search_path = '';
ALTER FUNCTION public.nfse_touch()                SET search_path = '';
ALTER FUNCTION public.pagamentos_config_touch()   SET search_path = '';
ALTER FUNCTION public.termos_modelo_touch()       SET search_path = '';

-- ============================================================================
-- >>> 20261120040000_fase1_dados_publicos.sql
-- ============================================================================
-- ============================================================================
-- Fase 1 — dados expostos (perfis, configurações da clínica, avaliações)
-- ----------------------------------------------------------------------------
-- 1. perfis: a policy "público vê profissionais ativos" deixava qualquer
--    visitante (anon) ler e-mail, telefone, CPF e comissão de toda a equipe de
--    todas as clínicas. "profissional vê clientes" deixava qualquer
--    profissional/admin de QUALQUER clínica ler todos os clientes da
--    plataforma.
--    • anon perde o acesso direto; vitrine usa perfis_publicos() (só nome,
--      foto, cargo).
--    • CPF, comissões e observações internas saem do SELECT do app (privilégio
--      por coluna); quem precisa lê via perfis_dados_internos() (o próprio,
--      super admin ou quem tem "caixa" numa clínica do profissional).
--    • cliente logado vê (nome/foto/e-mail/telefone) a equipe das clínicas
--      onde já tem agendamento, pacote ou lista de espera — mantém os embeds
--      profissional:profissional_id(...) das telas do cliente.
--    • busca de clientes da equipe: buscar_clientes() — clientes da clínica
--      por termo parcial; fora dela só por e-mail ou telefone exatos.
-- 2. configuracoes_clinica: taxas e desconto máximo saem da leitura pública;
--    membros leem via config_financeira().
-- 3. avaliacoes: leitura só de quem participa (cliente, profissional, equipe
--    da clínica); a vitrine continua em get_clinic_reviews(). Cliente só
--    avalia agendamento próprio da mesma clínica.
-- ============================================================================

-- ── 1. perfis ──────────────────────────────────────────────────────────────

-- Cliente tem vínculo com a clínica (agendamento, pacote ou lista de espera).
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL AND (
        EXISTS (SELECT 1 FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                 WHERE pc.clinica_id = p_clinica AND pc.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.lista_espera le
                 WHERE le.clinica_id = p_clinica AND le.cliente_id = COALESCE(p_cliente, auth.uid()))
    );
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- Profissional/admin pertence a alguma clínica onde quem chama é cliente.
CREATE OR REPLACE FUNCTION public.fn_equipe_do_meu_atendimento(p_prof UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
         WHERE pc.profissional_id = p_prof
           AND public.fn_cliente_da_clinica(pc.clinica_id)
    );
$$;
REVOKE ALL ON FUNCTION public.fn_equipe_do_meu_atendimento(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_equipe_do_meu_atendimento(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Perfis: público vê profissionais ativos" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: profissional vê clientes" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: cliente vê a equipe das suas clínicas" ON public.perfis;
CREATE POLICY "Perfis: cliente vê a equipe das suas clínicas" ON public.perfis
    FOR SELECT TO authenticated
    USING (tipo IN ('profissional', 'admin') AND public.fn_equipe_do_meu_atendimento(id));

-- Colunas sensíveis fora do SELECT do app (INSERT/UPDATE continuam com a
-- guarda trg_aa_guard_perfil + RLS).
REVOKE ALL ON public.perfis FROM anon;
REVOKE SELECT ON public.perfis FROM authenticated;
-- anon fica sem nenhuma policy de leitura (zero linhas); o privilégio nas
-- colunas inofensivas só evita erro 42501 em embeds de telas públicas.
GRANT SELECT (id, nome_completo, tipo, cargo, avatar_url) ON public.perfis TO anon;
GRANT SELECT (id, nome_completo, email, telefone, tipo, cargo, avatar_url, ativo, criado_em)
    ON public.perfis TO authenticated;

-- Vitrine: equipe ativa de clínicas ativas, sem contato nem dados internos.
CREATE OR REPLACE FUNCTION public.perfis_publicos(p_ids UUID[])
RETURNS TABLE (id UUID, nome_completo TEXT, tipo TEXT, cargo TEXT, avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.nome_completo, p.tipo, p.cargo, p.avatar_url, p.ativo, p.criado_em
      FROM public.perfis p
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND p.tipo IN ('profissional', 'admin')
       AND p.ativo
       AND EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                     JOIN public.clinicas c ON c.id = pc.clinica_id
                    WHERE pc.profissional_id = p.id AND pc.ativo AND c.ativo)
     ORDER BY p.nome_completo
     LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.perfis_publicos(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.perfis_publicos(UUID[]) TO anon, authenticated, service_role;

-- Dados internos: o próprio, super admin, ou quem tem "caixa" (admin incluso)
-- numa clínica onde o perfil é da equipe. CPF só para o próprio/super admin.
CREATE OR REPLACE FUNCTION public.perfis_dados_internos(p_ids UUID[])
RETURNS TABLE (id UUID, cpf TEXT, comissao_produtos_percentual NUMERIC,
               comissao_agendamentos_percentual NUMERIC, observacoes_internas TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id,
           CASE WHEN p.id = auth.uid() OR public.is_super_admin() THEN p.cpf END,
           p.comissao_produtos_percentual,
           p.comissao_agendamentos_percentual,
           p.observacoes_internas
      FROM public.perfis p
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND auth.uid() IS NOT NULL
       AND (p.id = auth.uid()
            OR public.is_super_admin()
            OR EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                        WHERE pc.profissional_id = p.id
                          AND public.has_permissao(pc.clinica_id, 'caixa')));
$$;
REVOKE ALL ON FUNCTION public.perfis_dados_internos(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perfis_dados_internos(UUID[]) TO authenticated, service_role;

-- Busca de clientes pela equipe da clínica.
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.avatar_url, p.criado_em
      FROM public.perfis p
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (public.fn_cliente_da_clinica(p_clinica, p.id)
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo))
         OR (length(v_digitos) >= 10
             AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos))
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- ── 2. configuracoes_clinica ───────────────────────────────────────────────
REVOKE SELECT ON public.configuracoes_clinica FROM anon, authenticated;
GRANT SELECT (id, clinica_id, nome_comercial, endereco, cep, rua, numero, bairro, cidade, uf,
              sobre, comodidades, formas_pagamento, redes_sociais, telefone_fixo,
              telefone_fixo_ativo, whatsapp, email_contato, logo_url, descricao,
              atualizado_em, prazo_cancelamento_horas)
    ON public.configuracoes_clinica TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.config_financeira(p_clinica UUID)
RETURNS TABLE (taxa_debito NUMERIC, taxa_credito NUMERIC, taxa_credito_parcelado NUMERIC,
               taxa_pix NUMERIC, desconto_maximo_percentual NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.taxa_debito, c.taxa_credito, c.taxa_credito_parcelado, c.taxa_pix,
           c.desconto_maximo_percentual
      FROM public.configuracoes_clinica c
     WHERE c.clinica_id = p_clinica
       AND (public.is_clinic_member(p_clinica) OR public.is_super_admin());
$$;
REVOKE ALL ON FUNCTION public.config_financeira(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.config_financeira(UUID) TO authenticated, service_role;

-- ── 3. avaliacoes ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Av: público lê" ON public.avaliacoes;
DROP POLICY IF EXISTS "Av: participantes leem" ON public.avaliacoes;
CREATE POLICY "Av: participantes leem" ON public.avaliacoes
    FOR SELECT TO authenticated
    USING (cliente_id = auth.uid()
           OR profissional_id = auth.uid()
           OR public.is_clinic_member(clinica_id)
           OR public.is_super_admin());

-- Agendamento é do cliente e da mesma clínica.
CREATE OR REPLACE FUNCTION public.fn_avaliacao_valida(p_agendamento UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.agendamentos a
                    WHERE a.id = p_agendamento
                      AND a.cliente_id = auth.uid()
                      AND a.clinica_id = p_clinica);
$$;
REVOKE ALL ON FUNCTION public.fn_avaliacao_valida(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_avaliacao_valida(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Av: cliente cria" ON public.avaliacoes;
CREATE POLICY "Av: cliente cria" ON public.avaliacoes
    FOR INSERT TO authenticated
    WITH CHECK (cliente_id = auth.uid() AND public.fn_avaliacao_valida(agendamento_id, clinica_id));

DROP POLICY IF EXISTS "Av: cliente atualiza" ON public.avaliacoes;
CREATE POLICY "Av: cliente atualiza" ON public.avaliacoes
    FOR UPDATE TO authenticated
    USING (cliente_id = auth.uid())
    WITH CHECK (cliente_id = auth.uid() AND public.fn_avaliacao_valida(agendamento_id, clinica_id));

-- anon: sem policy de leitura (zero linhas); escrita fechada.
REVOKE INSERT, UPDATE, DELETE ON public.avaliacoes FROM anon;

-- ============================================================================
-- >>> 20261120050000_plano_da_clinica_visivel.sql
-- ============================================================================
-- O admin da clínica precisa ler o plano que a clínica assina, mesmo que esse
-- plano tenha sido desativado (plano antigo mantido para quem já assinou).
-- Sem isso, "Planos: público vê ativos" esconde a linha: a tela de assinatura
-- mostra "Plano —" e o bloqueio de recursos (getPlanByClinica) recebe null.
CREATE POLICY "Planos: admin vê o plano da própria clínica" ON public.planos_assinatura
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.assinaturas_clinicas a
            WHERE a.plano_id = planos_assinatura.id
              AND public.is_clinic_admin(a.clinica_id)
        )
    );

-- ============================================================================
-- >>> 20261121000000_fase1_cadastro_seguro.sql
-- ============================================================================
-- ============================================================================
-- Fase 1 — cadastro seguro (achado de 21/11/2026)
-- ----------------------------------------------------------------------------
-- 1. handle_new_user copiava o `tipo` enviado no signUp (raw_user_meta_data).
--    O cadastro roda pelo servidor de Auth, fora da guarda fn_guard_perfil, então
--    um signUp direto com {"tipo":"super_admin"} criava um super admin.
--    Agora toda conta nova nasce 'cliente'. Admin e profissional vêm do vínculo
--    com a clínica (fn_sync_tipo_por_vinculo) ou das RPCs abaixo, que gravam o
--    tipo logo depois de criar o usuário.
--    Também sai o DELETE de perfil com o mesmo e-mail (sobra da época do Flutter):
--    perfis.id aponta para auth.users, e apagar um perfil apaga em cascata.
-- 2. register_user_as_admin aceitava qualquer p_tipo de um admin de clínica — e
--    qualquer pessoa vira admin de clínica pelo cadastro público. Agora, fora do
--    super admin, só cria cliente, profissional ou admin, sempre numa clínica:
--    cliente por qualquer membro da equipe, profissional/admin só pelo admin.
--    (Antes o app mandava p_clinica nulo ao criar cliente e só o super admin
--    conseguia.) A observação interna passa a ser gravada.
-- Testes: supabase/tests/fase1_cadastro_seguro.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    -- Tipo nunca vem do cadastro: toda conta nova é cliente.
    INSERT INTO public.perfis (id, nome_completo, email, tipo, avatar_url, telefone, cargo, ativo)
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
        true
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION 'Tipo de usuário não permitido: %', p_tipo
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION 'Sem permissão para cadastrar usuário nesta clínica.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION 'Papel não permitido: %', p_papel
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
        RAISE EXCEPTION 'E-mail % já cadastrado.', p_email;
    END IF;

    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_email,
        crypt(p_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        format('{"sub":"%s","email":"%s"}', v_user_id::text, p_email)::jsonb,
        'email', now(), now(), now(), p_email
    );

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, p_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        p_comissao_produtos_percentual, p_comissao_agendamentos_percentual,
        NULLIF(BTRIM(p_avatar_url), ''), p_observacoes, p_ativo, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        comissao_produtos_percentual = COALESCE(EXCLUDED.comissao_produtos_percentual, public.perfis.comissao_produtos_percentual),
        comissao_agendamentos_percentual = COALESCE(EXCLUDED.comissao_agendamentos_percentual, public.perfis.comissao_agendamentos_percentual),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        observacoes_internas = EXCLUDED.observacoes_internas,
        ativo = COALESCE(EXCLUDED.ativo, public.perfis.ativo);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
        VALUES (v_user_id, p_clinica, p_papel)
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

REVOKE EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) TO authenticated;

-- ============================================================================
-- >>> 20261122010000_listar_clientes_clinica.sql
-- ============================================================================
-- Lista de clientes da clínica com as estatísticas já calculadas no banco.
-- Antes o app baixava TODOS os agendamentos da clínica para descobrir o último
-- atendimento de cada cliente; acima de 1.000 agendamentos o PostgREST corta a
-- resposta e clientes sumiam da lista. Aqui vem uma linha por cliente.
CREATE OR REPLACE FUNCTION public.listar_clientes_clinica(p_clinica UUID)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT, cargo TEXT,
               avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ,
               ultimo_agendamento TIMESTAMPTZ, tem_concluido BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH ag AS (
        SELECT a.cliente_id,
               max(a.data_hora)                 AS ultimo,
               bool_or(a.status = 'concluido')  AS concluido
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id IS NOT NULL
         GROUP BY a.cliente_id
    )
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.cargo, p.avatar_url,
           p.ativo, p.criado_em, ag.ultimo, COALESCE(ag.concluido, false)
      FROM ag
      JOIN public.perfis p ON p.id = ag.cliente_id
     WHERE p.tipo = 'cliente'
     ORDER BY p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_clinica(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261122020000_indices_desempenho.sql
-- ============================================================================
-- Índices para as consultas mais frequentes do app (item 17 de desempenho).
-- Cada um cobre um filtro + ordenação que hoje varre a tabela da clínica inteira.

-- Agenda e painel: agendamentos da clínica num dia/mês.
CREATE INDEX IF NOT EXISTS idx_ag_clinica_dt
    ON public.agendamentos (clinica_id, data_hora);
-- Relatórios e comissões: pagos da clínica por data de pagamento.
CREATE INDEX IF NOT EXISTS idx_ag_clinica_pagamento
    ON public.agendamentos (clinica_id, data_pagamento) WHERE pago = true;
-- Coberto pelo idx_ag_clinica_dt (mesma primeira coluna): só custava escrita.
DROP INDEX IF EXISTS public.idx_ag_clinica;

-- Notificações do usuário, mais recentes primeiro.
CREATE INDEX IF NOT EXISTS idx_notif_user_data
    ON public.notificacoes (user_id, data_criacao DESC);

-- Histórico de caixas da clínica, mais recentes primeiro.
CREATE INDEX IF NOT EXISTS idx_caixas_clinica_aberto
    ON public.caixas (clinica_id, aberto_em DESC);

-- Avaliações do período no painel.
CREATE INDEX IF NOT EXISTS idx_avaliacoes_clinica_criado
    ON public.avaliacoes (clinica_id, criado_em DESC);

-- Vendas de produto do período (contas por categoria e data de pagamento).
CREATE INDEX IF NOT EXISTS idx_contas_clinica_cat_pagamento
    ON public.contas (clinica_id, categoria, data_pagamento);

-- Extrato de pontos da cliente (busca só por cliente, sem clínica).
CREATE INDEX IF NOT EXISTS idx_fid_trans_cliente_data
    ON public.fidelidade_transacoes (cliente_id, criado_em DESC);

-- Duplicado: a restrição UNIQUE perfis_email_key já cria o mesmo índice.
DROP INDEX IF EXISTS public.idx_perfis_email;

-- ============================================================================
-- >>> 20261122030000_textos_sem_travessao.sql
-- ============================================================================
-- Textos sem travessão (regra nova do DESIGN.md: nada de "—" em texto visível).
-- Redefine as funções que montam títulos de atividade e descrições do caixa
-- (definição atual do banco, só com o texto trocado) e corrige o que já foi gravado.

CREATE OR REPLACE FUNCTION public.fn_audit_entidade()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT;
    v_papel   TEXT;
    v_clinica UUID;
    v_label   TEXT;
    v_entname TEXT;
    v_row     JSONB;
    v_old     JSONB;
    v_new     JSONB;
    v_changes JSONB := '[]'::jsonb;
    v_key     TEXT;
    v_acao    TEXT;
BEGIN
    IF v_actor IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
    v_row := to_jsonb(COALESCE(NEW, OLD));

    v_clinica := NULLIF(v_row->>'clinica_id', '')::uuid;
    IF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_servicos' THEN
        SELECT clinica_id INTO v_clinica FROM public.servicos WHERE id = (v_row->>'servico_id')::uuid;
    ELSIF v_clinica IS NULL AND TG_TABLE_NAME = 'profissional_pacotes' THEN
        SELECT clinica_id INTO v_clinica FROM public.pacotes_templates WHERE id = (v_row->>'pacote_id')::uuid;
    END IF;
    IF v_clinica IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    CASE TG_TABLE_NAME
        WHEN 'servicos' THEN v_label := 'Serviço'; v_entname := v_row->>'nome';
        WHEN 'produtos' THEN v_label := 'Produto'; v_entname := v_row->>'nome';
        WHEN 'pacotes_templates' THEN v_label := 'Pacote'; v_entname := v_row->>'titulo';
        WHEN 'categorias' THEN v_label := 'Categoria'; v_entname := v_row->>'nome';
        WHEN 'promocoes' THEN v_label := 'Promoção'; v_entname := v_row->>'titulo';
        WHEN 'horarios_clinica' THEN v_label := 'Horário de funcionamento'; v_entname := NULL;
        WHEN 'bloqueios_agenda' THEN v_label := 'Bloqueio na agenda'; v_entname := v_row->>'motivo';
        WHEN 'configuracoes_clinica' THEN v_label := 'Configurações da clínica'; v_entname := NULL;
        WHEN 'profissional_servicos' THEN v_label := 'Vínculo de serviço'; v_entname := NULL;
        WHEN 'profissional_pacotes' THEN v_label := 'Vínculo de pacote'; v_entname := NULL;
        ELSE v_label := initcap(replace(TG_TABLE_NAME, '_', ' ')); v_entname := v_row->>'nome';
    END CASE;

    IF TG_OP = 'UPDATE' THEN
        v_old := to_jsonb(OLD);
        v_new := to_jsonb(NEW);
        FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
            IF v_key NOT IN ('atualizado_em', 'criado_em', 'id', 'endereco')
               AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
                v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
            END IF;
        END LOOP;
        IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;
        v_acao := 'atualizou';
    ELSIF TG_OP = 'INSERT' THEN
        v_acao := 'criou';
    ELSE
        v_acao := 'removeu';
    END IF;

    PERFORM public.registrar_atividade_dashboard(
        v_clinica, 'edicao',
        v_label || CASE WHEN COALESCE(v_entname, '') <> '' THEN ': ' || v_entname ELSE '' END,
        COALESCE(v_nome, 'Usuário') || ' ' || v_acao || ' ' || lower(v_label)
            || CASE WHEN COALESCE(v_entname, '') <> '' THEN ' "' || v_entname || '"' ELSE '' END || '.',
        jsonb_build_object(
            'entidade', v_label,
            'operacao', CASE TG_OP WHEN 'INSERT' THEN 'Criação' WHEN 'UPDATE' THEN 'Edição' ELSE 'Remoção' END,
            'registro_id', v_row->>'id',
            'ator_nome', v_nome,
            'ator_papel', v_papel,
            'changes', v_changes
        ),
        v_actor
    );
    RETURN COALESCE(NEW, OLD);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_entidade(%): %', TG_TABLE_NAME, SQLERRM;
    RETURN COALESCE(NEW, OLD);
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_audit_perfil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_actor   UUID := auth.uid();
    v_nome    TEXT; v_papel TEXT;
    v_old     JSONB; v_new JSONB; v_changes JSONB := '[]'::jsonb; v_key TEXT;
    v_cli     RECORD;
BEGIN
    IF v_actor IS NULL THEN RETURN NEW; END IF;
    IF NEW.tipo NOT IN ('profissional', 'admin', 'parceiro') THEN RETURN NEW; END IF;

    v_old := to_jsonb(OLD); v_new := to_jsonb(NEW);
    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
        IF v_key NOT IN ('ultimo_login', 'criado_em', 'id')
           AND (v_old->v_key) IS DISTINCT FROM (v_new->v_key) THEN
            v_changes := v_changes || jsonb_build_object('field', v_key, 'old', v_old->v_key, 'new', v_new->v_key);
        END IF;
    END LOOP;
    IF v_changes = '[]'::jsonb THEN RETURN NEW; END IF;

    SELECT nome_completo, tipo INTO v_nome, v_papel FROM public.perfis WHERE id = v_actor;

    FOR v_cli IN
        SELECT clinica_id FROM public.profissional_clinicas WHERE profissional_id = NEW.id AND ativo = true
    LOOP
        PERFORM public.registrar_atividade_dashboard(
            v_cli.clinica_id, 'profissional',
            'Profissional: ' || COALESCE(NEW.nome_completo, ''),
            COALESCE(v_nome, 'Usuário') || ' atualizou o profissional "' || COALESCE(NEW.nome_completo, '') || '".',
            jsonb_build_object(
                'entidade', 'Profissional', 'ator_nome', v_nome, 'ator_papel', v_papel,
                'registro_id', NEW.id, 'changes', v_changes
            ),
            v_actor
        );
    END LOOP;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_audit_perfil: %', SQLERRM;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
BEGIN
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.contas
        WHERE categoria = 'pacote'
          AND (metadata->>'pacote_contratado_id') = NEW.id::text
    ) THEN
        RETURN NEW;
    END IF;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    INSERT INTO public.contas (
        clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
        forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
        cliente_id, profissional_id, metadata
    ) VALUES (
        NEW.clinica_id, NEW.caixa_id,
        'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
        'Pagamento de pacote. Cliente: ' || COALESCE(v_cliente, 'N/A') ||
            CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
        NEW.valor_pago, 'receber', 'pacote',
        COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
        COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
        NEW.cliente_id, NEW.profissional_id,
        jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
    );

    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
        'R$ ' || NEW.valor_pago || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_titulo, 'Pacote') || ')',
        jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', NEW.valor_pago),
        NEW.profissional_id
    );
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente   TEXT;
    v_servico   TEXT;
    v_ja        NUMERIC;
    v_restante  NUMERIC;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        SELECT COALESCE(SUM(valor), 0) INTO v_ja
        FROM public.contas
        WHERE categoria = 'procedimento'
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento. Cliente: ' || COALESCE(v_cliente, 'N/A')
                || CASE WHEN v_ja > 0 THEN ' (restante após sinal)' ELSE '' END,
            v_restante, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || v_restante || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', v_restante),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        IF EXISTS (
            SELECT 1 FROM public.contas
            WHERE categoria = 'procedimento'
              AND (metadata->>'agendamento_id') = NEW.id::text
              AND (metadata->>'fase') = 'sinal'
        ) THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NULL,
            'Sinal: ' || COALESCE(v_servico, 'Serviço'),
            'Sinal pago online. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_pago, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'sinal')
        );
    END IF;
    RETURN NEW;
END;
$function$
;

-- Dados já gravados
UPDATE public.planos_assinatura
   SET descricao = replace(descricao, ' — ', ', ')
 WHERE descricao LIKE '%—%';

UPDATE public.contas
   SET descricao = replace(replace(descricao, ' — Cliente: ', '. Cliente: '), ' — ', ': ')
 WHERE descricao LIKE '%—%';

UPDATE public.dashboard_atividades
   SET titulo = replace(titulo, ' — ', ': ')
 WHERE titulo LIKE '%—%';


-- ============================================================================
-- >>> 20261125000000_cupons_duracao_planos.sql
-- ============================================================================
-- ===========================================================================
-- Cupons: duração do desconto e restrição por plano/ciclo (idempotente)
-- ---------------------------------------------------------------------------
--   • cupons.duracao_cobrancas: em quantas cobranças o desconto vale.
--     1 = só a primeira (comportamento antigo), N = as N primeiras,
--     NULL = todas enquanto a assinatura existir.
--   • cupons.planos_ids / cupons.ciclos: NULL = vale para todos.
--   • assinaturas_clinicas.cupom_*: cópia do desconto no momento da assinatura
--     (editar o cupom depois não muda o que a clínica já ganhou).
--   • cupons_aplicacoes: uma linha por cobrança descontada. A chave
--     gateway_payment_id impede descontar a mesma cobrança duas vezes
--     (subscription-create e o webhook podem ver a 1ª cobrança ao mesmo tempo).
-- ===========================================================================

ALTER TABLE public.cupons
    ADD COLUMN IF NOT EXISTS duracao_cobrancas INT DEFAULT 1,
    ADD COLUMN IF NOT EXISTS planos_ids UUID[],
    ADD COLUMN IF NOT EXISTS ciclos TEXT[];

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cupons_duracao_cobrancas_check') THEN
        ALTER TABLE public.cupons
            ADD CONSTRAINT cupons_duracao_cobrancas_check CHECK (duracao_cobrancas IS NULL OR duracao_cobrancas >= 1);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cupons_ciclos_check') THEN
        ALTER TABLE public.cupons
            ADD CONSTRAINT cupons_ciclos_check CHECK (ciclos IS NULL OR ciclos <@ ARRAY['mensal', 'semestral', 'anual']::text[]);
    END IF;
END $$;

ALTER TABLE public.assinaturas_clinicas
    ADD COLUMN IF NOT EXISTS cupom_id UUID REFERENCES public.cupons(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cupom_codigo TEXT,
    ADD COLUMN IF NOT EXISTS cupom_tipo TEXT,
    ADD COLUMN IF NOT EXISTS cupom_valor NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS cupom_cobrancas_restantes INT;

CREATE TABLE IF NOT EXISTS public.cupons_aplicacoes (
    gateway_payment_id TEXT PRIMARY KEY,
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cupom_id           UUID REFERENCES public.cupons(id) ON DELETE SET NULL,
    cupom_codigo       TEXT NOT NULL,
    valor_original     NUMERIC(10,2) NOT NULL,
    desconto           NUMERIC(10,2) NOT NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cupons_aplicacoes_clinica ON public.cupons_aplicacoes(clinica_id);

ALTER TABLE public.cupons_aplicacoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons aplicados: super_admin lê" ON public.cupons_aplicacoes;
CREATE POLICY "Cupons aplicados: super_admin lê" ON public.cupons_aplicacoes
    FOR SELECT TO authenticated USING (public.is_super_admin());

-- Validação para o preview no front. Agora considera o plano e o ciclo escolhidos
-- e devolve a duração. Não consome o cupom.
DROP FUNCTION IF EXISTS public.validar_cupom(text);
CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text, p_plano_id uuid DEFAULT NULL, p_ciclo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE c RECORD;
BEGIN
    SELECT * INTO c FROM public.cupons WHERE upper(codigo) = upper(btrim(p_codigo)) LIMIT 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); END IF;
    IF NOT c.ativo THEN RETURN jsonb_build_object('ok', false, 'motivo', 'inativo'); END IF;
    IF c.validade IS NOT NULL AND c.validade < current_date THEN RETURN jsonb_build_object('ok', false, 'motivo', 'expirado'); END IF;
    IF c.max_usos IS NOT NULL AND c.usos >= c.max_usos THEN RETURN jsonb_build_object('ok', false, 'motivo', 'esgotado'); END IF;
    IF p_plano_id IS NOT NULL AND c.planos_ids IS NOT NULL AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF p_ciclo IS NOT NULL AND c.ciclos IS NOT NULL AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'duracao', c.duracao_cobrancas);
END;
$$;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text, uuid, text) TO anon, authenticated;

-- ============================================================================
-- >>> 20261126000000_cliente_cancela_pacote.sql
-- ============================================================================
-- ============================================================================
-- Cliente cancela o próprio pacote
-- ----------------------------------------------------------------------------
-- A policy "Pcontr: admin atualiza" só deixa admin dar UPDATE em
-- pacotes_contratados, e o gatilho fn_guard_pacote_contratado barra o cliente
-- em qualquer UPDATE. Resultado: o "Cancelar pacote" da cliente não fazia nada
-- (o UPDATE afetava 0 linhas, sem erro).
--
-- Em vez de abrir o UPDATE para o cliente, o cancelamento passa por esta RPC,
-- que confere tudo no servidor:
--   * o contrato é da cliente logada;
--   * está ativo;
--   * nenhuma sessão foi realizada (sessoes_realizadas = 0 e nenhum
--     agendamento do pacote concluído).
-- Cancela também as sessões ainda abertas do pacote.
-- Devolve { ok, pago } para a tela avisar sobre o reembolso quando já foi pago.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cliente_cancelar_pacote(p_contrato UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c public.pacotes_contratados;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sem_login');
    END IF;

    SELECT * INTO c FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR c.cliente_id IS DISTINCT FROM auth.uid() THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF c.status <> 'ativo' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', c.status);
    END IF;

    IF COALESCE(c.sessoes_realizadas, 0) > 0
       OR EXISTS (SELECT 1 FROM public.agendamentos
                   WHERE pacote_contratado_id = c.id AND status = 'concluido') THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sessoes_realizadas');
    END IF;

    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE pacote_contratado_id = c.id
       AND status IN ('reservado', 'pendente', 'confirmado');

    UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = c.id;

    RETURN jsonb_build_object('ok', true, 'pago', COALESCE(c.pago, false) OR c.caixa_id IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.cliente_cancelar_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_cancelar_pacote(UUID) TO authenticated;

-- ============================================================================
-- >>> 20261127000000_seguranca_c01_vinculo.sql
-- ============================================================================
-- ============================================================================
-- Segurança C01: vínculo fabricado dava poder sobre o perfil de outra clínica
-- ----------------------------------------------------------------------------
-- Qualquer pessoa cria uma clínica pelo register_clinic_owner. Como admin dela,
-- podia:
--   * inserir em profissional_clinicas um vínculo para um usuário existente de
--     outra clínica (até com papel 'parceiro' e ativo = false, que não passa
--     pelos gatilhos de limite de plano nem de tipo); ou
--   * agendar um cliente qualquer.
-- Qualquer um dos dois satisfazia a policy "Perfis: admin atualiza membros e
-- clientes", e o fn_guard_perfil só travava id e tipo. Resultado: o admin
-- editava o perfil global da vítima (ativo, comissão, telefone, e-mail, CPF).
--
-- Correção:
-- 1. Vínculo novo em profissional_clinicas só pelo servidor (register_user_as_admin,
--    register_clinic_owner) ou pelo super admin. No UPDATE vindo do app, a pessoa
--    e a clínica do vínculo ficam travadas (o admin continua mudando papel,
--    permissões e ativo).
-- 2. O admin só edita o perfil de quem tem vínculo ATIVO com a clínica dele.
--    Agendamento deixa de dar esse poder (o app não edita perfil de cliente).
-- 3. E-mail e CPF são da própria pessoa: ninguém além dela e do super admin muda.
-- Testes: supabase/tests/seguranca_c01_vinculo.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. profissional_clinicas: sem vínculo criado pelo app
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_profissional_clinicas()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'Para incluir alguém na equipe, use o cadastro de profissional.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    NEW.profissional_id := OLD.profissional_id;
    NEW.clinica_id      := OLD.clinica_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_profissional_clinicas ON public.profissional_clinicas;
CREATE TRIGGER trg_aa_guard_profissional_clinicas
    BEFORE INSERT OR UPDATE ON public.profissional_clinicas
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_profissional_clinicas();

-- ----------------------------------------------------------------------------
-- 2. perfis: admin edita só membro ativo da própria clínica
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Perfis: admin atualiza membros e clientes" ON public.perfis;
DROP POLICY IF EXISTS "Perfis: admin atualiza membros da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin atualiza membros da clínica" ON public.perfis
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND pc.ativo
              AND public.is_clinic_admin(pc.clinica_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND pc.ativo
              AND public.is_clinic_admin(pc.clinica_id)
        )
    );

-- ----------------------------------------------------------------------------
-- 3. fn_guard_perfil: e-mail e CPF só pela própria pessoa
--    (mesmo corpo de 20261120000000_fase1_blindar.sql, mais o bloco novo)
-- ----------------------------------------------------------------------------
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- Editando o perfil de outra pessoa (admin da clínica): e-mail e CPF são
    -- dados de identidade da pessoa, valem em todas as clínicas.
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.email := OLD.email;
        NEW.cpf   := OLD.cpf;
    END IF;
    RETURN NEW;
END;
$$;

-- ============================================================================
-- >>> 20261127000100_seguranca_c03_c34_c35_agendamento.sql
-- ============================================================================
-- ============================================================================
-- Segurança C03, C34 e C35: agendamento criado ou alterado pela equipe
-- ----------------------------------------------------------------------------
-- O ramo da equipe no fn_guard_agendamento só zerava os campos de pagamento e
-- saía. Ficavam livres:
--   C03: status, valor e pacote no INSERT de quem não tem caixa. Ligando o
--        pacote pago de outro cliente, o gatilho de herança marcava o
--        atendimento como pago (e gerava comissão e pontos).
--   C34: profissional e serviço de outra clínica. Com a duração do serviço
--        esticada, a checagem de sobreposição (que olha todas as clínicas)
--        travava a agenda da outra clínica.
--   C35: pacote e cliente no UPDATE. O gatilho de sessões gastava uma sessão
--        do contrato a cada passagem para "concluido", sem olhar de quem era
--        o contrato e sem controle de repetição.
--
-- Correção:
-- 1. fn_guard_agendamento: para a equipe, serviço e profissional precisam ser
--    da clínica; pacote só do mesmo cliente e clínica, e ativo; o cliente do
--    atendimento não muda. Sem caixa, o INSERT nasce pendente/confirmado com o
--    preço vigente do serviço e sem comissão ou desconto.
-- 2. Herança do pago: só de contrato do mesmo cliente e clínica.
-- 3. Sessão do pacote: marca sessao_pacote_consumida no atendimento. Gasta uma
--    sessão quando entra em "concluido" (contrato certo, ativo e com saldo) e
--    devolve quando sai. Alternar o status não gasta de novo. De quebra,
--    concluir sessão com comissão parou de quebrar (ROUND com double).
-- 4. servicos.duracao_minutos entre 5 e 720.
-- Testes: supabase/tests/seguranca_c03_c34_c35_agendamento.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. fn_guard_agendamento
--    (corpo de 20261120000100_fase1_fix_vinculo.sql com o ramo da equipe novo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION 'Não é permitido mover um agendamento para outra clínica.';
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff THEN
        -- Serviço e profissional precisam ser desta clínica.
        IF TG_OP = 'INSERT' OR NEW.servico_id IS DISTINCT FROM OLD.servico_id THEN
            SELECT clinica_id INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
            IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
                RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
            END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id THEN
            IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
                RAISE EXCEPTION 'Profissional não atende nesta clínica.';
            END IF;
        END IF;

        -- O cliente do atendimento não muda depois de criado.
        IF TG_OP = 'UPDATE' THEN
            NEW.cliente_id := OLD.cliente_id;
        END IF;

        -- Pacote só do mesmo cliente e da mesma clínica, e ativo.
        IF NEW.pacote_contratado_id IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id) THEN
            SELECT cliente_id, clinica_id, status INTO v_ctr
              FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
            IF NOT FOUND OR v_ctr.cliente_id IS DISTINCT FROM NEW.cliente_id
               OR v_ctr.clinica_id IS DISTINCT FROM NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
                RAISE EXCEPTION 'Pacote inválido para este agendamento.';
            END IF;
        END IF;

        IF v_caixa THEN
            RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            NEW.pago                  := OLD.pago;
            NEW.valor_pago            := OLD.valor_pago;
            NEW.data_pagamento        := OLD.data_pagamento;
            NEW.forma_pagamento       := OLD.forma_pagamento;
            NEW.parcelas              := OLD.parcelas;
            NEW.convenio_nome         := OLD.convenio_nome;
            NEW.pagamento_tipo        := OLD.pagamento_tipo;
            NEW.caixa_id              := OLD.caixa_id;
            NEW.valor_total           := OLD.valor_total;
            NEW.valor_original        := OLD.valor_original;
            NEW.valor_comissao        := OLD.valor_comissao;
            NEW.desconto_valor        := OLD.desconto_valor;
            NEW.desconto_tipo         := OLD.desconto_tipo;
            NEW.desconto_motivo       := OLD.desconto_motivo;
            NEW.desconto_aplicado_por := OLD.desconto_aplicado_por;
            NEW.desconto_aplicado_em  := OLD.desconto_aplicado_em;
        ELSE
            -- Sem caixa: o atendimento nasce aberto, com o preço do serviço.
            IF NEW.status IS NULL OR NEW.status NOT IN ('pendente', 'confirmado') THEN
                NEW.status := 'pendente';
            END IF;
            NEW.valor_total := CASE WHEN NEW.pacote_contratado_id IS NOT NULL THEN 0
                                    ELSE public.fn_preco_vigente_servico(NEW.servico_id) END;
            NEW.pago                  := false;
            NEW.valor_pago            := 0;
            NEW.data_pagamento        := NULL;
            NEW.forma_pagamento       := NULL;
            NEW.parcelas              := 1;
            NEW.convenio_nome         := NULL;
            NEW.caixa_id              := NULL;
            NEW.pagamento_tipo        := NULL;
            NEW.valor_original        := NULL;
            NEW.valor_comissao        := 0;
            NEW.desconto_valor        := 0;
            NEW.desconto_tipo         := NULL;
            NEW.desconto_motivo       := NULL;
            NEW.desconto_aplicado_por := NULL;
            NEW.desconto_aplicado_em  := NULL;
            NEW.reembolso_pendente    := false;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este agendamento.';
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION 'Serviço indisponível nesta clínica.';
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.';
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION 'Pacote inválido para este agendamento.';
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW.pago                  := false;
    NEW.valor_pago            := 0;
    NEW.data_pagamento        := NULL;
    NEW.forma_pagamento       := NULL;
    NEW.parcelas              := 1;
    NEW.convenio_nome         := NULL;
    NEW.caixa_id              := NULL;
    NEW.pagamento_tipo        := NULL;
    NEW.valor_original        := NULL;
    NEW.valor_comissao        := 0;
    NEW.desconto_valor        := 0;
    NEW.desconto_tipo         := NULL;
    NEW.desconto_motivo       := NULL;
    NEW.desconto_aplicado_por := NULL;
    NEW.desconto_aplicado_em  := NULL;
    NEW.reembolso_pendente    := false;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Herança do pago: só de contrato do mesmo cliente e clínica
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_agendamento_herda_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_pago BOOLEAN;
BEGIN
    IF NEW.pacote_contratado_id IS NOT NULL AND (NEW.pago = false OR NEW.pago IS NULL) THEN
        SELECT pago INTO v_pago FROM public.pacotes_contratados
         WHERE id = NEW.pacote_contratado_id
           AND cliente_id = NEW.cliente_id
           AND clinica_id = NEW.clinica_id;
        IF v_pago THEN
            NEW.pago := true;
            NEW.data_pagamento := COALESCE(NEW.data_pagamento, now());
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 3. Sessão do pacote: uma por atendimento, devolvida ao desfazer
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS sessao_pacote_consumida BOOLEAN NOT NULL DEFAULT false;

-- Atendimentos já concluídos com pacote já gastaram a sessão. Os gatilhos
-- ficam desligados só nesta atualização (ela não muda nada além da marca).
ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
UPDATE public.agendamentos
   SET sessao_pacote_consumida = true
 WHERE status = 'concluido' AND pacote_contratado_id IS NOT NULL AND NOT sessao_pacote_consumida;
ALTER TABLE public.agendamentos ENABLE TRIGGER USER;

-- Decide a marca (ninguém escreve nela direto). Roda depois da guarda (aa).
CREATE OR REPLACE FUNCTION public.fn_marcar_sessao_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.sessao_pacote_consumida := false;
        RETURN NEW;
    END IF;

    NEW.sessao_pacote_consumida := OLD.sessao_pacote_consumida;

    IF OLD.sessao_pacote_consumida THEN
        IF NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id THEN
            RAISE EXCEPTION 'Desfaça a conclusão antes de trocar o pacote deste atendimento.';
        END IF;
        IF NEW.status IS DISTINCT FROM 'concluido' THEN
            NEW.sessao_pacote_consumida := false;
        END IF;
    ELSIF NEW.status = 'concluido' AND OLD.status IS DISTINCT FROM 'concluido'
          AND NEW.pacote_contratado_id IS NOT NULL THEN
        NEW.sessao_pacote_consumida := EXISTS (
            SELECT 1 FROM public.pacotes_contratados
             WHERE id = NEW.pacote_contratado_id
               AND cliente_id = NEW.cliente_id
               AND clinica_id = NEW.clinica_id
               AND status = 'ativo'
               AND sessoes_realizadas < sessoes_totais
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ab_marcar_sessao_pacote ON public.agendamentos;
CREATE TRIGGER trg_ab_marcar_sessao_pacote
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_marcar_sessao_pacote();

-- Gasta ou devolve a sessão conforme a marca mudou.
CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF NEW.sessao_pacote_consumida AND NOT OLD.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa). O % vem do
        -- PROFISSIONAL que realizou a sessão (ver 0018), não do pacote.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.perfis WHERE id = NEW.profissional_id;

        -- v_pct é double precision: sem o cast para numeric, o ROUND(x, 2)
        -- não existe e concluir a sessão quebrava sempre que havia comissão.
        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND(((v_valor / v_total) * v_pct / 100)::numeric, 2)
            WHERE id = NEW.id;
        END IF;
    ELSIF OLD.sessao_pacote_consumida AND NOT NEW.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = GREATEST(sessoes_realizadas - 1, 0),
            status = CASE WHEN status = 'finalizado' THEN 'ativo' ELSE status END
        WHERE id = OLD.pacote_contratado_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 4. Duração do serviço com limite (NOT VALID: não reprova dados antigos)
-- ----------------------------------------------------------------------------
ALTER TABLE public.servicos DROP CONSTRAINT IF EXISTS chk_servicos_duracao;
ALTER TABLE public.servicos
    ADD CONSTRAINT chk_servicos_duracao
    CHECK (duracao_minutos IS NULL OR duracao_minutos BETWEEN 5 AND 720) NOT VALID;

-- ============================================================================
-- >>> 20261127000200_seguranca_c12_c32_registros_cliente.sql
-- ============================================================================
-- ============================================================================
-- Segurança C12 e C32: termo, fotos e ficha só para cliente da clínica
-- ----------------------------------------------------------------------------
-- C32: membro de qualquer clínica gravava em termos_assinados um termo
--      "assinado" para qualquer pessoa, com a data que quisesse, e a pessoa
--      não conseguia apagar. fotos_sessoes tinha o mesmo furo.
-- C12: qualquer cliente criava ficha de anamnese em qualquer clínica, ligada
--      ao atendimento de outro paciente.
--
-- Correção:
-- 1. Cliente da clínica = tem agendamento, pacote ou lista de espera nela. Termo, álbum e
--    ficha só são criados para cliente da clínica; o atendimento informado
--    precisa ser dessa clínica e desse cliente; o profissional, membro dela.
-- 2. Depois de criado, o registro não muda de clínica nem de cliente. Troca
--    de atendimento passa pela mesma checagem.
-- 3. Termo: assinado_em e criado_em são sempre a hora da gravação.
-- 4. Ficha: só a equipe cria (o cliente continua preenchendo a parte dele).
-- Testes: supabase/tests/seguranca_c12_c32_registros_cliente.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Checagem comum
-- ----------------------------------------------------------------------------
-- Usa public.fn_cliente_da_clinica(clinica, cliente) de
-- 20261120040000_fase1_dados_publicos.sql (agendamento, pacote ou lista de espera).

-- Valida o vínculo de um registro clínico. Só para pedidos do app; o servidor
-- e o super admin passam direto.
CREATE OR REPLACE FUNCTION public.fn_checar_registro_cliente(
    p_op TEXT,
    p_clinica UUID, p_cliente UUID, p_agendamento UUID, p_profissional UUID,
    p_old_agendamento UUID, p_old_profissional UUID)
RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_op = 'INSERT' AND NOT public.fn_cliente_da_clinica(p_clinica, p_cliente) THEN
        RAISE EXCEPTION 'Esta pessoa não é cliente desta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_agendamento IS NOT NULL
       AND (p_op = 'INSERT' OR p_agendamento IS DISTINCT FROM p_old_agendamento)
       AND NOT EXISTS (SELECT 1 FROM public.agendamentos
                        WHERE id = p_agendamento AND clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Atendimento não é deste cliente nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_profissional IS NOT NULL
       AND (p_op = 'INSERT' OR p_profissional IS DISTINCT FROM p_old_profissional)
       AND NOT public.fn_profissional_atende(p_profissional, p_clinica) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checar_registro_cliente(TEXT, UUID, UUID, UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_checar_registro_cliente(TEXT, UUID, UUID, UUID, UUID, UUID, UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. termos_assinados
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_termo_assinado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.assinado_em := OLD.assinado_em;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.assinado_em := now();
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_termo_assinado ON public.termos_assinados;
CREATE TRIGGER trg_aa_guard_termo_assinado
    BEFORE INSERT OR UPDATE ON public.termos_assinados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_termo_assinado();

-- ----------------------------------------------------------------------------
-- 3. fotos_sessoes
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_foto_sessao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_foto_sessao ON public.fotos_sessoes;
CREATE TRIGGER trg_aa_guard_foto_sessao
    BEFORE INSERT OR UPDATE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_foto_sessao();

-- ----------------------------------------------------------------------------
-- 4. fichas_anamnese: só a equipe cria; vínculo checado
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Fichas: criar" ON public.fichas_anamnese;
CREATE POLICY "Fichas: criar" ON public.fichas_anamnese
    FOR INSERT TO authenticated
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.fn_guard_ficha_vinculo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.clinica_id := OLD.clinica_id;
        NEW.cliente_id := OLD.cliente_id;
        NEW.criado_em := OLD.criado_em;
        PERFORM public.fn_checar_registro_cliente('UPDATE', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, OLD.agendamento_id, OLD.profissional_id);
    ELSE
        NEW.criado_em := now();
        PERFORM public.fn_checar_registro_cliente('INSERT', NEW.clinica_id, NEW.cliente_id,
            NEW.agendamento_id, NEW.profissional_id, NULL, NULL);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_aa_guard_ficha_vinculo ON public.fichas_anamnese;
CREATE TRIGGER trg_aa_guard_ficha_vinculo
    BEFORE INSERT OR UPDATE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_ficha_vinculo();

-- ============================================================================
-- >>> 20261127000300_seguranca_c36_pacote_membro.sql
-- ============================================================================
-- ============================================================================
-- Segurança C36: membro sem caixa não cria contrato de pacote pago
-- ----------------------------------------------------------------------------
-- A policy "Pcontr: cliente contrata" deixa qualquer pessoa gravar contrato
-- para si mesma. A guarda deixava qualquer membro da clínica passar direto:
-- um profissional sem caixa gravava para si um contrato já pago, com valor e
-- sessões à vontade. A fidelidade dava pontos pelo valor (resgatáveis em
-- recompensas da clínica) e nada entrava no caixa, que só lança no UPDATE.
--
-- Correção:
-- 1. Só quem tem caixa (o admin tem) fica livre do modelo do pacote no
--    INSERT. Os demais, membros ou clientes, seguem o modelo: valor, sessões
--    e comissão vêm dele.
-- 2. Nenhum contrato nasce pago pelo app. O pagamento é registrado depois
--    (UPDATE do admin), o que gera o lançamento no caixa.
-- Testes: supabase/tests/seguranca_c36_pacote_membro.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_guard_pacote_contratado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_tpl RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Quem tem caixa (inclui o admin) define valores; o pagamento, não.
    IF public.has_permissao(NEW.clinica_id, 'caixa') THEN
        IF TG_OP = 'INSERT' THEN
            NEW.pago     := false;
            NEW.pago_em  := NULL;
            NEW.caixa_id := NULL;
        END IF;
        RETURN NEW;
    END IF;

    -- Os demais (cliente ou membro sem caixa): só contratar para si, pelo modelo.
    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Sem permissão para alterar este contrato.';
    END IF;

    SELECT clinica_id, ativo, valor_total, valor_promocional, data_inicio_promocao,
           data_fim_promocao, quantidade_sessoes, comissao_percentual
      INTO v_tpl
      FROM public.pacotes_templates WHERE id = NEW.template_id;
    IF NOT FOUND OR v_tpl.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_tpl.ativo THEN
        RAISE EXCEPTION 'Pacote indisponível nesta clínica.';
    END IF;

    NEW.valor_pago          := public.fn_promo_vigente(v_tpl.valor_total, v_tpl.valor_promocional,
                                                       v_tpl.data_inicio_promocao, v_tpl.data_fim_promocao);
    NEW.sessoes_totais      := v_tpl.quantidade_sessoes;
    NEW.sessoes_realizadas  := 0;
    NEW.status              := 'ativo';
    NEW.pago                := false;
    NEW.pago_em             := NULL;
    NEW.caixa_id            := NULL;
    NEW.forma_pagamento     := NULL;
    NEW.parcelas            := 1;
    NEW.comissao_percentual := COALESCE(v_tpl.comissao_percentual, 0);
    RETURN NEW;
END;
$$;

-- ============================================================================
-- >>> 20261127000400_seguranca_c05_resgate_concorrente.sql
-- ============================================================================
-- ============================================================================
-- Segurança C05: resgates de pontos ao mesmo tempo não gastam além do saldo
-- ----------------------------------------------------------------------------
-- fidelidade_resgatar lia o saldo sem trava. Vários resgates em paralelo do
-- mesmo cliente liam o mesmo saldo, todos passavam e o saldo ficava negativo.
--
-- Correção: antes de ler o saldo, o resgate pega uma trava da transação
-- (advisory lock) do par clínica + cliente. O resto da função é o mesmo de
-- 20261120000000_fase1_blindar.sql.
-- Testes: supabase/tests/seguranca_c05_resgate_concorrente.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR auth.uid() = p_cliente OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    -- Um resgate por vez para o mesmo cliente nesta clínica: quem chega
    -- depois espera o primeiro terminar e já lê o saldo com o débito dele.
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));
    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;
        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
           OR COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            WHEN 'produto_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ============================================================================
-- >>> 20261127000500_seguranca_c24_c25_venda_produto.sql
-- ============================================================================
-- ============================================================================
-- Segurança C24 e C25: venda de produto presa à clínica, ao estoque e ao preço
-- ----------------------------------------------------------------------------
-- C24: a policy de INSERT em vendas_produtos só olhava a clinica_id da venda.
--      O gatilho fn_processar_venda_produto mexia no estoque pelo produto_id,
--      então o admin de qualquer clínica baixava ou subia o estoque de produto
--      de outra clínica.
-- C25: quantidade e valor_total vinham do navegador sem checagem. Quantidade
--      negativa subia o estoque e valor_total inventado dava pontos de
--      fidelidade por esse valor.
--
-- Correção:
-- 1. Guarda BEFORE INSERT (pedidos do app):
--    * produto, caixa e profissional precisam ser da clínica da venda;
--    * quantidade entre 1 e o estoque atual (linha do produto travada);
--    * valor_unitario é o preco_venda do cadastro e valor_total é
--      quantidade x valor_unitario (o que a tela já fazia);
--    * usuario_id é quem registrou e criado_em é a hora da gravação.
-- 2. O gatilho de processamento só mexe no produto da própria clínica.
-- 3. CHECKs de quantidade e valores (NOT VALID: não reprova dados antigos).
-- Testes: supabase/tests/seguranca_c24_c25_venda_produto.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Guarda
-- ----------------------------------------------------------------------------
-- Lê e trava a linha do produto (quem vende não tem UPDATE em produtos).
CREATE OR REPLACE FUNCTION public.fn_produto_para_venda(p_produto UUID)
RETURNS TABLE (clinica_id UUID, preco_venda NUMERIC, estoque_atual INT)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.clinica_id, p.preco_venda, COALESCE(p.estoque_atual, 0)
      FROM public.produtos p WHERE p.id = p_produto
       FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION public.fn_produto_para_venda(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_produto_para_venda(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_caixa_da_clinica(p_caixa UUID, p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.caixas WHERE id = p_caixa AND clinica_id = p_clinica);
$$;
REVOKE ALL ON FUNCTION public.fn_caixa_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_caixa_da_clinica(UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_venda_produto()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_prod RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_prod FROM public.fn_produto_para_venda(NEW.produto_id);
    IF NOT FOUND OR v_prod.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
        RAISE EXCEPTION 'Produto não é desta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.fn_caixa_da_clinica(NEW.caixa_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Caixa não é desta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.profissional_id IS NOT NULL
       AND NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION 'Profissional não atende nesta clínica.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.quantidade IS NULL OR NEW.quantidade < 1 OR NEW.quantidade > v_prod.estoque_atual THEN
        RAISE EXCEPTION 'Quantidade inválida para o estoque deste produto.' USING ERRCODE = 'check_violation';
    END IF;

    NEW.valor_unitario := v_prod.preco_venda;
    NEW.valor_total    := ROUND(NEW.quantidade * v_prod.preco_venda, 2);
    NEW.usuario_id     := auth.uid();
    NEW.criado_em      := now();
    NEW.comissao_aplicada      := 0;
    NEW.valor_comissao_bruta   := 0;
    NEW.valor_comissao_liquida := 0;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aa_guard_venda_produto ON public.vendas_produtos;
CREATE TRIGGER trg_aa_guard_venda_produto
    BEFORE INSERT ON public.vendas_produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_venda_produto();

-- ----------------------------------------------------------------------------
-- 2. Processamento: só o produto da própria clínica
--    (corpo do baseline com o filtro clinica_id nas leituras e no UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_venda_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_produto TEXT;
    v_estoque INT;
    v_minimo INT;
    v_pct DECIMAL;
    v_com DECIMAL;
    v_net DECIMAL;
BEGIN
    SELECT nome, estoque_atual, estoque_minimo, comissao_percentual
        INTO v_produto, v_estoque, v_minimo, v_pct
    FROM public.produtos WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Produto não é desta clínica.';
    END IF;

    IF NEW.profissional_id IS NOT NULL THEN
        v_com := (NEW.valor_total * COALESCE(v_pct, 0)) / 100;
        v_net := NEW.valor_total - v_com;
    ELSE
        v_com := 0; v_net := NEW.valor_total;
    END IF;

    UPDATE public.vendas_produtos
        SET valor_comissao_bruta = v_com, valor_comissao_liquida = v_net
        WHERE id = NEW.id;

    UPDATE public.produtos
        SET estoque_atual = COALESCE(estoque_atual, 0) - NEW.quantidade
        WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;

    INSERT INTO public.historico_estoque (
        produto_id, clinica_id, tipo_movimentacao, quantidade, motivo, criado_por
    ) VALUES (
        NEW.produto_id, NEW.clinica_id, 'saida', NEW.quantidade,
        'Venda direta (Ref: ' || NEW.id || ')', NEW.profissional_id
    );

    INSERT INTO public.contas (
        clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
        categoria, forma_pagamento, cliente_id, profissional_id,
        data_vencimento, data_pagamento, caixa_id, metadata
    ) VALUES (
        NEW.clinica_id,
        'Venda: ' || COALESCE(v_produto, 'Produto'),
        'Venda de ' || NEW.quantidade || ' unid. (comissão ' || COALESCE(v_pct, 0) || '%)',
        NEW.valor_total, 'receber', 'pago', 'venda_produto',
        NEW.forma_pagamento, NEW.cliente_id, NEW.profissional_id,
        CURRENT_DATE, now(), NEW.caixa_id,
        jsonb_build_object('venda_id', NEW.id, 'tipo', 'venda_produto', 'produto_id', NEW.produto_id)
    );

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'venda', 'Venda',
        'Produto ' || COALESCE(v_produto, 'Indefinido') || ' vendido por R$ ' || NEW.valor_total,
        jsonb_build_object('venda_id', NEW.id, 'produto', v_produto)
    );

    IF (v_estoque - NEW.quantidade <= v_minimo) THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Estoque baixo!',
            'O produto ' || v_produto || ' atingiu estoque crítico (' ||
            (v_estoque - NEW.quantidade) || ' un).',
            'estoque_baixo'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- 3. CHECKs
-- ----------------------------------------------------------------------------
ALTER TABLE public.vendas_produtos DROP CONSTRAINT IF EXISTS chk_vendas_quantidade;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_quantidade CHECK (quantidade > 0) NOT VALID;
ALTER TABLE public.vendas_produtos DROP CONSTRAINT IF EXISTS chk_vendas_valores;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_valores CHECK (valor_unitario >= 0 AND valor_total >= 0) NOT VALID;

-- ============================================================================
-- >>> 20261127000600_seguranca_c06_c13_c15_pagamentos.sql
-- ============================================================================
-- ============================================================================
-- Segurança C06, C13 e C15: resgate pelo caixa e pagamento online coerente
-- ----------------------------------------------------------------------------
-- C06: fidelidade_resgatar aceitava qualquer membro da clínica. Como roda
--      como dono, a regra do caixa da guarda não valia: um profissional sem
--      caixa gastava pontos do cliente e dava desconto no agendamento dele.
-- C13: o pagamento online (cartão na hora ou PIX pelo webhook) gravava
--      pago=true e status='confirmado' sem olhar o status atual, e voltava
--      a confirmar agendamento cancelado, ausente ou concluído.
-- C15: estorno ou chargeback no Asaas só marcava a transação. O agendamento
--      seguia pago, com a entrada no caixa e os pontos de fidelidade.
--
-- Correção:
-- 1. fidelidade_resgatar: em nome de outra pessoa, só com permissão de caixa.
-- 2. fn_pagamento_confirmar(transação): só confirma agendamento pendente ou
--    confirmado; nos outros casos não mexe no status e marca
--    reembolso_pendente. Idempotente.
-- 3. fn_pagamento_estornar(transação): marca a transação estornada, desfaz o
--    pagamento do agendamento, lança o estorno no caixa e tira os pontos do
--    atendimento. Idempotente.
-- 4. O caixa do agendamento (pagamento final e sinal) desconta estornos, para
--    um novo pagamento depois do estorno voltar a lançar.
-- As duas funções novas são só das Edge Functions (service_role).
-- Testes: supabase/tests/seguranca_c06_c13_c15_pagamentos.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Resgate (corpo de 20261127000400 com a nova regra de permissão)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
BEGIN
    -- O próprio cliente resgata; em nome dele, só quem tem caixa.
    IF NOT (auth.uid() = p_cliente
            OR public.has_permissao(p_clinica, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));
    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;
        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0
           OR COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            WHEN 'produto_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Confirmação do pagamento online
-- ----------------------------------------------------------------------------
-- Devolve true quando o agendamento ficou com o pagamento; false quando o
-- agendamento não estava ativo (fica marcado para a clínica devolver).
CREATE OR REPLACE FUNCTION public.fn_pagamento_confirmar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx public.pagamentos_transacoes;
    v_ag public.agendamentos;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada.'; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'confirmado'
     WHERE id = v_tx.id AND status <> 'confirmado';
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

    UPDATE public.agendamentos
       SET forma_pagamento = v_tx.metodo,
           parcelas        = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
           data_pagamento  = now(),
           valor_pago      = v_tx.valor,
           pagamento_tipo  = v_tx.tipo,
           pago            = CASE WHEN v_tx.tipo = 'total' THEN true ELSE pago END,
           status          = CASE WHEN v_tx.tipo = 'total' THEN 'confirmado' ELSE status END
     WHERE id = v_ag.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_confirmar(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_confirmar(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Estorno ou chargeback
-- ----------------------------------------------------------------------------
-- Devolve true quando estornou agora; false se a transação já estava estornada.
CREATE OR REPLACE FUNCTION public.fn_pagamento_estornar(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx       public.pagamentos_transacoes;
    v_ag       public.agendamentos;
    v_liquido  NUMERIC;
    v_estorno  NUMERIC;
    v_pontos   INT;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada.'; END IF;
    IF v_tx.status = 'estornado' THEN RETURN false; END IF;

    UPDATE public.pagamentos_transacoes SET status = 'estornado' WHERE id = v_tx.id;
    -- Só desfaz o agendamento se o dinheiro tinha entrado.
    IF v_tx.status <> 'confirmado' OR v_tx.agendamento_id IS NULL THEN RETURN true; END IF;

    SELECT * INTO v_ag FROM public.agendamentos
     WHERE id = v_tx.agendamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    IF NOT FOUND THEN RETURN true; END IF;

    UPDATE public.agendamentos
       SET valor_pago         = GREATEST(COALESCE(valor_pago, 0) - v_tx.valor, 0),
           pago               = CASE WHEN v_tx.tipo = 'total' THEN false ELSE pago END,
           status             = CASE WHEN v_tx.tipo = 'total' AND status = 'confirmado'
                                     THEN 'pendente' ELSE status END,
           data_pagamento     = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE data_pagamento END,
           forma_pagamento    = CASE WHEN COALESCE(valor_pago, 0) - v_tx.valor <= 0 THEN NULL ELSE forma_pagamento END,
           reembolso_pendente = false
     WHERE id = v_ag.id;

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

-- ----------------------------------------------------------------------------
-- 4. Caixa do agendamento desconta estornos
--    (corpos de 20261122030000_textos_sem_travessao.sql; muda só o que já
--    entrou: procedimento menos estorno)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_venda_agendamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente   TEXT;
    v_servico   TEXT;
    v_ja        NUMERIC;
    v_restante  NUMERIC;
BEGIN
    IF (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL))
        OR (NEW.status = 'concluido' AND (OLD.status != 'concluido' OR OLD.status IS NULL)) THEN

        -- Pacotes são pagos no contrato (uma vez). A sessão não lança no caixa.
        IF NEW.pacote_contratado_id IS NOT NULL THEN
            RETURN NEW;
        END IF;

        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0) INTO v_ja
        FROM public.contas
        WHERE categoria IN ('procedimento', 'estorno')
          AND (metadata->>'agendamento_id') = NEW.id::text;

        v_restante := COALESCE(NEW.valor_total, 0) - v_ja;
        IF v_restante <= 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Atendimento: ' || COALESCE(v_servico, 'Serviço'),
            'Pagamento de agendamento. Cliente: ' || COALESCE(v_cliente, 'N/A')
                || CASE WHEN v_ja > 0 THEN ' (restante após sinal)' ELSE '' END,
            v_restante, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'final')
        );

        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento Recebido',
            'R$ ' || v_restante || ' de ' || COALESCE(v_cliente, 'Cliente') ||
            ' (' || COALESCE(v_servico, 'Serviço') || ')',
            jsonb_build_object('agendamento_id', NEW.id, 'valor', v_restante),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_registrar_sinal_online()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cliente TEXT;
    v_servico TEXT;
    v_ja      NUMERIC;
BEGIN
    IF NEW.pagamento_tipo = 'sinal'
       AND COALESCE(NEW.valor_pago, 0) > 0
       AND NEW.pago = false
       AND COALESCE(OLD.valor_pago, 0) IS DISTINCT FROM COALESCE(NEW.valor_pago, 0)
       AND NEW.pacote_contratado_id IS NULL THEN

        -- Já há sinal no caixa (descontados os estornos): não lança de novo.
        SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0) INTO v_ja
        FROM public.contas
        WHERE categoria IN ('procedimento', 'estorno')
          AND (metadata->>'agendamento_id') = NEW.id::text;
        IF v_ja > 0 THEN
            RETURN NEW;
        END IF;

        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
        SELECT nome INTO v_servico FROM public.servicos WHERE id = NEW.servico_id;

        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            NEW.clinica_id, NULL,
            'Sinal: ' || COALESCE(v_servico, 'Serviço'),
            'Sinal pago online. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            NEW.valor_pago, 'receber', 'procedimento',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            COALESCE(NEW.data_pagamento, CURRENT_TIMESTAMP),
            NEW.cliente_id,
            jsonb_build_object('agendamento_id', NEW.id, 'origem', 'agendamento_trigger', 'fase', 'sinal')
        );
    END IF;
    RETURN NEW;
END;
$function$;

-- ============================================================================
-- >>> 20261127000700_promocao_produto.sql
-- ============================================================================
-- ============================================================================
-- Promoção em produto: preço promocional com prazo ou sem prazo
-- ----------------------------------------------------------------------------
-- Igual aos serviços: preco_promocional com data_inicio_promocao e
-- data_fim_promocao opcionais. Sem início, vale desde já; sem fim, não expira.
-- A guarda da venda (C24/C25) passa a usar o preço que estiver valendo
-- (fn_promo_vigente, a mesma regra dos serviços).
-- Testes: supabase/tests/promocao_produto.sql
-- ============================================================================

ALTER TABLE public.produtos
    ADD COLUMN IF NOT EXISTS preco_promocional    DECIMAL(10,2),
    ADD COLUMN IF NOT EXISTS data_inicio_promocao TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS data_fim_promocao    TIMESTAMPTZ;

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_promocao;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_promocao CHECK (
        (preco_promocional IS NULL OR (preco_promocional > 0 AND preco_promocional < preco_venda))
        AND (data_inicio_promocao IS NULL OR data_fim_promocao IS NULL
             OR data_fim_promocao >= data_inicio_promocao)
    );

-- Preço da venda: o promocional quando estiver valendo. A coluna devolvida
-- continua chamada preco_venda para a guarda não mudar.
CREATE OR REPLACE FUNCTION public.fn_produto_para_venda(p_produto UUID)
RETURNS TABLE (clinica_id UUID, preco_venda NUMERIC, estoque_atual INT)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.clinica_id,
           public.fn_promo_vigente(p.preco_venda, p.preco_promocional,
                                   p.data_inicio_promocao, p.data_fim_promocao),
           COALESCE(p.estoque_atual, 0)
      FROM public.produtos p WHERE p.id = p_produto
       FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION public.fn_produto_para_venda(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_produto_para_venda(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261127000800_seguranca_c29_c04_c08_c02_identidade.sql
-- ============================================================================
-- ============================================================================
-- Segurança C29, C04, C08 e C02: identidade da conta
-- ----------------------------------------------------------------------------
-- C29: o cliente trocava o próprio perfis.email ou telefone pelo de outra
--      pessoa. O UNIQUE de e-mail diferenciava maiúsculas, então a cópia
--      passava, e a busca da equipe achava o cliente no lugar da vítima.
-- C04: atualizar_ultimo_login(id) gravava ativo=true para qualquer id, até
--      sem login, desfazendo bloqueio e exclusão de conta.
-- C08: register_clinic_owner e register_user_as_admin conferiam o e-mail
--      diferenciando maiúsculas e espaços e criavam uma segunda conta para o
--      mesmo endereço.
-- C02: profissional inativado (perfis.ativo=false) seguia membro da clínica
--      no banco; só o app o desconectava.
--
-- Correção:
-- 1. fn_guard_perfil: pelo app, ninguém troca perfis.email (a troca vai pelo
--    login, que confirma o novo endereço) e o telefone não pode ser de outra
--    conta. A troca confirmada em auth.users passa para o perfil.
-- 2. E-mail único sem diferença de maiúsculas (índice em lower(email)).
-- 3. atualizar_ultimo_login: só a própria conta, sem mexer em ativo; anônimo
--    não executa.
-- 4. Cadastros por SQL gravam o e-mail em minúsculas e sem espaços e
--    recusam endereço já usado em qualquer grafia.
-- 5. is_clinic_member, is_clinic_admin e has_permissao exigem perfil ativo.
--
-- Fica para depois: o cadastro por SQL ainda nasce com e-mail confirmado.
-- Confirmar por e-mail depende do envio de e-mails (Resend), já planejado.
-- Testes: supabase/tests/seguranca_c29_c04_c08_c02_identidade.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Perfil: e-mail e telefone
-- ----------------------------------------------------------------------------
-- Telefone já usado por outra conta (compara só os dígitos).
CREATE OR REPLACE FUNCTION public.fn_telefone_em_uso(p_telefone TEXT, p_perfil UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT length(regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g')) >= 8
       AND EXISTS (
           SELECT 1 FROM public.perfis p
            WHERE p.id <> p_perfil
              AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g')
                  = regexp_replace(p_telefone, '\D', '', 'g'));
$$;
REVOKE ALL ON FUNCTION public.fn_telefone_em_uso(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_telefone_em_uso(TEXT, UUID) TO authenticated, service_role;

-- Mesmo corpo de 20261127000000_seguranca_c01_vinculo.sql, com e-mail sempre
-- preso pelo app e telefone sem repetir outra conta.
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

    -- Cliente/profissional editando a si mesmo não mexe em comissão, status
    -- nem nas observações internas da clínica.
    IF OLD.id = auth.uid() AND OLD.tipo IN ('cliente', 'profissional') THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION 'Este telefone já está em uso em outra conta.' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- Troca de e-mail confirmada no login acompanha o perfil.
CREATE OR REPLACE FUNCTION public.fn_sincronizar_email_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
        UPDATE public.perfis SET email = NEW.email WHERE id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sincronizar_email_perfil() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
    AFTER UPDATE OF email ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_sincronizar_email_perfil();

-- ----------------------------------------------------------------------------
-- 2. E-mail único sem diferença de maiúsculas
--    Se falhar, já há dois perfis com o mesmo e-mail em grafias diferentes:
--    SELECT lower(email), count(*) FROM public.perfis GROUP BY 1 HAVING count(*) > 1;
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_perfis_email_lower ON public.perfis (lower(email));

-- ----------------------------------------------------------------------------
-- 3. atualizar_ultimo_login: só a própria conta, sem reativar
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.atualizar_ultimo_login(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.perfis SET ultimo_login = now()
     WHERE id = auth.uid() AND id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.atualizar_ultimo_login(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_ultimo_login(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Cadastros por SQL: e-mail normalizado
--    (corpos de 20261119000000_baseline.sql e
--    20261121000000_fase1_cadastro_seguro.sql; muda só o e-mail)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 14
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION 'Senha precisa ter ao menos 6 caracteres.';
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION 'Slug da clínica obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION 'Slug % já está em uso. Escolha outro.', p_clinica_slug;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION 'Plano selecionado inválido.';
    END IF;

    -- 1. Cria auth.user
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        v_email,
        crypt(p_owner_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, v_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    v_trial_ate := now() + (p_trial_dias || ' days')::interval;
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_email   TEXT := lower(btrim(p_email));
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION 'Tipo de usuário não permitido: %', p_tipo
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION 'Sem permissão para cadastrar usuário nesta clínica.'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION 'Papel não permitido: %', p_papel
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;

    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        v_email,
        crypt(p_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, v_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        p_comissao_produtos_percentual, p_comissao_agendamentos_percentual,
        NULLIF(BTRIM(p_avatar_url), ''), p_observacoes, p_ativo, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        comissao_produtos_percentual = COALESCE(EXCLUDED.comissao_produtos_percentual, public.perfis.comissao_produtos_percentual),
        comissao_agendamentos_percentual = COALESCE(EXCLUDED.comissao_agendamentos_percentual, public.perfis.comissao_agendamentos_percentual),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        observacoes_internas = EXCLUDED.observacoes_internas,
        ativo = COALESCE(EXCLUDED.ativo, public.perfis.ativo);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
        VALUES (v_user_id, p_clinica, p_papel)
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

REVOKE EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_user_as_admin(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DECIMAL, DECIMAL) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Membro da clínica só com perfil ativo
--    (corpos de 20261119000000_baseline.sql mais o perfil ativo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_clinic_admin(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.papel = 'admin'
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_member(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
          AND COALESCE((pc.permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- >>> 20261127000900_seguranca_c02_clinica_suspensa.sql
-- ============================================================================
-- ============================================================================
-- Segurança C02 (parte 2): clínica suspensa só consulta
-- ----------------------------------------------------------------------------
-- clinicas.ativo = false (teste grátis vencido, inadimplente depois do prazo
-- ou cancelada no fim do ciclo, ver fn_processar_assinaturas_vencidas) não
-- travava nada no banco: a equipe cadastrava e alterava e o cliente marcava
-- horário pela API.
--
-- Correção: gatilho em toda tabela com clinica_id (e na própria clinicas).
-- Pedido do app (JWT authenticated/anon, inclusive dentro de RPC) para clínica
-- suspensa não cria, não altera e não exclui. Continuam liberados:
--   * consultar (nada muda nas policies de leitura);
--   * cancelar (status passa a 'cancelado'): o cliente desmarca e a exclusão
--     de conta (LGPD) cancela os horários futuros;
--   * notificações, logs e as tabelas da cobrança da assinatura;
--   * servidor (service_role: pagamento da assinatura reativa a clínica),
--     rotina do banco (cron) e super admin;
--   * gravações feitas por outro gatilho (o comando de origem já passou aqui).
-- Testes: supabase/tests/seguranca_c02_clinica_suspensa.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_clinica_suspensa(p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.clinicas WHERE id = p_clinica AND NOT ativo);
$$;
REVOKE ALL ON FUNCTION public.fn_clinica_suspensa(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_clinica_suspensa(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_clinica_suspensa()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_col     TEXT := CASE WHEN TG_TABLE_NAME = 'clinicas' THEN 'id' ELSE 'clinica_id' END;
    v_novo    UUID;
    v_antigo  UUID;
BEGIN
    -- Papel do JWT, e não current_user: vale também dentro de RPC SECURITY DEFINER.
    IF COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
       OR pg_trigger_depth() > 1
       OR public.is_super_admin() THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    IF TG_OP <> 'DELETE' THEN
        v_novo := (to_jsonb(NEW) ->> v_col)::UUID;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        v_antigo := (to_jsonb(OLD) ->> v_col)::UUID;
    END IF;

    IF NOT (public.fn_clinica_suspensa(v_novo) OR public.fn_clinica_suspensa(v_antigo)) THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- Cancelar continua liberado.
    IF TG_OP = 'UPDATE'
       AND TG_TABLE_NAME IN ('agendamentos', 'pacotes_contratados', 'lista_espera')
       AND to_jsonb(NEW) ->> 'status' = 'cancelado'
       AND to_jsonb(OLD) ->> 'status' IS DISTINCT FROM 'cancelado' THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Clínica com acesso suspenso: regularize a assinatura para voltar a cadastrar e alterar.'
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

-- "aa_" no nome: roda antes dos outros gatilhos BEFORE (ordem alfabética), e o
-- motivo do bloqueio aparece primeiro.
DO $$
DECLARE
    t TEXT;
BEGIN
    FOR t IN
        SELECT c.table_name
          FROM information_schema.columns c
          JOIN information_schema.tables tb
            ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
         WHERE c.table_schema = 'public'
           AND c.column_name = 'clinica_id'
           AND tb.table_type = 'BASE TABLE'
           AND c.table_name NOT IN (
               'notificacoes', 'logs_admin', 'dashboard_atividades', 'lembretes_log',
               'assinaturas_clinicas', 'assinaturas_faturas', 'formas_pagamento_clinica',
               'cupons_aplicacoes', 'asaas_webhook_eventos')
        UNION ALL
        SELECT 'clinicas'
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS aa_clinica_suspensa ON public.%I', t);
        EXECUTE format('CREATE TRIGGER aa_clinica_suspensa
                            BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                            FOR EACH ROW EXECUTE FUNCTION public.fn_guard_clinica_suspensa()', t);
    END LOOP;
END $$;

-- ============================================================================
-- >>> 20261127001000_seguranca_c09_c16_c19_cobranca.sql
-- ============================================================================
-- ============================================================================
-- Segurança C09, C16, C18 e C19: cobrança da plataforma (mensalidade)
-- ----------------------------------------------------------------------------
-- C09: register_clinic_owner (anônimo) usava o p_trial_dias do chamador
--      (36500 dias ou NULL) e o cron nunca vencia teste com trial_ate NULL.
--      Agora o teste é sempre de 30 dias e trial sem data vence.
-- C16: 'ativa' nunca vencia. Agora vence 7 dias depois do proximo_vencimento
--      sem pagamento novo, e o estorno do pagamento que liberou o período
--      atual deixa a assinatura inadimplente e a clínica só consultando.
-- C18: o cupom era achado com ILIKE no código digitado. Agora é código exato.
-- C19: usos era regravado depois das chamadas ao Asaas e a mesma clínica
--      resgatava o cupom de novo a cada assinatura. Agora o resgate é uma
--      RPC atômica (só service_role) com um resgate por clínica.
-- C17 e C20 são corrigidos nas Edge Functions (subscription-manage e
-- _shared/asaas.ts).
--
-- Teste: supabase/tests/seguranca_c09_c16_c19_cobranca.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. C09: teste grátis de 30 dias decidido no servidor
--    (corpo de 20261127000800_seguranca_c29_c04_c08_c02_identidade.sql;
--    muda só o cálculo de trial_ate)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 30
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION 'E-mail obrigatório.';
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION 'Senha precisa ter ao menos 6 caracteres.';
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION 'Slug da clínica obrigatório.';
    END IF;
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION 'Slug % já está em uso. Escolha outro.', p_clinica_slug;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION 'Plano selecionado inválido.';
    END IF;

    -- 1. Cria auth.user
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        v_email,
        crypt(p_owner_password, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'),
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', now(), now(), now(), v_email
    );

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, v_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    -- C09: o tamanho do teste é do servidor. p_trial_dias fica na assinatura
    -- só para o app antigo continuar chamando; o valor é ignorado.
    v_trial_ate := now() + interval '30 days';
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. C09 e C16: vencimento no cron
--    Teste sem data vence. 'ativa' vence 7 dias depois do proximo_vencimento
--    sem pagamento novo (o webhook empurra a data a cada pagamento; o cartão
--    parcelado não tem recorrência e para de ser renovado).
--    Só o servidor (cron/postgres e service_role) roda.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_processar_assinaturas_vencidas()
RETURNS VOID AS $$
BEGIN
    UPDATE public.assinaturas_clinicas
       SET status = 'expirada', atualizado_em = now()
     WHERE status = 'trial' AND (trial_ate IS NULL OR trial_ate < now());

    UPDATE public.assinaturas_clinicas
       SET status = 'inadimplente',
           bloqueio_em = proximo_vencimento + interval '7 days',
           atualizado_em = now()
     WHERE status = 'ativa'
       AND proximo_vencimento IS NOT NULL
       AND proximo_vencimento + interval '7 days' < now();

    -- 'cancelada' mantém acesso até o fim do período pago; depois cai (ELSE false).
    -- 'inadimplente' tem acesso até antes do bloqueio_em (o estorno bloqueia na hora).
    UPDATE public.clinicas c
       SET ativo = CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND a.trial_ate >= now() THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END
      FROM public.assinaturas_clinicas a
     WHERE a.clinica_id = c.id
       AND c.ativo <> (CASE
           WHEN a.status = 'ativa' THEN true
           WHEN a.status = 'trial' AND a.trial_ate >= now() THEN true
           WHEN a.status = 'inadimplente' AND (a.bloqueio_em IS NULL OR a.bloqueio_em > now()) THEN true
           WHEN a.status = 'cancelada' AND COALESCE(a.proximo_vencimento, a.trial_ate) IS NOT NULL AND COALESCE(a.proximo_vencimento, a.trial_ate) >= now() THEN true
           ELSE false
       END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_processar_assinaturas_vencidas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_processar_assinaturas_vencidas() TO service_role;

-- ----------------------------------------------------------------------------
-- 3. C16: estorno do pagamento que liberou o período atual corta o acesso
--    O asaas-platform-webhook espelha a fatura como 'estornado'. Se não há
--    pagamento mais novo, a assinatura fica inadimplente com bloqueio já e
--    a clínica passa a só consultar (ver seguranca_c02_clinica_suspensa).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_fatura_plataforma_estornada()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.assinaturas_faturas f
         WHERE f.clinica_id = NEW.clinica_id
           AND f.id <> NEW.id
           AND f.status = 'pago'
           AND f.pago_em > COALESCE(OLD.pago_em, '-infinity'::timestamptz)
    ) THEN
        RETURN NEW;
    END IF;

    UPDATE public.assinaturas_clinicas
       SET status = CASE WHEN status = 'cancelada' THEN 'cancelada' ELSE 'inadimplente' END,
           bloqueio_em = CASE WHEN status = 'cancelada' THEN bloqueio_em ELSE now() END,
           proximo_vencimento = CASE WHEN status = 'cancelada' THEN now() ELSE proximo_vencimento END,
           atualizado_em = now()
     WHERE clinica_id = NEW.clinica_id
       AND status IN ('ativa', 'inadimplente', 'cancelada');
    IF FOUND THEN
        UPDATE public.clinicas SET ativo = false WHERE id = NEW.clinica_id AND ativo;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_fatura_plataforma_estornada() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fatura_plataforma_estornada ON public.assinaturas_faturas;
CREATE TRIGGER trg_fatura_plataforma_estornada
    AFTER UPDATE OF status ON public.assinaturas_faturas
    FOR EACH ROW
    WHEN (OLD.status = 'pago' AND NEW.status = 'estornado')
    EXECUTE FUNCTION public.fn_fatura_plataforma_estornada();

-- ----------------------------------------------------------------------------
-- 4. C18 e C19: resgate do cupom da mensalidade no banco
--    Código exato (sem curinga), um resgate por clínica e usos contado na
--    hora com trava na linha, antes de qualquer chamada ao Asaas. Se o Asaas
--    falhar, a Edge Function devolve o resgate.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cupons_resgates (
    cupom_id   UUID NOT NULL REFERENCES public.cupons(id) ON DELETE CASCADE,
    clinica_id UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cupom_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_cupons_resgates_clinica ON public.cupons_resgates(clinica_id);

ALTER TABLE public.cupons_resgates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cupons resgatados: super_admin lê" ON public.cupons_resgates;
CREATE POLICY "Cupons resgatados: super_admin lê" ON public.cupons_resgates
    FOR SELECT TO authenticated USING (public.is_super_admin());

-- Quem já ganhou o cupom antes desta migration conta como resgate.
INSERT INTO public.cupons_resgates (cupom_id, clinica_id)
SELECT DISTINCT x.cupom_id, x.clinica_id
  FROM (
      SELECT cupom_id, clinica_id FROM public.assinaturas_clinicas WHERE cupom_id IS NOT NULL
      UNION
      SELECT cupom_id, clinica_id FROM public.cupons_aplicacoes WHERE cupom_id IS NOT NULL
  ) x
 WHERE EXISTS (SELECT 1 FROM public.cupons c WHERE c.id = x.cupom_id)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_cupom_plataforma_resgatar(
    p_clinica_id UUID,
    p_codigo     TEXT,
    p_plano_id   UUID,
    p_ciclo      TEXT
) RETURNS JSONB AS $$
DECLARE
    c public.cupons%ROWTYPE;
BEGIN
    SELECT * INTO c FROM public.cupons
     WHERE upper(codigo) = upper(btrim(p_codigo))
     FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); END IF;
    IF NOT c.ativo THEN RETURN jsonb_build_object('ok', false, 'motivo', 'inativo'); END IF;
    IF c.validade IS NOT NULL AND c.validade < current_date THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'expirado');
    END IF;
    IF c.planos_ids IS NOT NULL AND cardinality(c.planos_ids) > 0 AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF c.ciclos IS NOT NULL AND cardinality(c.ciclos) > 0 AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    IF EXISTS (SELECT 1 FROM public.cupons_resgates r WHERE r.cupom_id = c.id AND r.clinica_id = p_clinica_id) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ja_usado');
    END IF;

    UPDATE public.cupons
       SET usos = usos + 1, atualizado_em = now()
     WHERE id = c.id AND (max_usos IS NULL OR usos < max_usos)
    RETURNING * INTO c;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'motivo', 'esgotado'); END IF;

    INSERT INTO public.cupons_resgates (cupom_id, clinica_id) VALUES (c.id, p_clinica_id);

    RETURN jsonb_build_object(
        'ok', true,
        'id', c.id,
        'codigo', c.codigo,
        'tipo', c.tipo,
        'valor', c.valor,
        'ativo', c.ativo,
        'validade', c.validade,
        'max_usos', c.max_usos,
        'usos', c.usos,
        'duracao_cobrancas', c.duracao_cobrancas,
        'planos_ids', to_jsonb(c.planos_ids),
        'ciclos', to_jsonb(c.ciclos)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_cupom_plataforma_devolver(
    p_clinica_id UUID,
    p_cupom_id   UUID
) RETURNS VOID AS $$
BEGIN
    DELETE FROM public.cupons_resgates WHERE cupom_id = p_cupom_id AND clinica_id = p_clinica_id;
    IF FOUND THEN
        UPDATE public.cupons SET usos = GREATEST(usos - 1, 0), atualizado_em = now() WHERE id = p_cupom_id;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_cupom_plataforma_resgatar(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_cupom_plataforma_devolver(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_cupom_plataforma_resgatar(UUID, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_cupom_plataforma_devolver(UUID, UUID) TO service_role;

-- ============================================================================
-- >>> 20261127001100_seguranca_c07_c10_c26_c27_c30_c31_c33_dados.sql
-- ============================================================================
-- ============================================================================
-- Segurança C07, C10, C26, C27, C30, C31 e C33: regras do banco
-- ----------------------------------------------------------------------------
-- C07: fn_cliente_da_clinica só responde sobre a própria pessoa, para a equipe
--      da clínica perguntada ou para o servidor.
-- C10: registrar_consentimento só grava o aceite do cadastro (documento e
--      contexto fixos), para a própria conta logada ou para conta criada há
--      menos de 1 hora, sem duplicar.
-- C26: feed de atividades: a equipe só lê e marca como lida. Escrever é só
--      pelo servidor (registrar_atividade e os triggers de auditoria).
-- C27: NFS-e criada pelo app sempre começa pendente, sem número nem PDF, em
--      nome de quem criou.
-- C30: busca exata de cliente de outra clínica devolve só o nome e o contato
--      que a pessoa digitou (sem o outro contato e sem foto).
-- C31: avaliação só de atendimento concluído; o profissional vem do
--      agendamento.
-- C33: cliente não marca no passado nem em horário bloqueado.
--
-- Teste: supabase/tests/seguranca_c07_c10_c26_c27_c30_c31_c33_dados.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. C07: fn_cliente_da_clinica
--    (corpo de 20261120040000_fase1_dados_publicos.sql + quem pode perguntar)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL
       AND (p_cliente IS NULL
            OR p_cliente = auth.uid()
            OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
            OR public.is_clinic_member(p_clinica)
            OR public.is_super_admin())
       AND (
        EXISTS (SELECT 1 FROM public.agendamentos a
                 WHERE a.clinica_id = p_clinica AND a.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.pacotes_contratados pc
                 WHERE pc.clinica_id = p_clinica AND pc.cliente_id = COALESCE(p_cliente, auth.uid()))
     OR EXISTS (SELECT 1 FROM public.lista_espera le
                 WHERE le.clinica_id = p_clinica AND le.cliente_id = COALESCE(p_cliente, auth.uid()))
    );
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. C30: buscar_clientes
--    (corpo de 20261120040000_fase1_dados_publicos.sql; muda o que volta para
--    quem não é cliente da clínica)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super   BOOLEAN := public.is_super_admin();
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo,
           -- Fora da clínica: só o contato que a pessoa digitou.
           CASE WHEN m.vinculo OR v_super OR m.por_email THEN p.email END,
           CASE WHEN m.vinculo OR v_super OR m.por_telefone THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           p.criado_em
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR m.por_email
         OR m.por_telefone
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. C10: registrar_consentimento
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid    UUID;
    v_criado TIMESTAMPTZ;
    v_id     UUID;
BEGIN
    -- Só o aceite do cadastro. Outros registros (ex.: exclusao_conta) são do servidor.
    IF p_documento IS DISTINCT FROM 'privacidade_termos'
       OR p_contexto IS NULL OR p_contexto NOT IN ('cadastro_cliente', 'cadastro_clinica')
       OR p_versao IS NULL OR length(btrim(p_versao)) = 0 OR length(p_versao) > 20 THEN
        RAISE EXCEPTION 'consentimento_invalido';
    END IF;

    SELECT p.id, u.created_at INTO v_uid, v_criado
      FROM public.perfis p
      JOIN auth.users u ON u.id = p.id
     WHERE lower(btrim(p.email)) = lower(btrim(p_email))
     LIMIT 1;
    IF v_uid IS NULL THEN RAISE EXCEPTION 'consentimento_invalido'; END IF;

    -- Logado: só a própria conta. Sem sessão: só conta recém-criada (o cadastro).
    IF auth.uid() IS NOT NULL THEN
        IF v_uid <> auth.uid() THEN RAISE EXCEPTION 'consentimento_invalido'; END IF;
    ELSIF v_criado IS NULL OR v_criado < now() - interval '1 hour' THEN
        RAISE EXCEPTION 'consentimento_invalido';
    END IF;

    SELECT c.id INTO v_id FROM public.consentimentos c
     WHERE c.user_id = v_uid AND c.documento = p_documento AND c.versao = p_versao
     LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, lower(btrim(p_email)), p_documento, p_versao, p_contexto, left(p_user_agent, 400))
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. C26: dashboard_atividades só leitura (e is_lida) para a equipe
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Dash: membro gerencia" ON public.dashboard_atividades;
DROP POLICY IF EXISTS "Dash: membro marca lida" ON public.dashboard_atividades;
CREATE POLICY "Dash: membro marca lida" ON public.dashboard_atividades
    FOR UPDATE TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_member(clinica_id) OR public.is_super_admin());

REVOKE INSERT, DELETE, TRUNCATE ON public.dashboard_atividades FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_guard_dashboard_atividade()
RETURNS TRIGGER AS $$
BEGIN
    -- Pela API (papel authenticated/anon) só muda is_lida. Funções do servidor
    -- rodam como dono e passam direto.
    IF current_user IN ('authenticated', 'anon')
       AND (to_jsonb(NEW) - 'is_lida') IS DISTINCT FROM (to_jsonb(OLD) - 'is_lida') THEN
        RAISE EXCEPTION 'Atividade da clínica não pode ser alterada.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_dashboard_atividade ON public.dashboard_atividades;
CREATE TRIGGER trg_guard_dashboard_atividade
    BEFORE UPDATE ON public.dashboard_atividades
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_dashboard_atividade();

-- ----------------------------------------------------------------------------
-- 5. C27: NFS-e nova pelo app sempre pendente
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_nfse_nota_nova()
RETURNS TRIGGER AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_super_admin() THEN
        NEW.status := 'pendente';
        NEW.numero := NULL;
        NEW.codigo_verificacao := NULL;
        NEW.url_pdf := NULL;
        NEW.mensagem := NULL;
        NEW.criado_por := auth.uid();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_nfse_nota_nova ON public.nfse_notas;
CREATE TRIGGER trg_guard_nfse_nota_nova
    BEFORE INSERT ON public.nfse_notas
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_nfse_nota_nova();

-- ----------------------------------------------------------------------------
-- 6. C31: avaliação presa ao atendimento concluído
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_avaliacao()
RETURNS TRIGGER AS $$
DECLARE
    v_prof    UUID;
    v_status  TEXT;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    SELECT a.profissional_id, a.status INTO v_prof, v_status
      FROM public.agendamentos a WHERE a.id = NEW.agendamento_id;
    IF NOT FOUND THEN
        -- Agendamento de outra pessoa (a RLS não deixa ver).
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_status IS DISTINCT FROM 'concluido' THEN
        RAISE EXCEPTION 'Só é possível avaliar um atendimento concluído.' USING ERRCODE = 'check_violation';
    END IF;
    -- Profissional vem do agendamento. Clínica trocada fica para a RLS recusar
    -- (fn_avaliacao_valida confere agendamento e clínica).
    NEW.profissional_id := v_prof;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_avaliacao ON public.avaliacoes;
CREATE TRIGGER trg_guard_avaliacao
    BEFORE INSERT OR UPDATE ON public.avaliacoes
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_avaliacao();

-- ----------------------------------------------------------------------------
-- 7. C33: agendamento criado pelo cliente respeita passado e bloqueios
--    (mesma regra de cliente_reagendar_agendamento em 20261120000000_fase1_blindar.sql)
-- ----------------------------------------------------------------------------
-- Horário cai num bloqueio da agenda? (lê bloqueios_agenda como dono)
CREATE OR REPLACE FUNCTION public.fn_horario_bloqueado(
    p_clinica UUID, p_profissional UUID, p_servico UUID, p_data_hora TIMESTAMPTZ
) RETURNS BOOLEAN AS $$
DECLARE
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = p_servico;
    v_local := p_data_hora AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    RETURN EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = p_clinica
           AND (b.profissional_id = p_profissional OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.fn_horario_bloqueado(UUID, UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_horario_bloqueado(UUID, UUID, UUID, TIMESTAMPTZ) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento_cliente_horario()
RETURNS TRIGGER AS $$
BEGIN
    -- Só o cliente marcando pela API. A equipe pode lançar atendimento passado.
    IF current_user <> 'authenticated'
       OR NEW.cliente_id IS DISTINCT FROM auth.uid()
       OR public.is_clinic_member(NEW.clinica_id)
       OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF NEW.data_hora IS NULL OR NEW.data_hora <= now() THEN
        RAISE EXCEPTION 'data_invalida' USING ERRCODE = 'check_violation';
    END IF;
    IF public.fn_horario_bloqueado(NEW.clinica_id, NEW.profissional_id, NEW.servico_id, NEW.data_hora) THEN
        RAISE EXCEPTION 'horario_bloqueado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_agendamento_cliente_horario ON public.agendamentos;
CREATE TRIGGER trg_guard_agendamento_cliente_horario
    BEFORE INSERT ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_agendamento_cliente_horario();


-- ============================================================================
-- >>> 20261127001200_seguranca_c11_storage.sql
-- ============================================================================
-- ============================================================================
-- Segurança C11: políticas do storage
-- ----------------------------------------------------------------------------
-- As políticas genéricas "Storage: upload/update/delete autenticado" (baseline)
-- não olhavam bucket nem dono e se somavam às do antes-depois. Qualquer conta
-- logada apagava e trocava imagens públicas de todas as clínicas e gravava no
-- bucket privado antes-depois, até na pasta de outra clínica.
--
-- Agora, nos buckets públicos: enviar é de quem está logado; alterar e apagar,
-- só do dono do arquivo (ou super admin). O antes-depois fica só com as
-- políticas "Fotos AD: *" (equipe da clínica da pasta).
--
-- Teste: supabase/tests/seguranca_c11_storage.sql
-- ============================================================================

DROP POLICY IF EXISTS "Storage: upload autenticado" ON storage.objects;
CREATE POLICY "Storage: upload autenticado" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas'));

DROP POLICY IF EXISTS "Storage: update autenticado" ON storage.objects;
CREATE POLICY "Storage: update autenticado" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()))
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND (owner_id = auth.uid()::text OR public.is_super_admin()));

DROP POLICY IF EXISTS "Storage: delete autenticado" ON storage.objects;
CREATE POLICY "Storage: delete autenticado" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()));


-- ============================================================================
-- >>> 20261127001300_seguranca_c21_c22_push.sql
-- ============================================================================
-- ============================================================================
-- Segurança C21 e C22: avisos e push
-- ----------------------------------------------------------------------------
-- C21: o link do aviso (metadata.url) vai para o push e é aberto no clique.
--      Agora só fica gravado caminho do próprio app ("/..."); link de outro
--      site, "//site" ou "javascript:" é retirado na gravação.
-- C22: a inscrição de push (uma por navegador, endpoint único) ficava presa à
--      conta que ativou primeiro; a RLS impedia a conta seguinte de assumir.
--      A RPC registrar_push passa o aparelho para quem está logado agora.
-- Teste: supabase/tests/seguranca_c21_c22_push.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_guard_notificacao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_url TEXT;
BEGIN
    -- Link do aviso só dentro do app, venha de onde vier (C21).
    IF TG_OP = 'INSERT' AND NEW.metadata ? 'url' THEN
        v_url := NEW.metadata->>'url';
        IF jsonb_typeof(NEW.metadata->'url') <> 'string'
           OR left(v_url, 1) <> '/'
           OR left(v_url, 2) IN ('//', '/' || chr(92)) THEN
            NEW.metadata := NEW.metadata - 'url';
        END IF;
    END IF;

    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.remetente_id := auth.uid();
        NEW.data_criacao := now();
        NEW.is_lida      := false;
    ELSE
        -- O destinatário só marca como lida; o conteúdo não muda.
        NEW.user_id      := OLD.user_id;
        NEW.remetente_id := OLD.remetente_id;
        NEW.clinica_id   := OLD.clinica_id;
        NEW.titulo       := OLD.titulo;
        NEW.mensagem     := OLD.mensagem;
        NEW.tipo         := OLD.tipo;
        NEW.data_criacao := OLD.data_criacao;
        NEW.metadata     := OLD.metadata;
    END IF;
    RETURN NEW;
END;
$$;

-- O aparelho (endpoint) fica com a conta logada agora (C22).
CREATE OR REPLACE FUNCTION public.registrar_push(
    p_endpoint   TEXT,
    p_p256dh     TEXT,
    p_auth       TEXT,
    p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Sessão obrigatória.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR length(p_endpoint) > 2048
       OR COALESCE(p_p256dh, '') = '' OR length(p_p256dh) > 512
       OR COALESCE(p_auth, '') = '' OR length(p_auth) > 512 THEN
        RAISE EXCEPTION 'Inscrição de push inválida.' USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, ultimo_uso)
    VALUES (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 512), now())
    ON CONFLICT (endpoint) DO UPDATE
       SET user_id    = EXCLUDED.user_id,
           p256dh     = EXCLUDED.p256dh,
           auth       = EXCLUDED.auth,
           user_agent = EXCLUDED.user_agent,
           ultimo_uso = EXCLUDED.ultimo_uso;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- ============================================================================
-- >>> 20261127001400_seguranca_brechas_perfil_dados_anon.sql
-- ============================================================================
-- ============================================================================
-- Segurança: brechas deixadas para depois na auditoria
-- ----------------------------------------------------------------------------
-- G: a autoedição travava comissão, status e observações internas só para
--    tipo cliente/profissional. Quem tem tipo global 'admin' (o tipo não muda
--    quando a pessoa é rebaixada numa clínica) mudava a própria comissão e se
--    reativava. Agora vale para qualquer tipo: isso só muda por outra pessoa
--    da clínica (admin) ou pelo super admin.
-- A: clinicas.cpf_cnpj e produtos.preco_custo/comissao_percentual ficavam
--    legíveis para visitante sem login e para qualquer cliente logado.
--    - clinicas: SELECT por coluna, sem cpf_cnpj (só as Edge Functions, com a
--      service role, usam o documento para a cobrança).
--    - produtos: só a equipe da clínica lê a tabela; o cliente vê as próprias
--      compras pela RPC minhas_compras_produtos (sem custo nem comissão).
-- Teste: supabase/tests/seguranca_brechas_perfil_dados_anon.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- G. Autoedição do perfil (corpo de 20261127000800; muda só a condição)
-- ----------------------------------------------------------------------------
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

    -- Ninguém mexe na própria comissão, status ou nas observações internas da
    -- clínica, seja qual for o tipo global.
    IF OLD.id = auth.uid() THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION 'Este telefone já está em uso em outra conta.' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- A1. clinicas: leitura pública sem o CPF/CNPJ
-- ----------------------------------------------------------------------------
REVOKE SELECT ON public.clinicas FROM anon, authenticated;
GRANT SELECT (id, nome_comercial, slug, endereco, cidade, uf, telefone, whatsapp,
              email_contato, descricao, logo_url, capa_url, ativo, criado_em, atualizado_em)
    ON public.clinicas TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- A2. produtos: só a equipe da clínica
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Prod: público vê ativos" ON public.produtos;
DROP POLICY IF EXISTS "Prod: equipe vê" ON public.produtos;
CREATE POLICY "Prod: equipe vê" ON public.produtos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
REVOKE ALL ON public.produtos FROM anon;

-- Compras do próprio cliente, com o nome do produto e de quem vendeu.
CREATE OR REPLACE FUNCTION public.minhas_compras_produtos()
RETURNS TABLE (
    id                 UUID,
    clinica_id         UUID,
    produto_id         UUID,
    produto_nome       TEXT,
    produto_imagem_url TEXT,
    quantidade         INT,
    valor_unitario     NUMERIC,
    valor_total        NUMERIC,
    forma_pagamento    TEXT,
    parcelas           INT,
    criado_em          TIMESTAMPTZ,
    profissional_id    UUID,
    profissional_nome  TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT v.id, v.clinica_id, v.produto_id, p.nome, p.imagem_url,
           v.quantidade, v.valor_unitario, v.valor_total, v.forma_pagamento, v.parcelas,
           v.criado_em, v.profissional_id, pf.nome_completo
      FROM public.vendas_produtos v
      JOIN public.produtos p ON p.id = v.produto_id
      LEFT JOIN public.perfis pf ON pf.id = v.profissional_id
     WHERE auth.uid() IS NOT NULL
       AND v.cliente_id = auth.uid()
     ORDER BY v.criado_em DESC;
$$;
REVOKE ALL ON FUNCTION public.minhas_compras_produtos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_compras_produtos() TO authenticated, service_role;

-- ============================================================================
-- >>> 20261204000000_seguranca_fase1_vinculo_cliente.sql
-- ============================================================================
-- ============================================================================
-- Segurança, fase 1, item 1.1 (Banca 28/11, hacker 1): vínculo de cliente
-- ----------------------------------------------------------------------------
-- O "vínculo" entre clínica e cliente era deduzido dos agendamentos, pacotes e
-- lista de espera. Como a equipe grava essas linhas para qualquer cliente_id,
-- o admin de uma clínica de teste agendava qualquer pessoa da plataforma e
-- passava a ler o e-mail e o telefone dela, além de mandar mensagens em nome
-- da clínica.
--
-- Correção:
-- 1. Tabela clinica_clientes com o vínculo explícito. O app não grava nela.
--    O vínculo nasce:
--      * quando a própria cliente agenda, compra pacote ou entra na lista de
--        espera (origem "proprio");
--      * quando a clínica cadastra a cliente, por cadastrar_cliente_clinica
--        (origem "cadastro_clinica");
--      * quando a cliente aceita o pedido da clínica (origem "convite");
--      * por gravação do servidor (origem "servidor") e, para os dados que já
--        existiam, pela carga inicial (origem "legado").
-- 2. A equipe só agenda, põe na lista de espera ou vende pacote para quem já
--    tem vínculo com a clínica.
-- 3. Pedido de vínculo: solicitar_vinculo_cliente (equipe) gera um aviso para
--    a cliente, que aceita ou recusa por responder_vinculo_clinica.
-- 4. fn_cliente_da_clinica, a policy de perfis da equipe, buscar_clientes
--    (com a coluna nova "vinculado") e listar_clientes_clinica passam a ler o
--    vínculo explícito.
--
-- Teste: supabase/tests/seguranca_fase1_vinculo_cliente.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Vínculo explícito
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinica_clientes (
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id  UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    origem      TEXT NOT NULL
                CHECK (origem IN ('proprio', 'cadastro_clinica', 'convite', 'servidor', 'legado')),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (clinica_id, cliente_id)
);
CREATE INDEX IF NOT EXISTS idx_clinica_clientes_cliente ON public.clinica_clientes(cliente_id);

ALTER TABLE public.clinica_clientes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_clientes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_clientes TO authenticated;
GRANT ALL ON public.clinica_clientes TO service_role;

DROP POLICY IF EXISTS "Vínculo: equipe e a própria cliente leem" ON public.clinica_clientes;
CREATE POLICY "Vínculo: equipe e a própria cliente leem" ON public.clinica_clientes
    FOR SELECT TO authenticated USING (
        cliente_id = auth.uid()
        OR public.is_clinic_member(clinica_id)
        OR public.is_super_admin()
    );

-- Dados que já existiam: quem já tem agendamento, pacote ou lista de espera.
INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
SELECT DISTINCT x.clinica_id, x.cliente_id, 'legado'
  FROM (
      SELECT clinica_id, cliente_id FROM public.agendamentos
      UNION SELECT clinica_id, cliente_id FROM public.pacotes_contratados
      UNION SELECT clinica_id, cliente_id FROM public.lista_espera
  ) x
 WHERE x.clinica_id IS NOT NULL AND x.cliente_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- A própria cliente se vincula (agendar, comprar pacote, lista de espera).
-- Só cria o vínculo de quem está logado, nunca de outra pessoa.
CREATE OR REPLACE FUNCTION public.fn_vincular_a_mim(p_clinica UUID)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    SELECT p_clinica, auth.uid(), 'proprio'
     WHERE p_clinica IS NOT NULL AND auth.uid() IS NOT NULL
    ON CONFLICT DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.fn_vincular_a_mim(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_vincular_a_mim(UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Guarda: a equipe só grava para cliente vinculada
--    (SECURITY INVOKER: fn_requisicao_do_app depende do papel de quem chama)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_cliente_vinculado()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.cliente_id IS NULL OR NEW.clinica_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id
       AND NEW.clinica_id IS NOT DISTINCT FROM OLD.clinica_id THEN
        RETURN NEW;
    END IF;

    -- Servidor (Edge Functions, cron, migrations, seed): grava o vínculo.
    IF NOT public.fn_requisicao_do_app() THEN
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (NEW.clinica_id, NEW.cliente_id, 'servidor')
        ON CONFLICT DO NOTHING;
        RETURN NEW;
    END IF;

    -- A própria cliente: agendar ou comprar é o que cria o vínculo.
    IF NEW.cliente_id = auth.uid() THEN
        PERFORM public.fn_vincular_a_mim(NEW.clinica_id);
        RETURN NEW;
    END IF;

    IF public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Equipe: só com vínculo (a policy deixa a equipe ler os da própria clínica).
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = NEW.clinica_id AND cc.cliente_id = NEW.cliente_id) THEN
        RAISE EXCEPTION 'Esta pessoa ainda não é cliente da clínica. Peça a permissão dela antes de agendar.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.agendamentos;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.pacotes_contratados;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

DROP TRIGGER IF EXISTS trg_ab_guard_cliente_vinculado ON public.lista_espera;
CREATE TRIGGER trg_ab_guard_cliente_vinculado
    BEFORE INSERT OR UPDATE OF cliente_id, clinica_id ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_cliente_vinculado();

-- ----------------------------------------------------------------------------
-- 3. Pedido de vínculo
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinica_cliente_pedidos (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id      UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id      UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    solicitado_por  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'pendente'
                    CHECK (status IN ('pendente', 'aceito', 'recusado')),
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    respondido_em   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_clinica_cliente_pedido_pendente
    ON public.clinica_cliente_pedidos(clinica_id, cliente_id) WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS idx_clinica_cliente_pedidos_cliente
    ON public.clinica_cliente_pedidos(cliente_id, status);

ALTER TABLE public.clinica_cliente_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_cliente_pedidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_cliente_pedidos TO authenticated;
GRANT ALL ON public.clinica_cliente_pedidos TO service_role;

DROP POLICY IF EXISTS "Pedido de vínculo: equipe e a cliente leem" ON public.clinica_cliente_pedidos;
CREATE POLICY "Pedido de vínculo: equipe e a cliente leem" ON public.clinica_cliente_pedidos
    FOR SELECT TO authenticated USING (
        cliente_id = auth.uid()
        OR public.is_clinic_member(clinica_id)
        OR public.is_super_admin()
    );

-- A equipe pede o vínculo. Devolve o id do pedido (o mesmo, se já houver um
-- pendente). A cliente recebe um aviso no app.
CREATE OR REPLACE FUNCTION public.solicitar_vinculo_cliente(p_clinica UUID, p_cliente UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id     UUID;
    v_nome   TEXT;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para pedir vínculo nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.perfis
                    WHERE id = p_cliente AND tipo = 'cliente' AND ativo) THEN
        RAISE EXCEPTION 'Só é possível adicionar clientes.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.clinica_clientes
                WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Esta pessoa já é cliente da clínica.';
    END IF;

    SELECT id INTO v_id FROM public.clinica_cliente_pedidos
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'pendente';
    IF FOUND THEN
        RETURN v_id;
    END IF;

    -- Sem insistência: depois de uma recusa, só de novo após 30 dias.
    IF EXISTS (SELECT 1 FROM public.clinica_cliente_pedidos
                WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'recusado'
                  AND respondido_em > now() - interval '30 days') THEN
        RAISE EXCEPTION 'A cliente recusou um pedido recente desta clínica.';
    END IF;

    -- Limite por clínica, contra varredura da base.
    IF (SELECT count(*) FROM public.clinica_cliente_pedidos
         WHERE clinica_id = p_clinica AND criado_em > now() - interval '1 day') >= 30 THEN
        RAISE EXCEPTION 'Limite de pedidos de vínculo por dia atingido. Tente amanhã.';
    END IF;

    INSERT INTO public.clinica_cliente_pedidos (clinica_id, cliente_id, solicitado_por)
    VALUES (p_clinica, p_cliente, auth.uid())
    RETURNING id INTO v_id;

    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    INSERT INTO public.notificacoes (user_id, remetente_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (p_cliente, auth.uid(), p_clinica,
            'Pedido de ' || COALESCE(v_nome, 'uma clínica'),
            COALESCE(v_nome, 'Uma clínica') || ' quer adicionar você como cliente. '
                || 'Se aceitar, a equipe poderá ver seu contato e agendar seus atendimentos.',
            'vinculo_clinica',
            jsonb_build_object('convite_id', v_id));

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) TO authenticated, service_role;

-- A cliente responde ao pedido. Só a própria cliente, e só pedido pendente.
CREATE OR REPLACE FUNCTION public.responder_vinculo_clinica(p_pedido UUID, p_aceitar BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ped  RECORD;
    v_nome TEXT;
BEGIN
    SELECT * INTO v_ped FROM public.clinica_cliente_pedidos
     WHERE id = p_pedido AND cliente_id = auth.uid() AND status = 'pendente'
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pedido não encontrado ou já respondido.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    UPDATE public.clinica_cliente_pedidos
       SET status = CASE WHEN p_aceitar THEN 'aceito' ELSE 'recusado' END,
           respondido_em = now()
     WHERE id = p_pedido;

    IF p_aceitar THEN
        INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
        VALUES (v_ped.clinica_id, v_ped.cliente_id, 'convite')
        ON CONFLICT DO NOTHING;
    END IF;

    -- O aviso do pedido sai da lista de não lidas.
    UPDATE public.notificacoes SET is_lida = true
     WHERE user_id = auth.uid() AND tipo = 'vinculo_clinica'
       AND metadata->>'convite_id' = p_pedido::text;

    -- Quem pediu fica sabendo da resposta.
    IF v_ped.solicitado_por IS NOT NULL THEN
        SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = v_ped.cliente_id;
        INSERT INTO public.notificacoes (user_id, remetente_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_ped.solicitado_por, v_ped.cliente_id, v_ped.clinica_id,
                CASE WHEN p_aceitar THEN 'Pedido aceito' ELSE 'Pedido recusado' END,
                COALESCE(v_nome, 'A cliente')
                    || CASE WHEN p_aceitar THEN ' aceitou ser cliente da clínica. Já dá para agendar.'
                            ELSE ' recusou o pedido para ser cliente da clínica.' END,
                'vinculo_clinica_resposta',
                jsonb_build_object('convite_id', p_pedido, 'aceito', p_aceitar));
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.responder_vinculo_clinica(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.responder_vinculo_clinica(UUID, BOOLEAN) TO authenticated, service_role;

-- Pedidos pendentes da cliente logada, com o nome e o logo da clínica.
CREATE OR REPLACE FUNCTION public.meus_pedidos_vinculo()
RETURNS TABLE (id UUID, clinica_id UUID, clinica_nome TEXT, clinica_logo TEXT, criado_em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.clinica_id, c.nome_comercial, c.logo_url, p.criado_em
      FROM public.clinica_cliente_pedidos p
      JOIN public.clinicas c ON c.id = p.clinica_id
     WHERE p.cliente_id = auth.uid() AND p.status = 'pendente'
     ORDER BY p.criado_em DESC;
$$;
REVOKE ALL ON FUNCTION public.meus_pedidos_vinculo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_pedidos_vinculo() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Cadastro de cliente pela clínica já com o vínculo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cadastrar_cliente_clinica(
    p_clinica     UUID,
    p_email       TEXT,
    p_password    TEXT,
    p_nome        TEXT,
    p_telefone    TEXT DEFAULT NULL,
    p_avatar_url  TEXT DEFAULT NULL,
    p_observacoes TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id UUID;
BEGIN
    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        p_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, p_observacoes, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Quem lê o vínculo passa a usar clinica_clientes
-- ----------------------------------------------------------------------------
-- fn_cliente_da_clinica (corpo de 20261127001100: mesmas regras de quem pergunta)
CREATE OR REPLACE FUNCTION public.fn_cliente_da_clinica(p_clinica UUID, p_cliente UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_clinica IS NOT NULL AND COALESCE(p_cliente, auth.uid()) IS NOT NULL
       AND (p_cliente IS NULL
            OR p_cliente = auth.uid()
            OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
            OR public.is_clinic_member(p_clinica)
            OR public.is_super_admin())
       AND EXISTS (SELECT 1 FROM public.clinica_clientes cc
                    WHERE cc.clinica_id = p_clinica AND cc.cliente_id = COALESCE(p_cliente, auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cliente_da_clinica(UUID, UUID) TO authenticated, service_role;

-- Equipe vê os perfis da equipe e das clientes vinculadas.
DROP POLICY IF EXISTS "Perfis: admin vê membros e clientes da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin vê membros e clientes da clínica" ON public.perfis
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.profissional_clinicas pc
            WHERE pc.profissional_id = public.perfis.id
              AND public.is_clinic_member(pc.clinica_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.clinica_clientes cc
            WHERE cc.cliente_id = public.perfis.id
              AND public.is_clinic_member(cc.clinica_id)
        )
    );

-- buscar_clientes (corpo de 20261127001100) com a coluna "vinculado", para a
-- tela mostrar "Pedir permissão" em vez de deixar agendar.
DROP FUNCTION IF EXISTS public.buscar_clientes(UUID, TEXT);
CREATE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ, vinculado BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo   TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super   BOOLEAN := public.is_super_admin();
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome_completo,
           -- Fora da clínica: só o contato que a pessoa digitou.
           CASE WHEN m.vinculo OR v_super OR m.por_email THEN p.email END,
           CASE WHEN m.vinculo OR v_super OR m.por_telefone THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           p.criado_em,
           m.vinculo
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR m.por_email
         OR m.por_telefone
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- listar_clientes_clinica (corpo de 20261122010000): parte do vínculo, para
-- incluir a cliente que a clínica cadastrou e ainda não agendou.
CREATE OR REPLACE FUNCTION public.listar_clientes_clinica(p_clinica UUID)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT, cargo TEXT,
               avatar_url TEXT, ativo BOOLEAN, criado_em TIMESTAMPTZ,
               ultimo_agendamento TIMESTAMPTZ, tem_concluido BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH ag AS (
        SELECT a.cliente_id,
               max(a.data_hora)                 AS ultimo,
               bool_or(a.status = 'concluido')  AS concluido
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica AND a.cliente_id IS NOT NULL
         GROUP BY a.cliente_id
    )
    SELECT p.id, p.nome_completo, p.email, p.telefone, p.tipo, p.cargo, p.avatar_url,
           p.ativo, p.criado_em, ag.ultimo, COALESCE(ag.concluido, false)
      FROM public.clinica_clientes cc
      JOIN public.perfis p ON p.id = cc.cliente_id
      LEFT JOIN ag ON ag.cliente_id = cc.cliente_id
     WHERE cc.clinica_id = p_clinica AND p.tipo = 'cliente'
     ORDER BY p.nome_completo;
END;
$$;
REVOKE ALL ON FUNCTION public.listar_clientes_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_clientes_clinica(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261204000100_seguranca_fase1_cadastro_clinica.sql
-- ============================================================================
-- ============================================================================
-- Segurança, fase 1, item 1.2 (Banca 28/11, hacker 2): cadastro de clínica
-- ----------------------------------------------------------------------------
-- register_clinic_owner era chamável por visitante sem login (GRANT ... TO
-- anon). Um script criava contas sem limite, cada uma com 30 dias de teste e
-- admin de uma clínica própria.
--
-- Correção:
-- 1. Só o servidor (service_role) chama register_clinic_owner. O app usa a
--    Edge Function cadastrar-clinica, que confere o CAPTCHA (Cloudflare
--    Turnstile) e o limite de tentativas antes de cadastrar.
-- 2. cadastro_clinica_tentativa: no máximo 5 tentativas por IP por hora,
--    20 por IP por dia e 3 por e-mail por dia. O IP fica só como hash.
-- 3. Slug da clínica com formato fixo: 3 a 60 caracteres, letras minúsculas,
--    números e hífens simples (H6). NOT VALID: vale para clínica nova e para
--    mudança de slug, sem barrar dado antigo.
--
-- Ainda não: a confirmação de e-mail obrigatória depende do SMTP próprio
-- (item 1.4, à espera do domínio).
--
-- Teste: supabase/tests/seguranca_fase1_cadastro_clinica.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Só o servidor cadastra clínica
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_clinic_owner(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, INT
) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Limite de tentativas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cadastro_clinica_tentativas (
    id         BIGSERIAL PRIMARY KEY,
    ip_hash    TEXT NOT NULL,
    email      TEXT NOT NULL,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cadastro_tentativas_ip
    ON public.cadastro_clinica_tentativas(ip_hash, criado_em);
CREATE INDEX IF NOT EXISTS idx_cadastro_tentativas_email
    ON public.cadastro_clinica_tentativas(email, criado_em);

ALTER TABLE public.cadastro_clinica_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cadastro_clinica_tentativas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cadastro_clinica_tentativas TO service_role;

-- Registra a tentativa e diz se ela pode seguir.
CREATE OR REPLACE FUNCTION public.cadastro_clinica_tentativa(p_ip_hash TEXT, p_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ip    TEXT := COALESCE(NULLIF(btrim(p_ip_hash), ''), 'sem-ip');
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
BEGIN
    -- Guarda só o necessário para as janelas de 1 hora e 1 dia.
    DELETE FROM public.cadastro_clinica_tentativas WHERE criado_em < now() - interval '2 days';

    IF (SELECT count(*) FROM public.cadastro_clinica_tentativas
         WHERE ip_hash = v_ip AND criado_em > now() - interval '1 hour') >= 5
       OR (SELECT count(*) FROM public.cadastro_clinica_tentativas
            WHERE ip_hash = v_ip AND criado_em > now() - interval '1 day') >= 20
       OR (SELECT count(*) FROM public.cadastro_clinica_tentativas
            WHERE email = v_email AND criado_em > now() - interval '1 day') >= 3 THEN
        RETURN false;
    END IF;

    INSERT INTO public.cadastro_clinica_tentativas (ip_hash, email) VALUES (v_ip, v_email);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastro_clinica_tentativa(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cadastro_clinica_tentativa(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Formato do slug
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinicas DROP CONSTRAINT IF EXISTS chk_clinicas_slug_formato;
ALTER TABLE public.clinicas ADD CONSTRAINT chk_clinicas_slug_formato
    CHECK (length(slug) BETWEEN 3 AND 60 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') NOT VALID;

-- ============================================================================
-- >>> 20261204000200_dinheiro_fase1_caixa_unico.sql
-- ============================================================================
-- ============================================================================
-- Dinheiro, fase 1, item 1.8 (Banca 28/11, usuário confuso 4): um caixa aberto
-- por clínica
-- ----------------------------------------------------------------------------
-- Abrir o caixa em duas abas, ou dois admins ao mesmo tempo, deixava dois caixas
-- abertos na mesma clínica: o índice (clinica_id, status) não era único e o app
-- não conferia antes de gravar. Os pagamentos se dividiam entre os dois e o
-- fechamento de cada um saía errado.
--
-- Correção: índice único parcial (clinica_id) WHERE status = 'aberto'. Vale
-- para abrir e para reabrir um caixa fechado. Antes de criar o índice, se uma
-- clínica já tiver mais de um caixa aberto, os mais antigos são fechados com
-- uma observação (o mais recente continua aberto).
--
-- Teste: supabase/tests/dinheiro_fase1_caixa_unico.sql
-- ============================================================================

UPDATE public.caixas c
   SET status = 'fechado',
       fechado_em = COALESCE(c.fechado_em, now()),
       observacoes = concat_ws(E'\n', NULLIF(c.observacoes, ''),
                               'Fechado automaticamente em 04/12/2026: havia outro caixa aberto na clínica.')
 WHERE c.status = 'aberto'
   AND EXISTS (SELECT 1 FROM public.caixas o
                WHERE o.clinica_id = c.clinica_id AND o.status = 'aberto'
                  AND (o.aberto_em, o.id) > (c.aberto_em, c.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_caixas_um_aberto_por_clinica
    ON public.caixas(clinica_id) WHERE status = 'aberto';

-- ============================================================================
-- >>> 20261204000300_dinheiro_fase1_pix_unico.sql
-- ============================================================================
-- ============================================================================
-- Dinheiro, fase 1, item 1.6 (Banca 28/11, C1): Pix sem duplicar
-- ----------------------------------------------------------------------------
-- Cada clique em "Pagar" criava um Pix novo para o mesmo agendamento. O cliente
-- podia pagar dois e a clínica tinha de devolver um.
--
-- Correção:
--   - process-payment devolve o Pix pendente que ainda vale (mesmo tipo e
--     valor, criado hoje) e cancela no Asaas o que não serve mais;
--   - índice único parcial: um Pix pendente por agendamento. Segura também
--     dois pedidos ao mesmo tempo (clique duplo, duas abas).
--
-- Antes do índice, se um agendamento já tiver mais de um Pix pendente, os mais
-- antigos ficam como 'falhou' com uma observação. Se algum deles for pago mesmo
-- assim, o webhook confirma normalmente (fn_pagamento_confirmar aceita
-- qualquer status).
--
-- Teste: supabase/tests/dinheiro_fase1_pix_unico.sql
-- ============================================================================

UPDATE public.pagamentos_transacoes t
   SET status = 'falhou',
       mensagem = concat_ws(E'\n', NULLIF(t.mensagem, ''),
                            'Pix substituído por uma nova cobrança (limpeza de 04/12/2026).')
 WHERE t.status = 'pendente'
   AND t.metodo = 'pix'
   AND t.agendamento_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.pagamentos_transacoes o
                WHERE o.agendamento_id = t.agendamento_id
                  AND o.status = 'pendente' AND o.metodo = 'pix'
                  AND (o.criado_em, o.id) > (t.criado_em, t.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_um_pix_pendente
    ON public.pagamentos_transacoes(agendamento_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND agendamento_id IS NOT NULL;

-- ============================================================================
-- >>> 20261204000400_dinheiro_fase1_troca_plano.sql
-- ============================================================================
-- ============================================================================
-- Dinheiro, fase 1, item 1.5 (Avaliação geral, H3): troca de plano com proração
-- ----------------------------------------------------------------------------
-- Antes, subscription-manage mudava o plano_id na hora e o preço só no próximo
-- vencimento. O upgrade liberava o plano maior sem cobrar nada até lá; o
-- downgrade tirava na hora recursos que a clínica já tinha pago.
--
-- Agora cada troca pedida vira uma linha em assinaturas_trocas:
--   - 'upgrade': a diferença proporcional é cobrada à parte (gateway_payment_id).
--     O plano só muda quando o asaas-platform-webhook confirma esse pagamento.
--   - 'agendada' (downgrade ou troca de ciclo): o plano muda quando a cobrança
--     do período seguinte (vencimento >= vale_em) é paga.
-- Uma troca aguardando por clínica (índice único). Teste grátis e diferença
-- abaixo de R$ 5 continuam trocando na hora, sem linha aguardando.
--
-- Só as Edge Functions (service_role) gravam. O admin da clínica lê.
--
-- Teste: supabase/tests/dinheiro_fase1_troca_plano.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.assinaturas_trocas (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    tipo               TEXT NOT NULL CHECK (tipo IN ('upgrade', 'agendada')),
    plano_id_de        UUID REFERENCES public.planos_assinatura(id) ON DELETE SET NULL,
    ciclo_de           TEXT,
    -- Valor da recorrência antes da troca (para desfazer a agendada).
    valor_ciclo_de     NUMERIC(10,2),
    plano_id           UUID NOT NULL REFERENCES public.planos_assinatura(id),
    ciclo              TEXT NOT NULL CHECK (ciclo IN ('mensal', 'semestral', 'anual')),
    -- Valor cheio do novo ciclo (o que a recorrência passa a cobrar).
    valor_ciclo        NUMERIC(10,2) NOT NULL CHECK (valor_ciclo >= 0),
    -- Upgrade: diferença proporcional cobrada à parte.
    diferenca          NUMERIC(10,2) CHECK (diferenca IS NULL OR diferenca >= 0),
    gateway_payment_id TEXT UNIQUE,
    url_fatura         TEXT,
    -- Agendada: a partir de quando vale (fim do período pago).
    vale_em            TIMESTAMPTZ,
    status             TEXT NOT NULL DEFAULT 'aguardando'
                       CHECK (status IN ('aguardando', 'aplicada', 'cancelada', 'vencida')),
    criado_por         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    aplicada_em        TIMESTAMPTZ,
    CHECK (tipo <> 'agendada' OR vale_em IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_assinaturas_trocas_uma_aguardando
    ON public.assinaturas_trocas(clinica_id) WHERE status = 'aguardando';
CREATE INDEX IF NOT EXISTS idx_assinaturas_trocas_clinica
    ON public.assinaturas_trocas(clinica_id, criado_em DESC);

ALTER TABLE public.assinaturas_trocas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assinaturas_trocas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.assinaturas_trocas TO authenticated;
GRANT ALL ON public.assinaturas_trocas TO service_role;
DROP POLICY IF EXISTS "Trocas de plano: admin da clínica vê" ON public.assinaturas_trocas;
CREATE POLICY "Trocas de plano: admin da clínica vê" ON public.assinaturas_trocas
    FOR SELECT TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ----------------------------------------------------------------------------
-- Efetiva o plano e o ciclo na assinatura. O cupom restrito a outros planos
-- ou ciclos deixa de valer (a mesma regra que a Edge Function já usava).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_troca_plano_efetivar(p_clinica UUID, p_plano UUID, p_ciclo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_perde BOOLEAN;
BEGIN
    SELECT c.id IS NOT NULL AND (
               (COALESCE(cardinality(c.planos_ids), 0) > 0 AND NOT (p_plano = ANY (c.planos_ids)))
            OR (COALESCE(cardinality(c.ciclos), 0) > 0 AND NOT (p_ciclo = ANY (c.ciclos))))
      INTO v_perde
      FROM public.assinaturas_clinicas a
      LEFT JOIN public.cupons c ON c.id = a.cupom_id
     WHERE a.clinica_id = p_clinica;

    UPDATE public.assinaturas_clinicas
       SET plano_id = p_plano,
           ciclo = p_ciclo,
           cupom_id = CASE WHEN v_perde THEN NULL ELSE cupom_id END,
           cupom_codigo = CASE WHEN v_perde THEN NULL ELSE cupom_codigo END,
           cupom_tipo = CASE WHEN v_perde THEN NULL ELSE cupom_tipo END,
           cupom_valor = CASE WHEN v_perde THEN NULL ELSE cupom_valor END,
           cupom_cobrancas_restantes = CASE WHEN v_perde THEN NULL ELSE cupom_cobrancas_restantes END,
           atualizado_em = now()
     WHERE clinica_id = p_clinica;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_troca_plano_efetivar(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_troca_plano_efetivar(UUID, UUID, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- Chamada pelo webhook a cada pagamento confirmado da clínica. Aplica:
--   - o upgrade cuja cobrança da diferença é este pagamento;
--   - a troca agendada, quando o pagamento é do período em que ela vale.
-- Devolve a troca aplicada (JSON) ou NULL. Aplicar duas vezes não muda nada.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_troca_plano_no_pagamento(
    p_clinica UUID,
    p_payment_id TEXT,
    p_vencimento DATE
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.assinaturas_trocas;
BEGIN
    SELECT * INTO v
      FROM public.assinaturas_trocas t
     WHERE t.clinica_id = p_clinica
       AND t.status = 'aguardando'
       AND (   (t.tipo = 'upgrade' AND t.gateway_payment_id = p_payment_id)
            OR (t.tipo = 'agendada' AND p_vencimento IS NOT NULL
                AND p_vencimento >= (t.vale_em AT TIME ZONE 'UTC')::date))
     FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    PERFORM public.fn_troca_plano_efetivar(v.clinica_id, v.plano_id, v.ciclo);
    UPDATE public.assinaturas_trocas
       SET status = 'aplicada', aplicada_em = now()
     WHERE id = v.id;

    RETURN jsonb_build_object(
        'id', v.id, 'tipo', v.tipo, 'plano_id', v.plano_id,
        'ciclo', v.ciclo, 'valor_ciclo', v.valor_ciclo);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_troca_plano_no_pagamento(UUID, TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_troca_plano_no_pagamento(UUID, TEXT, DATE) TO service_role;

-- ============================================================================
-- >>> 20261204000500_fidelidade_resgate_seguro.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, itens 2.1 (Banca 28/11, C2) e 2.5 (Avaliação geral, H4): resgate de
-- pontos seguro
-- ----------------------------------------------------------------------------
-- 2.1: o checkout e o pagamento no balcão resgatavam a recompensa (gastando os
--      pontos e aplicando o desconto) antes de cobrar. Se o cartão era recusado,
--      os pontos sumiam; e a nova tentativa batia em "já tem desconto".
-- 2.5: a recompensa "produto grátis" zerava o valor do serviço, e "serviço
--      grátis" zerava qualquer serviço, mesmo um diferente do da recompensa.
--
-- Correção:
--   - fidelidade_resgatar é idempotente por agendamento: se o mesmo resgate já
--     está ativo nele, devolve a recompensa sem gastar pontos de novo.
--   - fidelidade_desfazer_resgate(agendamento): devolve os pontos e tira o
--     desconto, enquanto o agendamento não foi pago. As telas chamam quando a
--     cobrança falha.
--   - No agendamento, o valor só muda com desconto (percentual ou em reais) e
--     com o serviço grátis do próprio serviço. Produto grátis e brinde são
--     entregues na clínica: o resgate fica registrado, o valor não muda.
--
-- Um resgate é "ativo" no agendamento enquanto a soma dos lançamentos de
-- origem 'resgate' dele for negativa (o desfazer lança os pontos de volta).
--
-- Teste: supabase/tests/fidelidade_resgate_seguro.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
    v_ativo    UUID;
BEGIN
    -- O próprio cliente resgata; em nome dele, só quem tem caixa.
    IF NOT (auth.uid() = p_cliente
            OR public.has_permissao(p_clinica, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para resgatar.';
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION 'Programa de fidelidade inativo.'; END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recompensa indisponível.'; END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION 'Agendamento inválido para o resgate.';
        END IF;

        -- Nova tentativa do mesmo resgate (cobrança anterior falhou ou a tela
        -- recarregou): não gasta pontos de novo (2.1).
        v_ativo := public.fn_resgate_ativo_no_agendamento(p_agendamento);
        IF v_ativo IS NOT NULL THEN
            IF v_ativo = p_recompensa THEN
                RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
                RETURN;
            END IF;
            RAISE EXCEPTION 'Este agendamento já tem outra recompensa aplicada.';
        END IF;

        -- Serviço grátis só zera o próprio serviço da recompensa (2.5).
        IF v_rec.tipo = 'servico_gratis' AND v_rec.servico_id IS NOT NULL
           AND v_rec.servico_id IS DISTINCT FROM v_ag.servico_id THEN
            RAISE EXCEPTION 'Esta recompensa vale só para outro serviço.';
        END IF;

        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
        -- Produto grátis e brinde não mexem no valor; os demais não se somam a
        -- outro desconto.
        IF v_rec.tipo IN ('desconto_percentual', 'credito_reais', 'servico_gratis')
           AND COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION 'Este agendamento já foi pago ou já tem desconto.';
        END IF;
    END IF;

    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION 'Pontos insuficientes.'; END IF;

    IF p_agendamento IS NOT NULL THEN
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := CASE v_rec.tipo
            WHEN 'desconto_percentual' THEN round(v_base * LEAST(COALESCE(v_rec.valor, 0), 100) / 100, 2)
            WHEN 'credito_reais'       THEN LEAST(COALESCE(v_rec.valor, 0), v_base)
            WHEN 'servico_gratis'      THEN v_base
            ELSE 0
        END;
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fidelidade_resgatar(UUID, UUID, UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- Recompensa com resgate ativo no agendamento (NULL se não há).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_resgate_ativo_no_agendamento(p_agendamento UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT t.recompensa_id
      FROM public.fidelidade_transacoes t
     WHERE t.agendamento_id = p_agendamento AND t.origem = 'resgate'
     GROUP BY t.recompensa_id
    HAVING SUM(t.pontos) < 0
     LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_resgate_ativo_no_agendamento(UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Desfaz o resgate do agendamento ainda não pago: devolve os pontos e tira o
-- desconto. Devolve true quando desfez; false quando não havia resgate ativo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fidelidade_desfazer_resgate(p_agendamento UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag    public.agendamentos;
    v_rec   UUID;
    v_pts   INT;
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agendamento não encontrado.'; END IF;
    IF NOT (auth.uid() = v_ag.cliente_id
            OR public.has_permissao(v_ag.clinica_id, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para desfazer o resgate.';
    END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || v_ag.clinica_id::text || ':' || v_ag.cliente_id::text, 0));

    v_rec := public.fn_resgate_ativo_no_agendamento(p_agendamento);
    IF v_rec IS NULL THEN
        RETURN false;
    END IF;
    IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
        RAISE EXCEPTION 'O agendamento já foi pago; o resgate não pode ser desfeito.';
    END IF;

    SELECT -SUM(t.pontos)::INT INTO v_pts
      FROM public.fidelidade_transacoes t
     WHERE t.agendamento_id = p_agendamento AND t.origem = 'resgate' AND t.recompensa_id = v_rec;

    -- Tira o desconto que o resgate aplicou.
    IF COALESCE(v_ag.desconto_valor, 0) > 0 THEN
        UPDATE public.agendamentos
           SET valor_total     = COALESCE(valor_original, valor_total + desconto_valor),
               desconto_valor  = 0,
               desconto_tipo   = NULL,
               desconto_motivo = NULL,
               desconto_aplicado_em = NULL
         WHERE id = v_ag.id;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (v_ag.clinica_id, v_ag.cliente_id, v_pts, 'ajuste', 'resgate', p_agendamento, v_rec, auth.uid(),
            'Resgate desfeito: a cobrança não foi concluída');
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fidelidade_desfazer_resgate(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fidelidade_desfazer_resgate(UUID) TO authenticated;

-- ============================================================================
-- >>> 20261204000600_comissao_relatorio.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.6 (Banca 28/11, S12): comissão numa RPC única
-- ----------------------------------------------------------------------------
-- O relatório de comissão da profissional somava valor_comissao (gravado pelos
-- triggers) e, para o "a receber", fazia no navegador valor_total × % atual.
-- Na sessão de pacote o banco paga valor do contrato ÷ sessões × %, e o
-- navegador mostrava R$ 0. Duas regras para a mesma conta.
--
-- relatorio_comissao_profissional devolve o relatório pronto; o app só mostra.
-- A previsão usa a mesma conta dos triggers fn_recalcular_comissao_agendamento
-- (avulso) e fn_atualizar_sessao_pacote (sessão de pacote).
--
-- Quem vê: a própria profissional, quem tem "caixa" na clínica (admin
-- incluso) e o super admin.
--
-- Teste: supabase/tests/comissao_relatorio.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.relatorio_comissao_profissional(
    p_clinica UUID,
    p_profissional UUID,
    p_inicio TIMESTAMPTZ,
    p_fim TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pct_at  NUMERIC;
    v_pct_pr  NUMERIC;
    v_at      NUMERIC;
    v_qtd     INT;
    v_dia     JSONB;
    v_serv    JSONB;
    v_prod    NUMERIC;
    v_porprod JSONB;
    v_rec     NUMERIC;
    v_rec_qtd INT;
BEGIN
    IF auth.uid() IS NULL OR NOT (
           (p_profissional = auth.uid() AND public.is_clinic_member(p_clinica))
        OR public.has_permissao(p_clinica, 'caixa')
        OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(p.comissao_agendamentos_percentual, 0), COALESCE(p.comissao_produtos_percentual, 0)
      INTO v_pct_at, v_pct_pr
      FROM public.perfis p WHERE p.id = p_profissional;

    -- Atendimentos pagos no período: a comissão gravada pelos triggers.
    WITH pagos AS (
        SELECT COALESCE(a.valor_comissao, 0) AS comissao, a.data_pagamento,
               COALESCE(s.nome, 'Outros') AS servico
          FROM public.agendamentos a
          LEFT JOIN public.servicos s ON s.id = a.servico_id
         WHERE a.clinica_id = p_clinica
           AND a.profissional_id = p_profissional
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento >= p_inicio AND a.data_pagamento <= p_fim
    ),
    dia AS (
        SELECT to_char((data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d,
               SUM(comissao) AS v
          FROM pagos GROUP BY 1
    ),
    serv AS (
        SELECT servico, SUM(comissao) AS v FROM pagos GROUP BY 1
    )
    SELECT (SELECT COALESCE(SUM(comissao), 0) FROM pagos),
           (SELECT count(*)::INT FROM pagos),
           (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d), '[]'::jsonb) FROM dia),
           (SELECT COALESCE(jsonb_object_agg(servico, v), '{}'::jsonb) FROM serv)
      INTO v_at, v_qtd, v_dia, v_serv;

    -- Produtos vendidos no período.
    WITH vendas AS (
        SELECT COALESCE(pr.nome, 'Outros') AS produto,
               SUM(COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)) AS v
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND v.profissional_id = p_profissional
           AND v.criado_em >= p_inicio AND v.criado_em <= p_fim
         GROUP BY 1
    )
    SELECT COALESCE(SUM(v), 0), COALESCE(jsonb_object_agg(produto, v), '{}'::jsonb)
      INTO v_prod, v_porprod
      FROM vendas;

    -- Previsto: marcados a partir do início do período e ainda não pagos, com
    -- o % atual e a mesma conta dos triggers.
    SELECT count(*)::INT,
           COALESCE(SUM(CASE
               WHEN a.pacote_contratado_id IS NOT NULL AND COALESCE(pc.sessoes_totais, 0) > 0
                   THEN ROUND((COALESCE(pc.valor_pago, 0) / pc.sessoes_totais * v_pct_at / 100)::numeric, 2)
               ELSE ROUND((COALESCE(a.valor_total, 0) * v_pct_at / 100)::numeric, 2)
           END), 0)
      INTO v_rec_qtd, v_rec
      FROM public.agendamentos a
      LEFT JOIN public.pacotes_contratados pc ON pc.id = a.pacote_contratado_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND NOT COALESCE(a.pago, false)
       AND a.status IN ('pendente', 'confirmado', 'concluido')
       AND a.data_hora >= p_inicio;

    RETURN jsonb_build_object(
        'pct_atendimentos',   v_pct_at,
        'pct_produtos',       v_pct_pr,
        'atendimentos',       v_at,
        'atendimentos_pagos', v_qtd,
        'por_dia',            v_dia,
        'por_servico',        v_serv,
        'produtos',           v_prod,
        'por_produto',        v_porprod,
        'total',              v_at + v_prod,
        'a_receber',          v_rec,
        'a_receber_qtd',      v_rec_qtd);
END;
$$;
REVOKE ALL ON FUNCTION public.relatorio_comissao_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.relatorio_comissao_profissional(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;

-- ============================================================================
-- >>> 20261204000700_seguranca_cupom_avaliacoes.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, itens 2.12 (Avaliação geral, H10) e 2.13 (H11)
-- ----------------------------------------------------------------------------
-- 2.12: validar_cupom era aberta a anônimos, sem limite e com um motivo para
--       cada caso (não existe, inativo, expirado, esgotado). Dava para testar
--       códigos à vontade e saber quais existem.
--       Agora: só com login, no máximo 10 tentativas a cada 15 minutos por
--       pessoa e resposta genérica ('invalido') para o código que não serve.
--       'plano' e 'ciclo' continuam: só aparecem para um código válido, e a
--       tela usa para dizer onde ele vale.
-- 2.13: get_clinic_reviews (pública) devolvia o nome completo de quem avaliou
--       e aceitava qualquer limite. Agora devolve "Maria S." e no máximo 50.
--
-- Teste: supabase/tests/seguranca_cupom_avaliacoes.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 2.12 Cupom
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cupom_tentativas (
    id         BIGSERIAL PRIMARY KEY,
    usuario_id UUID NOT NULL,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cupom_tentativas_usuario
    ON public.cupom_tentativas(usuario_id, criado_em DESC);
ALTER TABLE public.cupom_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cupom_tentativas FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cupom_tentativas_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validar_cupom(p_codigo text, p_plano_id uuid DEFAULT NULL, p_ciclo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c       RECORD;
    v_uid   UUID := auth.uid();
    v_tent  INT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'sem_login');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('cupom:' || v_uid::text, 0));
    SELECT count(*) INTO v_tent
      FROM public.cupom_tentativas t
     WHERE t.usuario_id = v_uid AND t.criado_em > now() - interval '15 minutes';
    IF v_tent >= 10 THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'muitas_tentativas');
    END IF;
    INSERT INTO public.cupom_tentativas (usuario_id) VALUES (v_uid);
    -- Limpeza do que já não conta.
    DELETE FROM public.cupom_tentativas t
     WHERE t.usuario_id = v_uid AND t.criado_em < now() - interval '1 day';

    SELECT * INTO c FROM public.cupons cu WHERE upper(cu.codigo) = upper(btrim(p_codigo)) LIMIT 1;
    IF NOT FOUND
       OR NOT c.ativo
       OR (c.validade IS NOT NULL AND c.validade < current_date)
       OR (c.max_usos IS NOT NULL AND c.usos >= c.max_usos) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'invalido');
    END IF;
    IF p_plano_id IS NOT NULL AND c.planos_ids IS NOT NULL AND NOT (p_plano_id = ANY (c.planos_ids)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'plano');
    END IF;
    IF p_ciclo IS NOT NULL AND c.ciclos IS NOT NULL AND NOT (p_ciclo = ANY (c.ciclos)) THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ciclo');
    END IF;
    RETURN jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor,
                              'duracao', c.duracao_cobrancas);
END;
$$;
REVOKE ALL ON FUNCTION public.validar_cupom(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_cupom(text, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2.13 Avaliações públicas
-- ----------------------------------------------------------------------------
-- "Maria Silva Souza" → "Maria S."; "Maria" → "Maria".
CREATE OR REPLACE FUNCTION public.fn_nome_abreviado(p_nome TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    WITH n AS (SELECT regexp_replace(btrim(COALESCE(p_nome, '')), '\s+', ' ', 'g') AS v)
    SELECT CASE
        WHEN v = '' THEN NULL
        WHEN position(' ' IN v) = 0 THEN v
        ELSE split_part(v, ' ', 1) || ' ' || upper(left(regexp_replace(v, '^.* ', ''), 1)) || '.'
    END
    FROM n;
$$;

CREATE OR REPLACE FUNCTION public.get_clinic_reviews(
    p_clinica UUID,
    p_limit   INT DEFAULT 50
) RETURNS TABLE (
    id               UUID,
    nota             INT,
    comentario       TEXT,
    tags             JSONB,
    criado_em        TIMESTAMPTZ,
    cliente_nome     TEXT,
    cliente_avatar   TEXT,
    servico_nome     TEXT,
    profissional_nome TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        a.id, a.nota, a.comentario, a.tags, a.criado_em,
        public.fn_nome_abreviado(c.nome_completo), c.avatar_url,
        s.nome, p.nome_completo
    FROM public.avaliacoes a
    LEFT JOIN public.perfis       c  ON c.id  = a.cliente_id
    LEFT JOIN public.agendamentos ag ON ag.id = a.agendamento_id
    LEFT JOIN public.servicos     s  ON s.id  = ag.servico_id
    LEFT JOIN public.perfis       p  ON p.id  = a.profissional_id
    WHERE a.clinica_id = p_clinica
    ORDER BY a.criado_em DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 0), 50);
$$;
GRANT EXECUTE ON FUNCTION public.get_clinic_reviews(UUID, INT) TO anon, authenticated;

-- ============================================================================
-- >>> 20261204000800_seguranca_buckets_publicos.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.7 (Avaliação geral, H5): buckets públicos
-- ----------------------------------------------------------------------------
-- Antes (C11), qualquer conta logada enviava qualquer arquivo, de qualquer
-- tamanho e tipo, em qualquer caminho dos buckets públicos: dava para hospedar
-- HTML ou SVG com script na URL pública do projeto, ou encher o storage.
--
-- Agora:
--   - cada bucket público aceita só JPG, PNG, WebP e GIF de até 5 MB (o
--     storage recusa o resto antes de gravar);
--   - o primeiro nível do caminho diz de quem é o arquivo:
--       {clinica_id}/...  imagens da clínica; só a equipe dela envia;
--       {user_id}/...     avatar e fotos de avaliação da própria pessoa;
--     'avaliacoes' só aceita a pasta da pessoa; 'perfis' aceita as duas;
--     'servicos', 'produtos', 'promocoes' e 'clinicas', só a da clínica.
--   - alterar e apagar seguem só do dono do arquivo (C11), e o arquivo não
--     pode ser movido para uma pasta onde a pessoa não poderia enviar.
-- Arquivos antigos (sem pasta) continuam públicos e nos mesmos lugares.
--
-- Teste: supabase/tests/seguranca_c11_storage.sql
-- ============================================================================

UPDATE storage.buckets
   SET file_size_limit    = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
 WHERE id IN ('perfis', 'servicos', 'produtos', 'promocoes', 'avaliacoes', 'clinicas');

-- A pessoa logada pode gravar `p_nome` no bucket público `p_bucket`?
CREATE OR REPLACE FUNCTION public.fn_pasta_upload_permitida(p_bucket TEXT, p_nome TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_txt   TEXT;
    v_pasta UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    IF public.is_super_admin() THEN
        RETURN true;
    END IF;
    IF p_nome IS NULL OR position('/' IN p_nome) = 0 THEN
        RETURN false;
    END IF;
    v_txt := split_part(p_nome, '/', 1);
    IF v_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN false;
    END IF;
    v_pasta := v_txt::uuid;

    RETURN CASE p_bucket
        WHEN 'avaliacoes' THEN v_pasta = auth.uid()
        WHEN 'perfis'     THEN v_pasta = auth.uid() OR public.is_clinic_member(v_pasta)
        WHEN 'servicos'   THEN public.is_clinic_member(v_pasta)
        WHEN 'produtos'   THEN public.is_clinic_member(v_pasta)
        WHEN 'promocoes'  THEN public.is_clinic_member(v_pasta)
        WHEN 'clinicas'   THEN public.is_clinic_member(v_pasta)
        ELSE false
    END;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_pasta_upload_permitida(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pasta_upload_permitida(TEXT, TEXT) TO authenticated;

DROP POLICY IF EXISTS "Storage: upload autenticado" ON storage.objects;
CREATE POLICY "Storage: upload autenticado" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND public.fn_pasta_upload_permitida(bucket_id, name));

DROP POLICY IF EXISTS "Storage: update autenticado" ON storage.objects;
CREATE POLICY "Storage: update autenticado" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()))
    WITH CHECK (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
                AND (owner_id = auth.uid()::text OR public.is_super_admin())
                AND public.fn_pasta_upload_permitida(bucket_id, name));

-- ============================================================================
-- >>> 20261204000900_seguranca_tamanho_textos.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.8 (Avaliação geral, H6): tamanho máximo dos textos
-- ----------------------------------------------------------------------------
-- Nenhum campo de texto tinha limite no banco: um nome ou comentário de
-- megabytes entrava pela API e ia parar nas telas públicas, nas notificações
-- e nos relatórios. O formato do slug já é conferido desde a fase 1
-- (chk_clinicas_slug_formato).
--
-- Cada limite é um CHECK NOT VALID: vale para o que for gravado daqui em
-- diante e não reprova dado antigo. Os limites são folgados, acima do que as
-- telas pedem.
--
-- Teste: supabase/tests/seguranca_tamanho_textos.sql
-- ============================================================================

DO $$
DECLARE
    r RECORD;
    v_nome TEXT;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('perfis',                 'nome_completo',        150),
            ('perfis',                 'telefone',              30),
            ('perfis',                 'cargo',                100),
            ('perfis',                 'observacoes_internas', 5000),
            ('clinicas',               'nome_comercial',       150),
            ('clinicas',               'descricao',           5000),
            ('clinicas',               'endereco',             300),
            ('clinicas',               'cidade',               100),
            ('categorias',             'nome',                 100),
            ('servicos',               'nome',                 150),
            ('servicos',               'descricao',           5000),
            ('produtos',               'nome',                 150),
            ('produtos',               'descricao',           5000),
            ('pacotes_templates',      'titulo',               150),
            ('pacotes_templates',      'descricao',           5000),
            ('promocoes',              'titulo',               150),
            ('promocoes',              'subtitulo',            300),
            ('avaliacoes',             'comentario',          2000),
            ('agendamentos',           'observacoes',         5000),
            ('agendamentos',           'desconto_motivo',      300),
            ('agendamentos',           'convenio_nome',        150),
            ('fidelidade_recompensas', 'titulo',               150),
            ('fidelidade_recompensas', 'descricao',           1000),
            ('cupons',                 'codigo',                40),
            ('notificacoes',           'titulo',               300),
            ('notificacoes',           'mensagem',            5000)
        ) AS t(tabela, coluna, maximo)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = r.tabela
                          AND c.column_name = r.coluna) THEN
            RAISE EXCEPTION 'Sem a coluna %.%.', r.tabela, r.coluna;
        END IF;
        v_nome := format('chk_%s_%s_tamanho', r.tabela, r.coluna);
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.tabela, v_nome);
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (char_length(%I) <= %s) NOT VALID',
                       r.tabela, v_nome, r.coluna, r.maximo);
    END LOOP;
END $$;

-- ============================================================================
-- >>> 20261204001000_seguranca_privilegios_funcoes.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.11 (Banca 28/11, H9): funções auxiliares fechadas para visitantes
-- ----------------------------------------------------------------------------
-- Toda função nova em public nascia executável por PUBLIC (padrão do Postgres)
-- e por anon (padrão do Supabase). As auxiliares fn_clinic_plan_limits,
-- has_permissao, is_clinic_member e fn_preco_vigente_servico ficavam
-- chamáveis por um visitante: fn_clinic_plan_limits mostrava os limites e os
-- recursos do plano de qualquer clínica.
--
-- Agora as quatro deixam de ser executáveis por PUBLIC e anon. Seguem com
-- authenticated (as policies RLS e os gatilhos as chamam como o usuário
-- logado) e service_role. Nenhuma policy que vale para anon usa essas funções
-- (todas são TO authenticated), e o app não as chama por RPC.
--
-- O padrão para funções novas (ALTER DEFAULT PRIVILEGES ... REVOKE FROM
-- PUBLIC) ficou de fora: no Postgres ele só vale para o banco todo, não por
-- schema, e fecharia também as funções pg_temp dos testes SQL, que rodam como
-- authenticated e anon. As migrations seguem a regra de dar REVOKE/GRANT
-- explícito em cada função nova.
--
-- Teste: supabase/tests/seguranca_privilegios_funcoes.sql
-- ============================================================================

REVOKE ALL ON FUNCTION public.fn_clinic_plan_limits(UUID)       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permissao(UUID, TEXT)         FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_clinic_member(UUID)            FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_preco_vigente_servico(UUID)    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.fn_clinic_plan_limits(UUID)    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permissao(UUID, TEXT)      TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_clinic_member(UUID)         TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_preco_vigente_servico(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261204001100_pagamento_cartao_pagina.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.14 (Avaliação geral, H12): cartão pela página do Asaas
-- ----------------------------------------------------------------------------
-- O checkout pedia número, validade e CVV no app e os mandava para a Edge
-- Function process-payment. Agora ela só cria a cobrança e o app manda a
-- pessoa para a página de pagamento do Asaas, onde o cartão é digitado.
--
--   - link_pagamento: endereço dessa página, para mostrar de novo se a pessoa
--     voltar ao checkout;
--   - um cartão pendente por agendamento, como o Pix (item 1.6): clique duplo
--     ou duas abas não criam duas cobranças. Se um agendamento já tiver mais
--     de um cartão pendente, só o mais novo continua pendente.
--
-- Teste: supabase/tests/pagamento_cartao_pagina.sql
-- ============================================================================

ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS link_pagamento TEXT;

ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pagamentos_transacoes_link_pagamento_tamanho;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pagamentos_transacoes_link_pagamento_tamanho
    CHECK (link_pagamento IS NULL OR char_length(link_pagamento) <= 2000);

UPDATE public.pagamentos_transacoes t
   SET status = 'falhou',
       mensagem = concat_ws(E'\n', NULLIF(t.mensagem, ''),
                            'Cartão substituído pela página de pagamento (04/12/2026).')
 WHERE t.status = 'pendente'
   AND t.metodo = 'cartao_credito'
   AND t.agendamento_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.pagamentos_transacoes o
                WHERE o.agendamento_id = t.agendamento_id
                  AND o.status = 'pendente' AND o.metodo = 'cartao_credito'
                  AND (o.criado_em, o.id) > (t.criado_em, t.id));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_um_cartao_pendente
    ON public.pagamentos_transacoes(agendamento_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND agendamento_id IS NOT NULL;

-- ============================================================================
-- >>> 20261204001200_estoque_nao_negativo.sql
-- ============================================================================
-- ============================================================================
-- Fase 2, item 2.21 (Banca 28/11, C13): estoque de produto nunca negativo
-- ----------------------------------------------------------------------------
-- O formulário aceitava "-5" e o banco gravava. Agora estoque atual e mínimo
-- precisam ser >= 0. Produto que já estava negativo (vendas antigas, antes da
-- trava de quantidade) volta para 0, com um 'ajuste' no histórico de estoque
-- para a clínica ver o que mudou.
--
-- Teste: supabase/tests/estoque_nao_negativo.sql
-- ============================================================================

INSERT INTO public.historico_estoque (produto_id, clinica_id, tipo_movimentacao, quantidade, motivo)
SELECT p.id, p.clinica_id, 'ajuste', -p.estoque_atual,
       'Estoque negativo corrigido para 0 (04/12/2026).'
  FROM public.produtos p
 WHERE p.estoque_atual < 0;

UPDATE public.produtos SET estoque_atual = 0 WHERE estoque_atual < 0;
UPDATE public.produtos SET estoque_minimo = 0 WHERE estoque_minimo < 0;

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_estoque_atual;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_estoque_atual CHECK (estoque_atual IS NULL OR estoque_atual >= 0);

ALTER TABLE public.produtos DROP CONSTRAINT IF EXISTS chk_produtos_estoque_minimo;
ALTER TABLE public.produtos
    ADD CONSTRAINT chk_produtos_estoque_minimo CHECK (estoque_minimo IS NULL OR estoque_minimo >= 0);

-- ============================================================================
-- >>> 20261204001300_agenda_trava_profissional.sql
-- ============================================================================
-- ============================================================================
-- Fase 3, item 3.2: duas reservas ao mesmo tempo no mesmo horário
-- Teste: supabase/tests/agenda_mesmo_horario.sql
-- ----------------------------------------------------------------------------
-- verificar_disponibilidade_agendamento contava os atendimentos sobrepostos
-- sem trava. Duas reservas da mesma vaga ao mesmo tempo não enxergavam uma à
-- outra (nenhuma estava gravada ainda) e as duas passavam.
--
-- Agora a função pega uma trava da agenda do profissional antes de contar.
-- A segunda reserva espera a primeira terminar e, com ela gravada, é recusada.
-- A trava é da transação (solta sozinha no fim) e só segura reservas do
-- mesmo profissional. O resto da função é o mesmo.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verificar_disponibilidade_agendamento()
RETURNS TRIGGER AS $$
DECLARE
    v_dur INT;
    v_fim TIMESTAMPTZ;
    v_conf INT;
BEGIN
    IF NEW.status IN ('cancelado','ausente') THEN
        RETURN NEW;
    END IF;

    -- Uma reserva por vez na agenda deste profissional.
    PERFORM pg_advisory_xact_lock(hashtextextended('agenda:' || NEW.profissional_id::text, 0));

    SELECT duracao_minutos INTO v_dur FROM public.servicos WHERE id = NEW.servico_id;
    IF v_dur IS NULL THEN v_dur := 60; END IF;
    v_fim := NEW.data_hora + (v_dur || ' minutes')::interval;

    SELECT COUNT(*) INTO v_conf
    FROM public.agendamentos a
    JOIN public.servicos s ON a.servico_id = s.id
    WHERE a.profissional_id = NEW.profissional_id
      AND a.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND a.status NOT IN ('cancelado','ausente')
      AND a.data_hora < v_fim
      AND (a.data_hora + (COALESCE(s.duracao_minutos, 60) || ' minutes')::interval) > NEW.data_hora;

    IF v_conf > 0 THEN
        RAISE EXCEPTION 'Horário indisponível: este profissional já tem outro atendimento sobreposto (mesmo em clínica diferente).';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- >>> 20261205000000_lgpd_log_prontuario.sql
-- ============================================================================
-- ============================================================================
-- Fase 4, item 4.3 (LGPD): log de acesso ao prontuário e retenção
-- Teste: supabase/tests/lgpd_log_prontuario.sql
-- ----------------------------------------------------------------------------
-- Ficha de anamnese, termo assinado e fotos antes/depois são dado de saúde
-- (dado sensível, art. 11 da LGPD). Agora fica registrado quem da equipe
-- abriu, criou, editou ou excluiu cada um, e quando:
--   * mudanças: trigger nas tabelas, sem depender da tela;
--   * leitura: o Postgres não tem trigger de SELECT, então a tela chama
--     registrar_acesso_prontuario com os ids que abriu. O banco confere de qual
--     clínica e de qual cliente é cada id e se quem chama é da equipe dela:
--     ninguém grava acesso em nome de outra clínica.
-- O próprio cliente mexendo no que é dele não entra (não é acesso de terceiro).
-- Edições e leituras repetidas do mesmo registro pela mesma pessoa contam uma
-- vez a cada 10 minutos, para o salvar automático não lotar o log.
--
-- O log só é gravado por essas funções: ninguém do app insere, altera ou
-- apaga. Leem o admin da clínica, o super admin e o próprio cliente.
-- Sem chave estrangeira em clínica e cliente de propósito: o histórico
-- continua mesmo depois de o registro, o cliente ou a clínica sumirem.
--
-- Retenção (limpar_dados_vencidos, todo dia às 00:17 de Brasília):
--   * log de acesso ao prontuário: 5 anos
--   * notificação já lida: 1 ano
--   * lembrete de WhatsApp enviado (telefone e texto): 1 ano
--   * evento de webhook do Asaas (só evita processar duas vezes): 1 ano
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.auditoria_acesso (
    id          BIGSERIAL PRIMARY KEY,
    clinica_id  UUID NOT NULL,
    cliente_id  UUID NOT NULL,
    usuario_id  UUID,
    recurso     TEXT NOT NULL CHECK (recurso IN ('ficha', 'termo', 'fotos')),
    recurso_id  UUID,
    acao        TEXT NOT NULL CHECK (acao IN ('ver', 'criar', 'editar', 'excluir')),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_cliente
    ON public.auditoria_acesso(clinica_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_recurso
    ON public.auditoria_acesso(recurso_id, usuario_id, acao, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_acesso_criado
    ON public.auditoria_acesso(criado_em);

ALTER TABLE public.auditoria_acesso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auditoria_acesso FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.auditoria_acesso TO authenticated;
REVOKE ALL ON SEQUENCE public.auditoria_acesso_id_seq FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Auditoria: ler" ON public.auditoria_acesso;
CREATE POLICY "Auditoria: ler" ON public.auditoria_acesso
    FOR SELECT TO authenticated
    USING (public.is_super_admin() OR public.is_clinic_admin(clinica_id) OR auth.uid() = cliente_id);

-- ----------------------------------------------------------------------------
-- Grava uma linha (uso interno). Ignora quem não está logado e o próprio
-- cliente; 'ver' e 'editar' repetidos em 10 minutos contam uma vez.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auditoria_acesso_gravar(
    p_clinica UUID, p_cliente UUID, p_recurso TEXT, p_recurso_id UUID, p_acao TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL OR p_clinica IS NULL OR p_cliente IS NULL OR v_uid = p_cliente THEN
        RETURN;
    END IF;
    IF p_acao IN ('ver', 'editar') AND EXISTS (
        SELECT 1 FROM public.auditoria_acesso
         WHERE recurso_id = p_recurso_id AND usuario_id = v_uid AND acao = p_acao
           AND criado_em > now() - interval '10 minutes'
    ) THEN
        RETURN;
    END IF;
    INSERT INTO public.auditoria_acesso (clinica_id, cliente_id, usuario_id, recurso, recurso_id, acao)
    VALUES (p_clinica, p_cliente, v_uid, p_recurso, p_recurso_id, p_acao);
END;
$$;
REVOKE ALL ON FUNCTION public.auditoria_acesso_gravar(UUID, UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Trigger: ficha, termo e álbum de fotos
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_auditoria_prontuario()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_recurso TEXT;
    v_acao    TEXT;
    v_linha   RECORD;
BEGIN
    v_recurso := CASE TG_TABLE_NAME
        WHEN 'fichas_anamnese'  THEN 'ficha'
        WHEN 'termos_assinados' THEN 'termo'
        WHEN 'fotos_sessoes'    THEN 'fotos'
    END;
    v_acao := CASE TG_OP WHEN 'INSERT' THEN 'criar' WHEN 'UPDATE' THEN 'editar' ELSE 'excluir' END;
    IF TG_OP = 'DELETE' THEN v_linha := OLD; ELSE v_linha := NEW; END IF;
    PERFORM public.auditoria_acesso_gravar(v_linha.clinica_id, v_linha.cliente_id, v_recurso, v_linha.id, v_acao);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_prontuario() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fichas_anamnese_auditoria ON public.fichas_anamnese;
CREATE TRIGGER trg_fichas_anamnese_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.fichas_anamnese
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

DROP TRIGGER IF EXISTS trg_termos_assinados_auditoria ON public.termos_assinados;
CREATE TRIGGER trg_termos_assinados_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.termos_assinados
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

DROP TRIGGER IF EXISTS trg_fotos_sessoes_auditoria ON public.fotos_sessoes;
CREATE TRIGGER trg_fotos_sessoes_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.fotos_sessoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

-- Foto nova ou apagada conta como edição do álbum.
CREATE OR REPLACE FUNCTION public.trg_auditoria_fotos_arquivos()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_sessao UUID;
    v_clinica UUID;
    v_cliente UUID;
BEGIN
    v_sessao := CASE WHEN TG_OP = 'DELETE' THEN OLD.sessao_id ELSE NEW.sessao_id END;
    SELECT clinica_id, cliente_id INTO v_clinica, v_cliente FROM public.fotos_sessoes WHERE id = v_sessao;
    -- Álbum apagado inteiro: o 'excluir' do álbum já ficou no log.
    IF FOUND THEN
        PERFORM public.auditoria_acesso_gravar(v_clinica, v_cliente, 'fotos', v_sessao, 'editar');
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_fotos_arquivos() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fotos_arquivos_auditoria ON public.fotos_arquivos;
CREATE TRIGGER trg_fotos_arquivos_auditoria
    AFTER INSERT OR DELETE ON public.fotos_arquivos
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_fotos_arquivos();

-- ----------------------------------------------------------------------------
-- Leitura: a tela informa o que abriu; o banco confere e grava.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(p_recurso TEXT, p_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r RECORD;
BEGIN
    IF p_recurso NOT IN ('ficha', 'termo', 'fotos') THEN
        RAISE EXCEPTION 'Recurso inválido: %', p_recurso USING ERRCODE = '22023';
    END IF;
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN;
    END IF;
    IF cardinality(p_ids) > 200 THEN
        RAISE EXCEPTION 'Ids demais (máximo 200).' USING ERRCODE = '22023';
    END IF;

    FOR r IN EXECUTE format(
        'SELECT DISTINCT id, clinica_id, cliente_id FROM public.%I WHERE id = ANY($1)',
        CASE p_recurso WHEN 'ficha' THEN 'fichas_anamnese'
                       WHEN 'termo' THEN 'termos_assinados'
                       ELSE 'fotos_sessoes' END)
        USING p_ids
    LOOP
        IF public.is_clinic_member(r.clinica_id) OR public.is_super_admin() THEN
            PERFORM public.auditoria_acesso_gravar(r.clinica_id, r.cliente_id, p_recurso, r.id, 'ver');
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- Lista para o admin: quem acessou o prontuário do cliente, com o nome.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listar_acessos_prontuario(
    p_clinica UUID, p_cliente UUID, p_limite INT DEFAULT 100
) RETURNS TABLE (
    criado_em    TIMESTAMPTZ,
    usuario_id   UUID,
    usuario_nome TEXT,
    recurso      TEXT,
    recurso_id   UUID,
    acao         TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Só o administrador da clínica vê os acessos ao prontuário.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT a.criado_em, a.usuario_id, p.nome_completo, a.recurso, a.recurso_id, a.acao
      FROM public.auditoria_acesso a
      LEFT JOIN public.perfis p ON p.id = a.usuario_id
     WHERE a.clinica_id = p_clinica AND a.cliente_id = p_cliente
     ORDER BY a.criado_em DESC, a.id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limite, 100), 1), 500);
END;
$$;
REVOKE ALL ON FUNCTION public.listar_acessos_prontuario(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_acessos_prontuario(UUID, UUID, INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- Retenção
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.limpar_dados_vencidos()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    DELETE FROM public.auditoria_acesso      WHERE criado_em < now() - interval '5 years';
    DELETE FROM public.notificacoes          WHERE is_lida AND data_criacao < now() - interval '1 year';
    DELETE FROM public.lembretes_log         WHERE criado_em < now() - interval '1 year';
    DELETE FROM public.asaas_webhook_eventos WHERE recebido_em < now() - interval '1 year';
END;
$$;
REVOKE ALL ON FUNCTION public.limpar_dados_vencidos() FROM PUBLIC, anon, authenticated;

-- 03:17 UTC = 00:17 em Brasília.
SELECT cron.unschedule('limpar_dados_vencidos')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'limpar_dados_vencidos');
SELECT cron.schedule('limpar_dados_vencidos', '17 3 * * *', $$SELECT public.limpar_dados_vencidos();$$);

-- ============================================================================
-- >>> 20261206000000_nfse_asaas.sql
-- ============================================================================
-- ============================================================================
-- Fase 5, item 5.2: NFS-e emitida pelo Asaas
-- ----------------------------------------------------------------------------
-- A clínica já usa o Asaas para receber; a mesma conta emite a nota de
-- serviço (dados fiscais e certificado ficam no painel do Asaas). A Edge
-- Function emitir-nfse manda a nota e o webhook do Asaas traz a resposta da
-- prefeitura.
--
-- 1. nfse_config: Asaas como provedor padrão, retenção de ISS e o serviço
--    municipal (id da lista do Asaas ou nome do serviço).
-- 2. nfse_notas: id da nota no Asaas (único) e link do XML.
-- 3. Uma nota viva por atendimento (a que deu erro ou foi cancelada libera
--    outra). Duplicadas antigas são canceladas antes do índice.
-- 4. Nota criada pelo app: só com o atendimento pago, com o valor pago e o
--    cliente do atendimento; o id e o XML do Asaas só a Edge Function grava.
-- Teste: supabase/tests/nfse_asaas.sql
-- ============================================================================

-- 1. Configuração -------------------------------------------------------------
ALTER TABLE public.nfse_config ALTER COLUMN provedor SET DEFAULT 'asaas';
ALTER TABLE public.nfse_config
    ADD COLUMN IF NOT EXISTS reter_iss              BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS servico_municipal_id   TEXT,
    ADD COLUMN IF NOT EXISTS servico_municipal_nome TEXT;

-- 2. Nota --------------------------------------------------------------------
ALTER TABLE public.nfse_notas
    ADD COLUMN IF NOT EXISTS externo_id TEXT,
    ADD COLUMN IF NOT EXISTS url_xml    TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_nfse_notas_externo
    ON public.nfse_notas (externo_id) WHERE externo_id IS NOT NULL;

-- 3. Uma nota viva por atendimento -------------------------------------------
-- Fica a emitida (ou, sem emitida, a mais nova); as outras viram canceladas.
WITH ordem AS (
    SELECT id,
           row_number() OVER (PARTITION BY agendamento_id
                              ORDER BY (status = 'emitida') DESC, criado_em DESC, id DESC) AS pos
      FROM public.nfse_notas
     WHERE agendamento_id IS NOT NULL AND status NOT IN ('erro', 'cancelada')
)
UPDATE public.nfse_notas n
   SET status = 'cancelada',
       mensagem = 'Duplicada: outra nota do mesmo atendimento ficou valendo.'
  FROM ordem
 WHERE ordem.id = n.id AND ordem.pos > 1;

CREATE UNIQUE INDEX IF NOT EXISTS ux_nfse_notas_agendamento_viva
    ON public.nfse_notas (agendamento_id)
 WHERE agendamento_id IS NOT NULL AND status NOT IN ('erro', 'cancelada');

-- 4. Nota nova pelo app ------------------------------------------------------
-- Roda como quem chama (não SECURITY DEFINER): current_user diz se veio do
-- app, e o atendimento só é achado se a pessoa enxerga ele (RLS).
CREATE OR REPLACE FUNCTION public.fn_guard_nfse_nota_nova()
RETURNS TRIGGER AS $$
DECLARE
    v_clinica UUID;
    v_cliente UUID;
    v_pago    BOOLEAN;
    v_valor   NUMERIC;
BEGIN
    IF current_user IN ('authenticated', 'anon') AND NOT public.is_super_admin() THEN
        NEW.status := 'pendente';
        NEW.numero := NULL;
        NEW.codigo_verificacao := NULL;
        NEW.url_pdf := NULL;
        NEW.url_xml := NULL;
        NEW.externo_id := NULL;
        NEW.mensagem := NULL;
        NEW.criado_por := auth.uid();

        IF NEW.agendamento_id IS NOT NULL THEN
            SELECT a.clinica_id, a.cliente_id, COALESCE(a.pago, false),
                   COALESCE(NULLIF(a.valor_pago, 0), a.valor_total, 0)
              INTO v_clinica, v_cliente, v_pago, v_valor
              FROM public.agendamentos a
             WHERE a.id = NEW.agendamento_id;
            IF v_clinica IS NULL OR v_clinica <> NEW.clinica_id THEN
                RAISE EXCEPTION 'Atendimento não encontrado nesta clínica.' USING ERRCODE = '22023';
            END IF;
            IF NOT v_pago THEN
                RAISE EXCEPTION 'Só é possível emitir a NFS-e depois do pagamento.' USING ERRCODE = '22023';
            END IF;
            NEW.cliente_id := v_cliente;
            NEW.valor := v_valor;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- ============================================================================
-- >>> 20261206000100_importar_clientes.sql
-- ============================================================================
-- ============================================================================
-- Fase 5, item 5.4: importar clientes por planilha
-- ----------------------------------------------------------------------------
-- importar_clientes(clínica, linhas): o admin manda até 50 linhas por vez (a
-- tela divide a planilha) e recebe o resultado de cada uma:
--   criado          cliente nova, já vinculada à clínica
--   ja_cliente      já era cliente da clínica (mesmo e-mail, telefone ou CPF)
--   pedido_enviado  já tem conta no app por outra clínica (mesmo e-mail ou
--                   telefone): recebe o pedido de vínculo, como no cadastro
--                   manual, e a clínica não vê o id dela
--   erro            com o motivo
-- O banco confere tudo de novo (não confia na tela). Sem e-mail, a cliente é
-- criada com um e-mail interno (sem-email.<id>@importado.invalid): não recebe
-- nada e não entra no app até a clínica pôr o e-mail real com
-- definir_email_cliente (decisão de 06/12).
-- Teste: supabase/tests/importar_clientes.sql
-- ============================================================================

-- E-mail interno de cliente importada sem e-mail.
CREATE OR REPLACE FUNCTION public.fn_email_importado(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT COALESCE(lower(btrim(p_email)) LIKE '%@importado.invalid', false);
$$;

-- CPF com dígitos verificadores certos (igual a isValidCpf em src/utils/format.ts).
CREATE OR REPLACE FUNCTION public.fn_cpf_valido(p_cpf TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    d TEXT := regexp_replace(COALESCE(p_cpf, ''), '\D', '', 'g');
    s INT;
    r INT;
BEGIN
    IF length(d) <> 11 OR d = repeat(substr(d, 1, 1), 11) THEN
        RETURN false;
    END IF;
    s := 0;
    FOR i IN 1..9 LOOP
        s := s + substr(d, i, 1)::int * (11 - i);
    END LOOP;
    r := (s * 10) % 11;
    IF r = 10 THEN r := 0; END IF;
    IF r <> substr(d, 10, 1)::int THEN
        RETURN false;
    END IF;
    s := 0;
    FOR i IN 1..10 LOOP
        s := s + substr(d, i, 1)::int * (12 - i);
    END LOOP;
    r := (s * 10) % 11;
    IF r = 10 THEN r := 0; END IF;
    RETURN r = substr(d, 11, 1)::int;
END;
$$;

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
    v_id    UUID;
    v_tipo  TEXT;
    v_qtd   INT;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Só o administrador da clínica importa clientes.' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_linhas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_linhas) > 50 THEN
        RAISE EXCEPTION 'Envie até 50 linhas por vez.' USING ERRCODE = '22023';
    END IF;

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
            IF v_cpf IS NOT NULL THEN
                UPDATE public.perfis SET cpf = v_cpf WHERE id = v_id;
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

-- A clínica põe o e-mail real de quem foi importada sem e-mail. Só troca o
-- interno: e-mail de verdade só a própria cliente muda.
CREATE OR REPLACE FUNCTION public.definir_email_cliente(p_clinica UUID, p_cliente UUID, p_email TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão nesta clínica.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                    WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Cliente não encontrado nesta clínica.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.perfis
                    WHERE id = p_cliente AND public.fn_email_importado(email)) THEN
        RAISE EXCEPTION 'Este cliente já tem e-mail. Só ele mesmo pode trocar.' USING ERRCODE = '22023';
    END IF;
    IF length(v_email) > 254 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$'
       OR public.fn_email_importado(v_email) THEN
        RAISE EXCEPTION 'E-mail inválido.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = v_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = v_email) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.' USING ERRCODE = '23505';
    END IF;

    UPDATE auth.users SET email = v_email, updated_at = now() WHERE id = p_cliente;
    UPDATE auth.identities
       SET identity_data = identity_data || jsonb_build_object('email', v_email),
           provider_id = v_email,
           updated_at = now()
     WHERE user_id = p_cliente AND provider = 'email';
    UPDATE public.perfis SET email = v_email WHERE id = p_cliente;
END;
$$;
REVOKE ALL ON FUNCTION public.definir_email_cliente(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_email_cliente(UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_email_importado(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_email_importado(TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.fn_cpf_valido(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cpf_valido(TEXT) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261206000200_cliente_sem_email.sql
-- ============================================================================
-- Cadastro manual de cliente sem e-mail (decisão de 06/12/2026).
-- Muita cliente só passa o telefone. Sem e-mail, a conta nasce com o mesmo
-- e-mail interno da importação por planilha (sem-email.<id>@importado.invalid),
-- que o app esconde; a equipe põe o e-mail real depois na ficha
-- (definir_email_cliente).
CREATE OR REPLACE FUNCTION public.cadastrar_cliente_clinica(
    p_clinica     UUID,
    p_email       TEXT,
    p_password    TEXT,
    p_nome        TEXT,
    p_telefone    TEXT DEFAULT NULL,
    p_avatar_url  TEXT DEFAULT NULL,
    p_observacoes TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id    UUID;
    v_email TEXT := NULLIF(btrim(COALESCE(p_email, '')), '');
BEGIN
    IF v_email IS NULL THEN
        v_email := 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid';
    END IF;

    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        v_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, p_observacoes, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261206000300_vinculo_ate_tres_pedidos.sql
-- ============================================================================
-- Pedido de vínculo: a clínica pode pedir até 3 vezes (decisão de 06/12/2026).
-- Antes, uma recusa já travava novos pedidos por 30 dias. Agora a trava só
-- vem com 3 recusas nos últimos 30 dias, e a mensagem diz a partir de quando
-- a clínica pode pedir de novo.
CREATE OR REPLACE FUNCTION public.solicitar_vinculo_cliente(p_clinica UUID, p_cliente UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id     UUID;
    v_nome   TEXT;
    v_recusas     INT;
    v_mais_antiga TIMESTAMPTZ;
BEGIN
    IF auth.uid() IS NULL OR p_clinica IS NULL
       OR NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'Sem permissão para pedir vínculo nesta clínica.'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.perfis
                    WHERE id = p_cliente AND tipo = 'cliente' AND ativo) THEN
        RAISE EXCEPTION 'Só é possível adicionar clientes.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.clinica_clientes
                WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'Esta pessoa já é cliente da clínica.';
    END IF;

    SELECT id INTO v_id FROM public.clinica_cliente_pedidos
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'pendente';
    IF FOUND THEN
        RETURN v_id;
    END IF;

    -- Sem insistência: até 3 pedidos. Com 3 recusas nos últimos 30 dias, só
    -- pede de novo quando a mais antiga delas fizer 30 dias.
    SELECT count(*), min(respondido_em) INTO v_recusas, v_mais_antiga
      FROM public.clinica_cliente_pedidos
     WHERE clinica_id = p_clinica AND cliente_id = p_cliente AND status = 'recusado'
       AND respondido_em > now() - interval '30 days';
    IF v_recusas >= 3 THEN
        RAISE EXCEPTION 'A cliente recusou 3 pedidos desta clínica. Você pode pedir de novo a partir de %.',
            to_char((v_mais_antiga + interval '30 days') AT TIME ZONE 'America/Sao_Paulo', 'DD/MM');
    END IF;

    -- Limite por clínica, contra varredura da base.
    IF (SELECT count(*) FROM public.clinica_cliente_pedidos
         WHERE clinica_id = p_clinica AND criado_em > now() - interval '1 day') >= 30 THEN
        RAISE EXCEPTION 'Limite de pedidos de vínculo por dia atingido. Tente amanhã.';
    END IF;

    INSERT INTO public.clinica_cliente_pedidos (clinica_id, cliente_id, solicitado_por)
    VALUES (p_clinica, p_cliente, auth.uid())
    RETURNING id INTO v_id;

    SELECT nome_comercial INTO v_nome FROM public.clinicas WHERE id = p_clinica;
    INSERT INTO public.notificacoes (user_id, remetente_id, clinica_id, titulo, mensagem, tipo, metadata)
    VALUES (p_cliente, auth.uid(), p_clinica,
            'Pedido de ' || COALESCE(v_nome, 'uma clínica'),
            COALESCE(v_nome, 'Uma clínica') || ' quer adicionar você como cliente. '
                || 'Se aceitar, a equipe poderá ver seu contato e agendar seus atendimentos.',
            'vinculo_clinica',
            jsonb_build_object('convite_id', v_id));

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_vinculo_cliente(UUID, UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261207000100_reagendar_mesmo_horario.sql
-- ============================================================================
-- Reagendar para o mesmo dia e horário não é reagendar (pedido de 07/12/2026).
-- A tela já mostra o horário atual como indisponível; aqui o servidor recusa
-- com o código `mesmo_horario`, que o app traduz.
CREATE OR REPLACE FUNCTION public.cliente_reagendar_agendamento(p_agendamento UUID, p_nova_data TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a       public.agendamentos;
    v_dur   INT;
    v_local TIMESTAMP;
    v_ini   TIME;
    v_fim   TIME;
BEGIN
    SELECT * INTO a FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN RAISE EXCEPTION 'nao_encontrado'; END IF;
    IF a.cliente_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'sem_permissao'; END IF;
    IF p_nova_data IS NULL OR p_nova_data <= now() THEN RAISE EXCEPTION 'data_invalida'; END IF;
    IF date_trunc('minute', p_nova_data) = date_trunc('minute', a.data_hora) THEN
        RAISE EXCEPTION 'mesmo_horario';
    END IF;

    a := public.fn_checar_prazo_cliente(p_agendamento);

    -- Bloqueios de agenda do profissional (dia todo ou faixa de horário).
    SELECT COALESCE(duracao_minutos, 60) INTO v_dur FROM public.servicos WHERE id = a.servico_id;
    v_local := p_nova_data AT TIME ZONE 'America/Sao_Paulo';
    v_ini   := v_local::time;
    v_fim   := (v_local + make_interval(mins => COALESCE(v_dur, 60)))::time;
    IF EXISTS (
        SELECT 1 FROM public.bloqueios_agenda b
         WHERE b.clinica_id = a.clinica_id
           AND (b.profissional_id = a.profissional_id OR b.profissional_id IS NULL)
           AND b.data = v_local::date
           AND (b.dia_todo OR (b.hora_inicio IS NOT NULL AND b.hora_fim IS NOT NULL
                               AND v_ini < b.hora_fim AND v_fim > b.hora_inicio))
    ) THEN
        RAISE EXCEPTION 'horario_bloqueado';
    END IF;

    -- Conflito com outro atendimento e almoço: os triggers existentes
    -- (trg_check_disponibilidade, trg_check_almoco) validam no UPDATE.
    UPDATE public.agendamentos SET data_hora = p_nova_data WHERE id = a.id;

    RETURN jsonb_build_object('status', a.status, 'data_hora', p_nova_data);
END;
$$;

-- ============================================================================
-- >>> 20261207000200_observacoes_cliente_por_clinica.sql
-- ============================================================================
-- Observações da clínica sobre a cliente (decisão de 07/12/2026).
-- Antes, o cadastro e a importação gravavam em perfis.observacoes_internas:
-- a equipe não lia (perfis_dados_internos só abre o perfil de profissional),
-- a própria cliente lia (p.id = auth.uid()) e, como o perfil é um só, a
-- anotação de uma clínica valia para todas. Agora cada clínica tem a sua, numa
-- tabela que só a equipe dela lê. Não fica em clinica_clientes porque a
-- cliente lê o próprio vínculo.

CREATE TABLE IF NOT EXISTS public.clinica_cliente_notas (
    clinica_id     UUID NOT NULL,
    cliente_id     UUID NOT NULL,
    observacoes    TEXT NOT NULL CHECK (char_length(observacoes) <= 5000),
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    PRIMARY KEY (clinica_id, cliente_id),
    FOREIGN KEY (clinica_id, cliente_id)
        REFERENCES public.clinica_clientes(clinica_id, cliente_id) ON DELETE CASCADE
);

ALTER TABLE public.clinica_cliente_notas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clinica_cliente_notas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.clinica_cliente_notas TO authenticated;
GRANT ALL ON public.clinica_cliente_notas TO service_role;

-- Só a equipe da clínica lê. A cliente não: são anotações internas.
DROP POLICY IF EXISTS "Notas da cliente: equipe da clínica lê" ON public.clinica_cliente_notas;
CREATE POLICY "Notas da cliente: equipe da clínica lê" ON public.clinica_cliente_notas
    FOR SELECT TO authenticated USING (
        public.is_clinic_member(clinica_id) OR public.is_super_admin()
    );

-- Grava (ou apaga, com texto vazio) a observação da clínica sobre a cliente.
CREATE OR REPLACE FUNCTION public.salvar_observacoes_cliente(
    p_clinica UUID,
    p_cliente UUID,
    p_texto   TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_texto TEXT := NULLIF(btrim(COALESCE(p_texto, '')), '');
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION 'sem_permissao' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.clinica_clientes
                    WHERE clinica_id = p_clinica AND cliente_id = p_cliente) THEN
        RAISE EXCEPTION 'cliente_nao_vinculada' USING ERRCODE = '42501';
    END IF;
    IF char_length(COALESCE(v_texto, '')) > 5000 THEN
        RAISE EXCEPTION 'texto_longo' USING ERRCODE = '22001';
    END IF;

    IF v_texto IS NULL THEN
        DELETE FROM public.clinica_cliente_notas
         WHERE clinica_id = p_clinica AND cliente_id = p_cliente;
        RETURN;
    END IF;

    INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes, atualizado_em, atualizado_por)
    VALUES (p_clinica, p_cliente, v_texto, now(), auth.uid())
    ON CONFLICT (clinica_id, cliente_id) DO UPDATE
       SET observacoes = EXCLUDED.observacoes,
           atualizado_em = EXCLUDED.atualizado_em,
           atualizado_por = EXCLUDED.atualizado_por;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_observacoes_cliente(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_observacoes_cliente(UUID, UUID, TEXT) TO authenticated, service_role;

-- Cadastro manual e importação: a observação vai para a clínica que cadastrou,
-- não para o perfil.
CREATE OR REPLACE FUNCTION public.cadastrar_cliente_clinica(
    p_clinica     UUID,
    p_email       TEXT,
    p_password    TEXT,
    p_nome        TEXT,
    p_telefone    TEXT DEFAULT NULL,
    p_avatar_url  TEXT DEFAULT NULL,
    p_observacoes TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id    UUID;
    v_email TEXT := NULLIF(btrim(COALESCE(p_email, '')), '');
    v_obs   TEXT := NULLIF(left(btrim(COALESCE(p_observacoes, '')), 5000), '');
BEGIN
    IF v_email IS NULL THEN
        v_email := 'sem-email.' || replace(gen_random_uuid()::text, '-', '') || '@importado.invalid';
    END IF;

    -- register_user_as_admin confere se quem chama é da equipe da clínica.
    v_id := public.register_user_as_admin(
        v_email, p_password, p_nome, 'cliente', p_clinica, 'profissional', '',
        p_telefone, p_avatar_url, NULL, true, 0, 0);

    INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem)
    VALUES (p_clinica, v_id, 'cadastro_clinica')
    ON CONFLICT DO NOTHING;

    IF v_obs IS NOT NULL THEN
        INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes, atualizado_por)
        VALUES (p_clinica, v_id, v_obs, auth.uid())
        ON CONFLICT (clinica_id, cliente_id) DO UPDATE SET observacoes = EXCLUDED.observacoes;
    END IF;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cliente_clinica(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- O que já existe: a observação da cliente vai para a clínica que a cadastrou.
-- Sem esse vínculo, só quando ela é de uma clínica só (não dá para saber de
-- qual clínica é a anotação). O perfil é limpo só onde a nota foi copiada.
WITH destino AS (
    SELECT cc.clinica_id, p.id AS cliente_id, left(btrim(p.observacoes_internas), 5000) AS texto
      FROM public.perfis p
      JOIN public.clinica_clientes cc ON cc.cliente_id = p.id
     WHERE p.tipo = 'cliente'
       AND NULLIF(btrim(COALESCE(p.observacoes_internas, '')), '') IS NOT NULL
       AND (cc.origem = 'cadastro_clinica'
            OR (NOT EXISTS (SELECT 1 FROM public.clinica_clientes x
                             WHERE x.cliente_id = p.id AND x.origem = 'cadastro_clinica')
                AND (SELECT count(*) FROM public.clinica_clientes x WHERE x.cliente_id = p.id) = 1))
)
INSERT INTO public.clinica_cliente_notas (clinica_id, cliente_id, observacoes)
SELECT clinica_id, cliente_id, texto FROM destino
ON CONFLICT (clinica_id, cliente_id) DO NOTHING;

UPDATE public.perfis p
   SET observacoes_internas = NULL
 WHERE p.tipo = 'cliente'
   AND p.observacoes_internas IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.clinica_cliente_notas n WHERE n.cliente_id = p.id);

-- ============================================================================
-- >>> 20261207000300_mensagens_e_funcoes_em_partes.sql
-- ============================================================================
-- ============================================================================
-- Item 7.7 (achado 4 da banca): mensagens das funções numa tabela, e as funções
-- mais reescritas quebradas em partes.
-- ----------------------------------------------------------------------------
-- 28 funções foram redefinidas inteiras em mais de uma migration, algumas só
-- para trocar um texto. Daqui em diante:
--   * o texto de um erro mora em public.mensagens_sistema: trocar um texto é um
--     UPDATE nela, sem reescrever a função. Nas funções:
--       RAISE EXCEPTION '%', public.msg('codigo', arg1, ...) [USING ERRCODE = ...];
--     O msg() preenche os '%' do texto com os argumentos, como o RAISE fazia.
--   * migration nova não usa texto literal em RAISE EXCEPTION (guarda em
--     src/theme/mensagens-sistema.test.ts). Função antiga passa para o msg()
--     quando for mexida.
--   * os trechos repetidos viraram funções próprias:
--       fn_exigir_email_livre / fn_criar_usuario_auth (os dois cadastros);
--       fn_agendamento_sem_pagamento / fn_agendamento_mantem_pagamento (guarda
--       do agendamento, que zerava ou preservava os mesmos 16 campos em 3 lugares);
--       fn_desconto_recompensa (o cálculo do desconto da fidelidade).
--
-- Convertidas agora as funções redefinidas 3 vezes ou mais que lançam texto:
-- fidelidade_resgatar, fn_guard_agendamento, fn_guard_perfil,
-- register_clinic_owner e register_user_as_admin. Os textos são os mesmos de
-- antes, letra por letra (testes e a Edge Function cadastrar-clinica comparam).
--
-- Teste: supabase/tests/mensagens_sistema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mensagens_sistema (
    codigo TEXT PRIMARY KEY,
    texto  TEXT NOT NULL
);
COMMENT ON TABLE public.mensagens_sistema IS
    'Textos dos erros das funções (item 7.7). Lida só pelo public.msg().';
ALTER TABLE public.mensagens_sistema ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mensagens_sistema FROM PUBLIC, anon, authenticated;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('fidelidade.sem_permissao', 'Sem permissão para resgatar.'),
    ('fidelidade.inativo', 'Programa de fidelidade inativo.'),
    ('fidelidade.recompensa_indisponivel', 'Recompensa indisponível.'),
    ('fidelidade.agendamento_invalido', 'Agendamento inválido para o resgate.'),
    ('fidelidade.outra_recompensa', 'Este agendamento já tem outra recompensa aplicada.'),
    ('fidelidade.outro_servico', 'Esta recompensa vale só para outro serviço.'),
    ('fidelidade.ja_pago_ou_com_desconto', 'Este agendamento já foi pago ou já tem desconto.'),
    ('fidelidade.pontos_insuficientes', 'Pontos insuficientes.'),
    ('agendamento.outra_clinica', 'Não é permitido mover um agendamento para outra clínica.'),
    ('agendamento.servico_indisponivel', 'Serviço indisponível nesta clínica.'),
    ('agendamento.profissional_nao_atende', 'Profissional não atende nesta clínica.'),
    ('agendamento.pacote_invalido', 'Pacote inválido para este agendamento.'),
    ('agendamento.sem_permissao', 'Sem permissão para alterar este agendamento.'),
    ('perfil.telefone_em_uso', 'Este telefone já está em uso em outra conta.'),
    ('cadastro.email_obrigatorio', 'E-mail obrigatório.'),
    ('cadastro.email_ja_cadastrado', 'E-mail já cadastrado.'),
    ('cadastro.senha_curta', 'Senha precisa ter ao menos 6 caracteres.'),
    ('cadastro.slug_obrigatorio', 'Slug da clínica obrigatório.'),
    ('cadastro.slug_em_uso', 'Slug % já está em uso. Escolha outro.'),
    ('cadastro.plano_invalido', 'Plano selecionado inválido.'),
    ('cadastro.tipo_nao_permitido', 'Tipo de usuário não permitido: %'),
    ('cadastro.sem_permissao_na_clinica', 'Sem permissão para cadastrar usuário nesta clínica.'),
    ('cadastro.papel_nao_permitido', 'Papel não permitido: %')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- Texto do código com os '%' preenchidos pelos argumentos, na ordem (como o
-- RAISE: argumento nulo vira <NULL>). Código sem texto volta o próprio código.
CREATE OR REPLACE FUNCTION public.msg(p_codigo TEXT, VARIADIC p_args TEXT[] DEFAULT '{}')
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_resto TEXT;
    v_saida TEXT := '';
    v_pos   INT;
    v_i     INT := 1;
BEGIN
    SELECT m.texto INTO v_resto FROM public.mensagens_sistema m WHERE m.codigo = p_codigo;
    IF v_resto IS NULL THEN
        RETURN p_codigo;
    END IF;
    LOOP
        v_pos := position('%' IN v_resto);
        EXIT WHEN v_pos = 0 OR v_i > COALESCE(array_length(p_args, 1), 0);
        v_saida := v_saida || substr(v_resto, 1, v_pos - 1) || COALESCE(p_args[v_i], '<NULL>');
        v_resto := substr(v_resto, v_pos + 1);
        v_i := v_i + 1;
    END LOOP;
    RETURN v_saida || v_resto;
END;
$$;
-- Chamado dentro de gatilhos que rodam como o usuário do app.
REVOKE ALL ON FUNCTION public.msg(TEXT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.msg(TEXT, TEXT[]) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cadastros: e-mail livre e criação do usuário no auth (eram iguais nos dois).
-- Uso interno: rodam dentro das funções SECURITY DEFINER, como o dono.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_exigir_email_livre(p_email TEXT)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
    -- E-mail comparado sem diferença de maiúsculas e espaços (login e perfil).
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(btrim(email)) = p_email)
       OR EXISTS (SELECT 1 FROM public.perfis WHERE lower(btrim(email)) = p_email) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_ja_cadastrado');
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_exigir_email_livre(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_criar_usuario_auth(p_email TEXT, p_senha TEXT, p_meta JSONB)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_email,
        crypt(p_senha, gen_salt('bf')),
        now(), now(),
        jsonb_build_object('provider', 'email', 'providers', array['email']),
        p_meta,
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', p_email),
        'email', now(), now(), now(), p_email
    );
    RETURN v_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_criar_usuario_auth(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_clinic_owner(
    p_owner_email           TEXT,
    p_owner_password        TEXT,
    p_owner_nome            TEXT,
    p_owner_telefone        TEXT,
    p_clinica_nome          TEXT,
    p_clinica_slug          TEXT,
    p_clinica_cidade        TEXT,
    p_clinica_uf            TEXT,
    p_clinica_descricao     TEXT,
    p_plano_id              UUID,
    p_trial_dias            INT DEFAULT 30
) RETURNS JSONB AS $$
DECLARE
    v_user_id    UUID;
    v_clinica_id UUID;
    v_trial_ate  TIMESTAMPTZ;
    v_email      TEXT := lower(btrim(p_owner_email));
BEGIN
    -- Validações básicas
    IF p_owner_email IS NULL OR BTRIM(p_owner_email) = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    IF p_owner_password IS NULL OR LENGTH(p_owner_password) < 6 THEN
        RAISE EXCEPTION '%', public.msg('cadastro.senha_curta');
    END IF;
    IF p_clinica_slug IS NULL OR BTRIM(p_clinica_slug) = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.slug_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);
    IF EXISTS (SELECT 1 FROM public.clinicas WHERE slug = p_clinica_slug) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.slug_em_uso', p_clinica_slug);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.planos_assinatura WHERE id = p_plano_id AND ativo = true) THEN
        RAISE EXCEPTION '%', public.msg('cadastro.plano_invalido');
    END IF;

    -- 1. Cria o usuário no auth
    v_user_id := public.fn_criar_usuario_auth(v_email, p_owner_password, jsonb_build_object('full_name', p_owner_nome, 'tipo', 'admin'));

    -- 2. Cria perfil do dono como admin
    INSERT INTO public.perfis (id, nome_completo, email, telefone, tipo, ativo)
    VALUES (
        v_user_id, p_owner_nome, v_email,
        NULLIF(BTRIM(p_owner_telefone), ''), 'admin', true
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = EXCLUDED.nome_completo,
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        tipo = 'admin';

    -- 3. Cria clínica (ativo=true desde já — gate é via status da assinatura)
    INSERT INTO public.clinicas (
        nome_comercial, slug, cidade, uf, descricao, ativo
    ) VALUES (
        p_clinica_nome,
        p_clinica_slug,
        NULLIF(BTRIM(p_clinica_cidade), ''),
        NULLIF(UPPER(BTRIM(p_clinica_uf)), ''),
        NULLIF(BTRIM(p_clinica_descricao), ''),
        true
    )
    RETURNING id INTO v_clinica_id;

    -- 4. Vínculo do dono à clínica como admin
    INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
    VALUES (v_user_id, v_clinica_id, 'admin');

    -- 5. Linha de configuração padrão
    INSERT INTO public.configuracoes_clinica (clinica_id, nome_comercial, descricao)
    VALUES (v_clinica_id, p_clinica_nome, p_clinica_descricao);

    -- 6. Assinatura em trial
    -- C09: o tamanho do teste é do servidor. p_trial_dias fica na assinatura
    -- só para o app antigo continuar chamando; o valor é ignorado.
    v_trial_ate := now() + interval '30 days';
    INSERT INTO public.assinaturas_clinicas (
        clinica_id, plano_id, status, trial_ate, data_inicio, proximo_vencimento
    ) VALUES (
        v_clinica_id, p_plano_id, 'trial', v_trial_ate, now(), v_trial_ate
    );

    RETURN jsonb_build_object(
        'user_id', v_user_id,
        'clinica_id', v_clinica_id,
        'trial_ate', v_trial_ate
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_email   TEXT := lower(btrim(p_email));
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION '%', public.msg('cadastro.tipo_nao_permitido', p_tipo)
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION '%', public.msg('cadastro.sem_permissao_na_clinica')
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION '%', public.msg('cadastro.papel_nao_permitido', p_papel)
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);

    v_user_id := public.fn_criar_usuario_auth(v_email, p_password, jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url));

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, v_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        p_comissao_produtos_percentual, p_comissao_agendamentos_percentual,
        NULLIF(BTRIM(p_avatar_url), ''), p_observacoes, p_ativo, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        comissao_produtos_percentual = COALESCE(EXCLUDED.comissao_produtos_percentual, public.perfis.comissao_produtos_percentual),
        comissao_agendamentos_percentual = COALESCE(EXCLUDED.comissao_agendamentos_percentual, public.perfis.comissao_agendamentos_percentual),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url),
        observacoes_internas = EXCLUDED.observacoes_internas,
        ativo = COALESCE(EXCLUDED.ativo, public.perfis.ativo);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (profissional_id, clinica_id, papel)
        VALUES (v_user_id, p_clinica, p_papel)
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Guarda do agendamento: zerar e preservar o pagamento viram funções de linha.
-- Rodam dentro do gatilho, como o usuário do app (a guarda é SECURITY INVOKER).
-- ---------------------------------------------------------------------------
-- Atendimento sem pagamento: aberto, sem desconto e sem reembolso pendente.
CREATE OR REPLACE FUNCTION public.fn_agendamento_sem_pagamento(p_ag public.agendamentos)
RETURNS public.agendamentos
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    p_ag.pago                  := false;
    p_ag.valor_pago            := 0;
    p_ag.data_pagamento        := NULL;
    p_ag.forma_pagamento       := NULL;
    p_ag.parcelas              := 1;
    p_ag.convenio_nome         := NULL;
    p_ag.caixa_id              := NULL;
    p_ag.pagamento_tipo        := NULL;
    p_ag.valor_original        := NULL;
    p_ag.valor_comissao        := 0;
    p_ag.desconto_valor        := 0;
    p_ag.desconto_tipo         := NULL;
    p_ag.desconto_motivo       := NULL;
    p_ag.desconto_aplicado_por := NULL;
    p_ag.desconto_aplicado_em  := NULL;
    p_ag.reembolso_pendente    := false;
    RETURN p_ag;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_agendamento_sem_pagamento(public.agendamentos) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_agendamento_sem_pagamento(public.agendamentos) TO authenticated, service_role;

-- Quem não tem caixa não mexe em pagamento, valor nem desconto.
CREATE OR REPLACE FUNCTION public.fn_agendamento_mantem_pagamento(p_novo public.agendamentos, p_antigo public.agendamentos)
RETURNS public.agendamentos
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    p_novo.pago                  := p_antigo.pago;
    p_novo.valor_pago            := p_antigo.valor_pago;
    p_novo.data_pagamento        := p_antigo.data_pagamento;
    p_novo.forma_pagamento       := p_antigo.forma_pagamento;
    p_novo.parcelas              := p_antigo.parcelas;
    p_novo.convenio_nome         := p_antigo.convenio_nome;
    p_novo.pagamento_tipo        := p_antigo.pagamento_tipo;
    p_novo.caixa_id              := p_antigo.caixa_id;
    p_novo.valor_total           := p_antigo.valor_total;
    p_novo.valor_original        := p_antigo.valor_original;
    p_novo.valor_comissao        := p_antigo.valor_comissao;
    p_novo.desconto_valor        := p_antigo.desconto_valor;
    p_novo.desconto_tipo         := p_antigo.desconto_tipo;
    p_novo.desconto_motivo       := p_antigo.desconto_motivo;
    p_novo.desconto_aplicado_por := p_antigo.desconto_aplicado_por;
    p_novo.desconto_aplicado_em  := p_antigo.desconto_aplicado_em;
    RETURN p_novo;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_agendamento_mantem_pagamento(public.agendamentos, public.agendamentos) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_agendamento_mantem_pagamento(public.agendamentos, public.agendamentos) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_guard_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_staff BOOLEAN;
    v_caixa BOOLEAN;
    v_srv   RECORD;
    v_ctr   RECORD;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;

    v_staff := public.is_clinic_member(NEW.clinica_id) OR public.is_super_admin();
    v_caixa := public.has_permissao(NEW.clinica_id, 'caixa');

    IF TG_OP = 'UPDATE' THEN
        IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
            RAISE EXCEPTION '%', public.msg('agendamento.outra_clinica');
        END IF;
        NEW.reembolso_pendente := CASE WHEN v_caixa THEN NEW.reembolso_pendente ELSE OLD.reembolso_pendente END;
    END IF;

    IF v_staff THEN
        -- Serviço e profissional precisam ser desta clínica.
        IF TG_OP = 'INSERT' OR NEW.servico_id IS DISTINCT FROM OLD.servico_id THEN
            SELECT clinica_id INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
            IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id THEN
                RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
            END IF;
        END IF;
        IF TG_OP = 'INSERT' OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id THEN
            IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
                RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
            END IF;
        END IF;

        -- O cliente do atendimento não muda depois de criado.
        IF TG_OP = 'UPDATE' THEN
            NEW.cliente_id := OLD.cliente_id;
        END IF;

        -- Pacote só do mesmo cliente e da mesma clínica, e ativo.
        IF NEW.pacote_contratado_id IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.pacote_contratado_id IS DISTINCT FROM OLD.pacote_contratado_id) THEN
            SELECT cliente_id, clinica_id, status INTO v_ctr
              FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
            IF NOT FOUND OR v_ctr.cliente_id IS DISTINCT FROM NEW.cliente_id
               OR v_ctr.clinica_id IS DISTINCT FROM NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
                RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
            END IF;
        END IF;

        IF v_caixa THEN
            RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            NEW := public.fn_agendamento_mantem_pagamento(NEW, OLD);
        ELSE
            -- Sem caixa: o atendimento nasce aberto, com o preço do serviço.
            IF NEW.status IS NULL OR NEW.status NOT IN ('pendente', 'confirmado') THEN
                NEW.status := 'pendente';
            END IF;
            NEW.valor_total := CASE WHEN NEW.pacote_contratado_id IS NOT NULL THEN 0
                                    ELSE public.fn_preco_vigente_servico(NEW.servico_id) END;
            NEW := public.fn_agendamento_sem_pagamento(NEW);
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP <> 'INSERT' OR NEW.cliente_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION '%', public.msg('agendamento.sem_permissao');
    END IF;

    SELECT clinica_id, ativo INTO v_srv FROM public.servicos WHERE id = NEW.servico_id;
    IF NOT FOUND OR v_srv.clinica_id IS DISTINCT FROM NEW.clinica_id OR NOT v_srv.ativo THEN
        RAISE EXCEPTION '%', public.msg('agendamento.servico_indisponivel');
    END IF;
    IF NOT public.fn_profissional_atende(NEW.profissional_id, NEW.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('agendamento.profissional_nao_atende');
    END IF;

    IF NEW.pacote_contratado_id IS NOT NULL THEN
        -- RLS: o cliente só enxerga os próprios contratos; o de outra pessoa
        -- cai em NOT FOUND.
        SELECT cliente_id, clinica_id, status INTO v_ctr
          FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        IF NOT FOUND OR v_ctr.cliente_id <> auth.uid()
           OR v_ctr.clinica_id <> NEW.clinica_id OR v_ctr.status <> 'ativo' THEN
            RAISE EXCEPTION '%', public.msg('agendamento.pacote_invalido');
        END IF;
        NEW.valor_total := 0;
    ELSE
        NEW.valor_total := public.fn_preco_vigente_servico(NEW.servico_id);
    END IF;

    NEW.status                := 'pendente';
    NEW := public.fn_agendamento_sem_pagamento(NEW);
    RETURN NEW;
END;
$$;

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

    -- Ninguém mexe na própria comissão, status ou nas observações internas da
    -- clínica, seja qual for o tipo global.
    IF OLD.id = auth.uid() THEN
        NEW.ativo := OLD.ativo;
        NEW.observacoes_internas := OLD.observacoes_internas;
        NEW.comissao_produtos_percentual := OLD.comissao_produtos_percentual;
        NEW.comissao_agendamentos_percentual := OLD.comissao_agendamentos_percentual;
    END IF;

    -- E-mail é do login: muda só pela troca confirmada em auth.users (gatilho
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Fidelidade: o desconto de uma recompensa sobre o valor do atendimento.
-- Produto grátis e brinde não mexem no valor (0).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_desconto_recompensa(p_tipo TEXT, p_valor NUMERIC, p_base NUMERIC)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE p_tipo
        WHEN 'desconto_percentual' THEN round(p_base * LEAST(COALESCE(p_valor, 0), 100) / 100, 2)
        WHEN 'credito_reais'       THEN LEAST(COALESCE(p_valor, 0), p_base)
        WHEN 'servico_gratis'      THEN p_base
        ELSE 0
    END;
$$;
REVOKE ALL ON FUNCTION public.fn_desconto_recompensa(TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_desconto_recompensa(TEXT, NUMERIC, NUMERIC) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fidelidade_resgatar(
    p_clinica UUID, p_cliente UUID, p_recompensa UUID, p_agendamento UUID DEFAULT NULL
) RETURNS TABLE (tipo TEXT, valor NUMERIC, servico_id UUID, produto_id UUID, titulo TEXT, pontos_custo INT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg      RECORD;
    v_rec      RECORD;
    v_saldo    INT;
    v_ag       public.agendamentos;
    v_base     NUMERIC;
    v_desconto NUMERIC := 0;
    v_ativo    UUID;
BEGIN
    -- O próprio cliente resgata; em nome dele, só quem tem caixa.
    IF NOT (auth.uid() = p_cliente
            OR public.has_permissao(p_clinica, 'caixa')
            OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('fidelidade.sem_permissao');
    END IF;
    SELECT * INTO v_cfg FROM public.fidelidade_config c WHERE c.clinica_id = p_clinica;
    IF NOT FOUND OR v_cfg.ativo = false THEN RAISE EXCEPTION '%', public.msg('fidelidade.inativo'); END IF;
    SELECT * INTO v_rec FROM public.fidelidade_recompensas r
     WHERE r.id = p_recompensa AND r.clinica_id = p_clinica AND r.ativo = true;
    IF NOT FOUND THEN RAISE EXCEPTION '%', public.msg('fidelidade.recompensa_indisponivel'); END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('fidelidade:' || p_clinica::text || ':' || p_cliente::text, 0));

    IF p_agendamento IS NOT NULL THEN
        SELECT * INTO v_ag FROM public.agendamentos a WHERE a.id = p_agendamento FOR UPDATE;
        IF NOT FOUND OR v_ag.cliente_id <> p_cliente OR v_ag.clinica_id <> p_clinica THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.agendamento_invalido');
        END IF;

        -- Nova tentativa do mesmo resgate (cobrança anterior falhou ou a tela
        -- recarregou): não gasta pontos de novo (2.1).
        v_ativo := public.fn_resgate_ativo_no_agendamento(p_agendamento);
        IF v_ativo IS NOT NULL THEN
            IF v_ativo = p_recompensa THEN
                RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
                RETURN;
            END IF;
            RAISE EXCEPTION '%', public.msg('fidelidade.outra_recompensa');
        END IF;

        -- Serviço grátis só zera o próprio serviço da recompensa (2.5).
        IF v_rec.tipo = 'servico_gratis' AND v_rec.servico_id IS NOT NULL
           AND v_rec.servico_id IS DISTINCT FROM v_ag.servico_id THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.outro_servico');
        END IF;

        IF COALESCE(v_ag.pago, false) OR COALESCE(v_ag.valor_pago, 0) > 0 THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.ja_pago_ou_com_desconto');
        END IF;
        -- Produto grátis e brinde não mexem no valor; os demais não se somam a
        -- outro desconto.
        IF v_rec.tipo IN ('desconto_percentual', 'credito_reais', 'servico_gratis')
           AND COALESCE(v_ag.desconto_valor, 0) > 0 THEN
            RAISE EXCEPTION '%', public.msg('fidelidade.ja_pago_ou_com_desconto');
        END IF;
    END IF;

    SELECT COALESCE(SUM(t.pontos), 0)::INT INTO v_saldo FROM public.fidelidade_transacoes t
     WHERE t.clinica_id = p_clinica AND t.cliente_id = p_cliente;
    IF v_saldo < v_rec.pontos_custo THEN RAISE EXCEPTION '%', public.msg('fidelidade.pontos_insuficientes'); END IF;

    IF p_agendamento IS NOT NULL THEN
        v_base := COALESCE(v_ag.valor_total, 0);
        v_desconto := public.fn_desconto_recompensa(v_rec.tipo, v_rec.valor, v_base);
        IF v_desconto > 0 THEN
            UPDATE public.agendamentos
               SET valor_original  = v_base,
                   desconto_valor  = v_desconto,
                   desconto_tipo   = CASE WHEN v_rec.tipo = 'desconto_percentual' THEN 'percentual' ELSE 'reais' END,
                   desconto_motivo = v_rec.titulo,
                   desconto_aplicado_em = now(),
                   valor_total     = GREATEST(v_base - v_desconto, 0)
             WHERE id = v_ag.id;
        END IF;
    END IF;

    INSERT INTO public.fidelidade_transacoes
        (clinica_id, cliente_id, pontos, tipo, origem, agendamento_id, recompensa_id, criado_por, descricao)
    VALUES (p_clinica, p_cliente, -v_rec.pontos_custo, 'resgate', 'resgate', p_agendamento, p_recompensa, auth.uid(), v_rec.titulo);
    RETURN QUERY SELECT v_rec.tipo, v_rec.valor, v_rec.servico_id, v_rec.produto_id, v_rec.titulo, v_rec.pontos_custo;
END;
$$;

-- ============================================================================
-- >>> 20261208000000_email_transacional.sql
-- ============================================================================
-- ============================================================================
-- Item 5.1: e-mails transacionais que o banco dispara
-- ----------------------------------------------------------------------------
-- Os dois chamam a Edge Function send-email pelo invoke_edge_function (Vault:
-- functions_url, anon_key e cron_secret). A função lê os dados de novo e manda
-- pelo Resend; sem RESEND_API_KEY ela responde 503 e nada sai.
--
--   * trg_email_agendamento_confirmado: o status vira 'confirmado' (ou o
--     horário muda já confirmado) num horário futuro → e-mail para a cliente.
--     O pg_net só chama depois do COMMIT; falha nunca bloqueia o agendamento.
--   * cron email_trial_acabando, 1x por dia → aviso de fim do teste (3 e 1 dia
--     antes), para os admins de quem ainda não escolheu plano.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_confirmado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'confirmado'
       AND NEW.data_hora > now()
       AND (TG_OP = 'INSERT'
            OR OLD.status IS DISTINCT FROM 'confirmado'
            OR OLD.data_hora IS DISTINCT FROM NEW.data_hora) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_confirmado',
                'agendamentoId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_confirmado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_confirmado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_agendamento_confirmado ON public.agendamentos;
CREATE TRIGGER trg_email_agendamento_confirmado
    AFTER INSERT OR UPDATE OF status, data_hora ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_agendamento_confirmado();

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email_trial_acabando') THEN
        PERFORM cron.unschedule('email_trial_acabando');
    END IF;
END $$;

-- 12:00 UTC = 09:00 em Brasília.
SELECT cron.schedule('email_trial_acabando', '0 12 * * *',
    $$SELECT public.invoke_edge_function('send-email', '{"tarefa":"trial_acabando"}'::jsonb);$$);

-- ----------------------------------------------------------------------------
-- Boas-vindas da clínica à cliente nova: trg_email_boas_vindas_cliente em
-- clinica_clientes, quando a equipe cadastra a cliente ('cadastro_clinica') ou
-- ela aceita o pedido de vínculo ('convite'). Quem entrou sozinha e agendou
-- ('proprio') já recebeu a boas-vindas ao Lembrê (fim do arquivo) e a
-- confirmação do agendamento. 'legado' e 'servidor' não mandam.
--
-- A importação por planilha também passa por cadastrar_cliente_clinica, mas não
-- pode mandar centenas de e-mails de uma vez (o plano grátis do Resend manda
-- 100 por dia). importar_clientes liga lembre.importando_clientes só na
-- transação dela, e o trigger pula. A função foi redefinida igual à de
-- 20261206000100, com os dois textos de erro em mensagens_sistema (7.7).
-- ----------------------------------------------------------------------------

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('clientes.importar_so_admin', 'Só o administrador da clínica importa clientes.'),
    ('clientes.importar_limite_linhas', 'Envie até 50 linhas por vez.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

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
            IF v_cpf IS NOT NULL THEN
                UPDATE public.perfis SET cpf = v_cpf WHERE id = v_id;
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

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF COALESCE(current_setting('lembre.importando_clientes', true), '') <> 'on' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_cliente',
                'clinicaId', NEW.clinica_id,
                'clienteId', NEW.cliente_id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_cliente: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_cliente() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_boas_vindas_cliente ON public.clinica_clientes;
CREATE TRIGGER trg_email_boas_vindas_cliente
    AFTER INSERT ON public.clinica_clientes
    FOR EACH ROW
    WHEN (NEW.origem IN ('cadastro_clinica', 'convite'))
    EXECUTE FUNCTION public.fn_email_boas_vindas_cliente();

-- ----------------------------------------------------------------------------
-- Boas-vindas ao Lembrê: trg_email_boas_vindas_conta em auth.users, para a
-- cliente que criou a conta sozinha pelo app. Fala do sistema (conhecer as
-- clínicas, fazer o primeiro agendamento), não de uma clínica.
--
-- Só conta criada pelo servidor de Auth (signUp, login com Google), que grava
-- como supabase_auth_admin. As contas que a clínica cria, a do dono no
-- cadastro de clínica e as importadas nascem no banco por
-- fn_criar_usuario_auth, chamada pelas RPCs, e não entram aqui.
-- Sai quando o e-mail está confirmado: na hora, enquanto a confirmação não é
-- obrigatória; depois, quando ela clica no link.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF session_user = 'supabase_auth_admin'
       AND NEW.email_confirmed_at IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_conta',
                'usuarioId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_conta: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_conta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_boas_vindas_conta ON auth.users;
CREATE TRIGGER trg_email_boas_vindas_conta
    AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_boas_vindas_conta();

-- ============================================================================
-- >>> 20261209000000_seguranca_bloqueios_e_fotos.sql
-- ============================================================================
-- ============================================================================
-- Segurança: bloqueios da agenda e fotos de antes e depois
-- ----------------------------------------------------------------------------
-- 1. bloqueios_agenda: qualquer pessoa precisa saber QUANDO a agenda está
--    fechada (para montar os horários livres), mas o MOTIVO ("consulta
--    médica", "férias") e quem bloqueou são assuntos internos da clínica.
--    - anon e authenticated leem direto só data, horário e de quem é a agenda;
--    - a função bloqueios_agenda_periodo devolve a linha inteira para a equipe
--      da clínica e, para os outros, com motivo, usuario_id e criado_por nulos.
-- 2. bucket 'antes-depois': até 10 MB por arquivo e só JPEG, PNG ou WebP (o app
--    já comprime para WebP ou JPEG antes de enviar).
--
-- Teste: supabase/tests/seguranca_bloqueios_fotos.sql
-- ============================================================================

-- ── 1. bloqueios_agenda ────────────────────────────────────────────────────
REVOKE SELECT ON public.bloqueios_agenda FROM anon, authenticated;
GRANT SELECT (id, clinica_id, profissional_id, data, dia_todo, hora_inicio, hora_fim)
    ON public.bloqueios_agenda TO anon, authenticated;

-- Bloqueios da clínica de p_desde até p_ate (sem p_ate: daí em diante).
CREATE OR REPLACE FUNCTION public.bloqueios_agenda_periodo(p_clinica UUID, p_desde DATE, p_ate DATE DEFAULT NULL)
RETURNS SETOF public.bloqueios_agenda
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH equipe AS (
        SELECT (auth.uid() IS NOT NULL
                AND (public.is_clinic_member(p_clinica)
                     OR public.is_clinic_admin(p_clinica)
                     OR public.is_super_admin())) AS ok
    )
    SELECT b.id, b.clinica_id, b.profissional_id,
           CASE WHEN e.ok THEN b.usuario_id END,
           CASE WHEN e.ok THEN b.criado_por END,
           b.data, b.hora_inicio, b.hora_fim, b.dia_todo,
           CASE WHEN e.ok THEN b.motivo END,
           b.criado_em
      FROM public.bloqueios_agenda b CROSS JOIN equipe e
     WHERE b.clinica_id = p_clinica
       AND b.data >= p_desde
       AND (p_ate IS NULL OR b.data <= p_ate)
     ORDER BY b.data, b.hora_inicio NULLS FIRST;
$$;
REVOKE ALL ON FUNCTION public.bloqueios_agenda_periodo(UUID, DATE, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bloqueios_agenda_periodo(UUID, DATE, DATE)
    TO anon, authenticated, service_role;

-- ── 2. bucket antes-depois ─────────────────────────────────────────────────
UPDATE storage.buckets
   SET file_size_limit    = 10485760,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
 WHERE id = 'antes-depois';

-- ============================================================================
-- >>> 20261210000000_2fa_opcional.sql
-- ============================================================================
-- ============================================================================
-- Verificação em duas etapas (2FA) opcional
-- ----------------------------------------------------------------------------
-- O 2FA é sempre opcional (Google Authenticator ou outro app TOTP). Quem ativa
-- passa a precisar do código para ter acesso de equipe: com só a senha
-- (sessão aal1), as funções de permissão abaixo dizem "não", então uma senha
-- vazada não lê dados da clínica nem pela API. Quem não ativou segue igual, e
-- um cadastro de 2FA pela metade (fator não verificado) não tranca ninguém.
--
-- O super admin remove o 2FA de quem perdeu o celular (super_remover_2fa).
--
-- Teste: supabase/tests/seguranca_2fa.sql
-- ============================================================================

-- A sessão atende o 2FA da pessoa? Sem usuário (service role, cron): sim.
CREATE OR REPLACE FUNCTION public.mfa_ok()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NULL
        OR COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
        OR NOT EXISTS (
            SELECT 1 FROM auth.mfa_factors f
             WHERE f.user_id = auth.uid() AND f.status = 'verified'
        );
$$;
REVOKE ALL ON FUNCTION public.mfa_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mfa_ok() TO anon, authenticated, service_role;

-- As funções de permissão passam a exigir o 2FA de quem o ativou.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN public.mfa_ok() AND EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo = 'super_admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_profissional()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN public.mfa_ok() AND EXISTS (
        SELECT 1 FROM public.perfis
        WHERE id = auth.uid() AND tipo IN ('profissional','admin')
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_admin(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.papel = 'admin'
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_clinic_member(p_clinica UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_permissao(p_clinica UUID, p_perm TEXT)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_clinica IS NULL OR NOT public.mfa_ok() THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_clinic_admin(p_clinica) THEN
        RETURN TRUE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.profissional_clinicas pc
          JOIN public.perfis p ON p.id = pc.profissional_id AND p.ativo
        WHERE pc.profissional_id = auth.uid()
          AND pc.clinica_id = p_clinica
          AND pc.ativo = true
          AND COALESCE((pc.permissoes ->> p_perm)::boolean, false)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('super.remover_dois_fatores_sem_permissao', 'Só o super admin remove a verificação em duas etapas.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- Super admin (com o próprio 2FA atendido) remove o 2FA de quem perdeu o
-- celular. Devolve quantos fatores apagou; a pessoa volta a entrar só com a senha.
CREATE OR REPLACE FUNCTION public.super_remover_2fa(p_usuario UUID)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_qtd INT;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION '%', public.msg('super.remover_dois_fatores_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    DELETE FROM auth.mfa_factors WHERE user_id = p_usuario;
    GET DIAGNOSTICS v_qtd = ROW_COUNT;
    RETURN v_qtd;
END;
$$;
REVOKE ALL ON FUNCTION public.super_remover_2fa(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_remover_2fa(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261211000000_clinicas_nota_favoritas.sql
-- ============================================================================
-- ============================================================================
-- Lista de clínicas: nota das avaliações, busca por serviço e favoritas
-- ----------------------------------------------------------------------------
-- clinicas_vitrine(): por clínica ativa, a média e o total das avaliações e os
-- nomes dos serviços ativos (para a busca por especialidade). As avaliações
-- só são lidas pelos participantes; aqui sai só o número agregado, sem
-- comentário nem quem avaliou.
--
-- clinicas_favoritas: as clínicas que cada pessoa favoritou. Cada um só vê,
-- marca e desmarca as próprias.
--
-- Teste: supabase/tests/clinicas_vitrine.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.clinicas_vitrine()
RETURNS TABLE (clinica_id UUID, nota_media NUMERIC, total_avaliacoes INT, servicos TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.id,
           av.media,
           COALESCE(av.total, 0)::INT,
           sv.nomes
      FROM public.clinicas c
      LEFT JOIN LATERAL (
            SELECT round(avg(a.nota)::NUMERIC, 1) AS media, count(*) AS total
              FROM public.avaliacoes a
             WHERE a.clinica_id = c.id
      ) av ON true
      LEFT JOIN LATERAL (
            SELECT string_agg(DISTINCT s.nome, ' | ') AS nomes
              FROM public.servicos s
             WHERE s.clinica_id = c.id AND COALESCE(s.ativo, true)
      ) sv ON true
     WHERE c.ativo;
$$;
REVOKE ALL ON FUNCTION public.clinicas_vitrine() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clinicas_vitrine() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.clinicas_favoritas (
    cliente_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cliente_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_clinicas_favoritas_clinica ON public.clinicas_favoritas(clinica_id);

ALTER TABLE public.clinicas_favoritas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Favoritas: a pessoa lê as suas" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa lê as suas" ON public.clinicas_favoritas
    FOR SELECT TO authenticated USING (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Favoritas: a pessoa marca" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa marca" ON public.clinicas_favoritas
    FOR INSERT TO authenticated WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Favoritas: a pessoa desmarca" ON public.clinicas_favoritas;
CREATE POLICY "Favoritas: a pessoa desmarca" ON public.clinicas_favoritas
    FOR DELETE TO authenticated USING (cliente_id = auth.uid());

REVOKE ALL ON public.clinicas_favoritas FROM anon;
GRANT SELECT, INSERT, DELETE ON public.clinicas_favoritas TO authenticated;
GRANT ALL ON public.clinicas_favoritas TO service_role;

-- Conta excluída/desativada (LGPD): as favoritas saem junto.
CREATE OR REPLACE FUNCTION public.fn_favoritas_conta_inativa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.clinicas_favoritas WHERE cliente_id = NEW.id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_favoritas_conta_inativa() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_favoritas_conta_inativa ON public.perfis;
CREATE TRIGGER trg_favoritas_conta_inativa
    AFTER UPDATE OF ativo ON public.perfis
    FOR EACH ROW WHEN (OLD.ativo IS DISTINCT FROM NEW.ativo AND NEW.ativo = false)
    EXECUTE FUNCTION public.fn_favoritas_conta_inativa();

-- ============================================================================
-- >>> 20261212000000_promocoes_clinicas_do_cliente.sql
-- ============================================================================
-- ============================================================================
-- Promoções da cliente: das clínicas que ela conhece
-- ----------------------------------------------------------------------------
-- Antes, a tela "Minha agenda" mostrava só as promoções da clínica escolhida
-- por último. Agora junta as promoções de todas as clínicas ligadas a ela:
--   1. clínica com agendamento futuro (pendente ou confirmado);
--   2. clínica favorita;
--   3. clínica onde já teve atendimento;
--   4. clínica que só visitou (abriu a página dela no app).
--
-- clinicas_visitadas: a última visita de cada pessoa a cada clínica. Cada um
-- só vê e grava as próprias; ficam só as 20 mais recentes.
--
-- registrar_visita_clinica(p_clinica_id): marca a visita de quem entrou.
-- minhas_clinicas_promocao(): as clínicas ativas da cliente, na ordem acima
-- (dentro do mesmo grupo, a mais recente primeiro). Roda com as permissões de
-- quem chama: só enxerga os próprios agendamentos, favoritas e visitas.
--
-- Teste: supabase/tests/promocoes_clinicas_do_cliente.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.clinicas_visitadas (
    cliente_id  UUID NOT NULL DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    visitado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cliente_id, clinica_id)
);
CREATE INDEX IF NOT EXISTS idx_clinicas_visitadas_clinica ON public.clinicas_visitadas(clinica_id);

ALTER TABLE public.clinicas_visitadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Visitadas: a pessoa lê as suas" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa lê as suas" ON public.clinicas_visitadas
    FOR SELECT TO authenticated USING (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa registra" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa registra" ON public.clinicas_visitadas
    FOR INSERT TO authenticated WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa atualiza" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa atualiza" ON public.clinicas_visitadas
    FOR UPDATE TO authenticated USING (cliente_id = auth.uid()) WITH CHECK (cliente_id = auth.uid());
DROP POLICY IF EXISTS "Visitadas: a pessoa apaga" ON public.clinicas_visitadas;
CREATE POLICY "Visitadas: a pessoa apaga" ON public.clinicas_visitadas
    FOR DELETE TO authenticated USING (cliente_id = auth.uid());

REVOKE ALL ON public.clinicas_visitadas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clinicas_visitadas TO authenticated;
GRANT ALL ON public.clinicas_visitadas TO service_role;

-- Marca a visita de quem entrou na conta.
CREATE OR REPLACE FUNCTION public.registrar_visita_clinica(p_clinica_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    -- Sem conta (ou clínica inativa/inexistente): não há o que gravar.
    IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.clinicas WHERE id = p_clinica_id AND ativo) THEN
        RETURN;
    END IF;

    INSERT INTO public.clinicas_visitadas (cliente_id, clinica_id, visitado_em)
    VALUES (v_uid, p_clinica_id, clock_timestamp())
    ON CONFLICT (cliente_id, clinica_id) DO UPDATE SET visitado_em = EXCLUDED.visitado_em;

    -- Guarda só as 20 visitas mais recentes.
    DELETE FROM public.clinicas_visitadas v
     WHERE v.cliente_id = v_uid
       AND v.clinica_id NOT IN (
           SELECT x.clinica_id FROM public.clinicas_visitadas x
            WHERE x.cliente_id = v_uid
            ORDER BY x.visitado_em DESC
            LIMIT 20);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_visita_clinica(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_visita_clinica(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.minhas_clinicas_promocao()
RETURNS TABLE (clinica_id UUID, prioridade INT)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    WITH fontes AS (
        SELECT a.clinica_id,
               CASE WHEN a.data_hora >= now() AND a.status IN ('pendente', 'confirmado') THEN 1 ELSE 3 END AS prioridade,
               a.data_hora AS quando
          FROM public.agendamentos a
         WHERE a.cliente_id = auth.uid()
           AND a.status <> 'cancelado'
        UNION ALL
        SELECT f.clinica_id, 2, f.criado_em
          FROM public.clinicas_favoritas f
         WHERE f.cliente_id = auth.uid()
        UNION ALL
        SELECT v.clinica_id, 4, v.visitado_em
          FROM public.clinicas_visitadas v
         WHERE v.cliente_id = auth.uid()
    )
    SELECT f.clinica_id, min(f.prioridade)::INT
      FROM fontes f
      JOIN public.clinicas c ON c.id = f.clinica_id AND c.ativo
     GROUP BY f.clinica_id
     ORDER BY 2, max(f.quando) DESC
     LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.minhas_clinicas_promocao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_clinicas_promocao() TO authenticated, service_role;

-- Conta excluída/desativada (LGPD): as visitas saem junto.
CREATE OR REPLACE FUNCTION public.fn_visitadas_conta_inativa()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.clinicas_visitadas WHERE cliente_id = NEW.id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_visitadas_conta_inativa() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_visitadas_conta_inativa ON public.perfis;
CREATE TRIGGER trg_visitadas_conta_inativa
    AFTER UPDATE OF ativo ON public.perfis
    FOR EACH ROW WHEN (OLD.ativo IS DISTINCT FROM NEW.ativo AND NEW.ativo = false)
    EXECUTE FUNCTION public.fn_visitadas_conta_inativa();

-- ============================================================================
-- >>> 20261213000000_seguranca_dados_do_vinculo.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V1 e V3: comissão, observações e "ativo" são do vínculo
-- ----------------------------------------------------------------------------
-- Uma profissional pode atender em mais de uma clínica. A comissão, as
-- observações internas e o "ativo" ficavam no perfil dela (perfis), que vale
-- para todas: o admin de uma clínica desligava a pessoa da outra, mudava a
-- comissão que a outra paga e lia o que a outra anotou.
--
-- Agora:
--   - profissional_clinicas guarda comissão e observações de cada clínica.
--     Desativar a profissional numa clínica é desligar o vínculo (ativo), que
--     todas as checagens de acesso já usam.
--   - Ninguém além da própria pessoa e do super admin muda o perfil global de
--     quem atende em outra clínica. Ativo, comissão e observações do perfil
--     ficam congelados (deixam de ser usados; saem numa migration futura).
--   - perfis_dados_internos(p_ids, p_clinica) devolve os dados do vínculo com
--     a clínica pedida, e só para quem tem caixa nela.
--   - As colunas novas não se leem direto na tabela; só pela função acima.
--
-- Teste: supabase/tests/seguranca_v1_dados_do_vinculo.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colunas no vínculo, preenchidas com o valor que estava no perfil
-- ----------------------------------------------------------------------------
ALTER TABLE public.profissional_clinicas
    ADD COLUMN IF NOT EXISTS comissao_agendamentos_percentual DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS comissao_produtos_percentual     DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observacoes_internas             TEXT;

UPDATE public.profissional_clinicas pc
   SET comissao_agendamentos_percentual = LEAST(GREATEST(COALESCE(p.comissao_agendamentos_percentual, 0), 0), 100),
       comissao_produtos_percentual     = LEAST(GREATEST(COALESCE(p.comissao_produtos_percentual, 0), 0), 100),
       observacoes_internas             = left(NULLIF(BTRIM(p.observacoes_internas), ''), 5000)
  FROM public.perfis p
 WHERE p.id = pc.profissional_id;

ALTER TABLE public.profissional_clinicas
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_comissao_agendamentos,
    ADD CONSTRAINT chk_profissional_clinicas_comissao_agendamentos
        CHECK (comissao_agendamentos_percentual BETWEEN 0 AND 100),
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_comissao_produtos,
    ADD CONSTRAINT chk_profissional_clinicas_comissao_produtos
        CHECK (comissao_produtos_percentual BETWEEN 0 AND 100),
    DROP CONSTRAINT IF EXISTS chk_profissional_clinicas_observacoes_internas_tamanho,
    ADD CONSTRAINT chk_profissional_clinicas_observacoes_internas_tamanho
        CHECK (char_length(observacoes_internas) <= 5000);

-- Quem a clínica tinha desativado no perfil (a conta inteira) passa a ficar
-- desativado no vínculo, e a conta volta a valer. Conta encerrada pela própria
-- pessoa (LGPD) continua como está.
UPDATE public.profissional_clinicas pc
   SET ativo = false
  FROM public.perfis p
 WHERE p.id = pc.profissional_id
   AND NOT p.ativo
   AND p.tipo <> 'cliente'
   AND p.email NOT LIKE 'encerrada+%@conta-encerrada.local';
UPDATE public.perfis p
   SET ativo = true
 WHERE NOT p.ativo
   AND p.tipo <> 'cliente'
   AND p.email NOT LIKE 'encerrada+%@conta-encerrada.local'
   AND EXISTS (SELECT 1 FROM public.profissional_clinicas pc WHERE pc.profissional_id = p.id);

-- As colunas novas só pela função perfis_dados_internos: a tabela continua
-- legível nas colunas de sempre.
REVOKE SELECT ON public.profissional_clinicas FROM anon, authenticated;
GRANT SELECT (id, profissional_id, clinica_id, papel, ativo, permissoes, criado_em)
    ON public.profissional_clinicas TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Perfil global: só quem atende apenas nas clínicas do admin
-- ----------------------------------------------------------------------------
-- A checagem roda como dono da função: pela RLS, o admin não enxerga os
-- vínculos da pessoa com outras clínicas, e o "não atende em outra" passaria.
CREATE OR REPLACE FUNCTION public.fn_admin_edita_perfil(p_pessoa UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.profissional_id = p_pessoa AND pc.ativo
                      AND public.is_clinic_admin(pc.clinica_id))
       AND NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                        WHERE pc.profissional_id = p_pessoa AND pc.ativo
                          AND NOT public.is_clinic_admin(pc.clinica_id));
$$;
REVOKE ALL ON FUNCTION public.fn_admin_edita_perfil(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_admin_edita_perfil(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Perfis: admin atualiza membros da clínica" ON public.perfis;
CREATE POLICY "Perfis: admin atualiza membros da clínica" ON public.perfis
    FOR UPDATE TO authenticated
    USING (public.fn_admin_edita_perfil(id))
    WITH CHECK (public.fn_admin_edita_perfil(id));

-- fn_guard_perfil: ativo, comissão e observações do perfil não mudam pelo app
-- (antes só a própria pessoa era barrada). Super admin e funções do servidor
-- (exclusão de conta) seguem como antes.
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
    -- abaixo). CPF de outra pessoa a equipe não altera.
    NEW.email := OLD.email;
    IF OLD.id IS DISTINCT FROM auth.uid() THEN
        NEW.cpf := OLD.cpf;
    END IF;

    -- Telefone de outra conta não (a busca da equipe acha a pessoa por ele).
    IF NEW.telefone IS DISTINCT FROM OLD.telefone
       AND public.fn_telefone_em_uso(NEW.telefone, OLD.id) THEN
        RAISE EXCEPTION '%', public.msg('perfil.telefone_em_uso') USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Dados internos: os do vínculo com a clínica pedida
-- ----------------------------------------------------------------------------
-- CPF: só a própria pessoa e o super admin. Comissão: a própria pessoa e quem
-- tem caixa na clínica. Observações: só quem tem caixa na clínica, nunca a
-- própria profissional (não lê o que a clínica anotou sobre ela).
DROP FUNCTION IF EXISTS public.perfis_dados_internos(UUID[]);
CREATE OR REPLACE FUNCTION public.perfis_dados_internos(p_ids UUID[], p_clinica UUID DEFAULT NULL)
RETURNS TABLE (id UUID, cpf TEXT, comissao_produtos_percentual NUMERIC,
               comissao_agendamentos_percentual NUMERIC, observacoes_internas TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id,
           CASE WHEN p.id = auth.uid() OR public.is_super_admin() THEN p.cpf END,
           pc.comissao_produtos_percentual,
           pc.comissao_agendamentos_percentual,
           CASE WHEN p.id IS DISTINCT FROM auth.uid()
                 AND (public.is_super_admin() OR public.has_permissao(p_clinica, 'caixa'))
                THEN pc.observacoes_internas END
      FROM public.perfis p
      LEFT JOIN public.profissional_clinicas pc
             ON pc.profissional_id = p.id AND pc.clinica_id = p_clinica
     WHERE p.id = ANY (COALESCE(p_ids, '{}'))
       AND auth.uid() IS NOT NULL
       AND (p.id = auth.uid()
            OR public.is_super_admin()
            OR (pc.id IS NOT NULL AND public.has_permissao(p_clinica, 'caixa')));
$$;
REVOKE ALL ON FUNCTION public.perfis_dados_internos(UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perfis_dados_internos(UUID[], UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Comissão calculada pelo vínculo da clínica do atendimento
-- ----------------------------------------------------------------------------
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('comissao.sem_permissao', 'Sem permissão para ver a comissão deste profissional.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_recalcular_comissao_agendamento()
RETURNS TRIGGER AS $$
DECLARE v_pct DECIMAL(5,2);
BEGIN
    IF NEW.status = 'cancelado' OR NEW.valor_total IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT'
       OR (TG_OP = 'UPDATE' AND (
              COALESCE(OLD.valor_total, -1) IS DISTINCT FROM COALESCE(NEW.valor_total, -1)
              OR (NEW.pago = true AND COALESCE(OLD.pago, false) = false)
              OR (NEW.status = 'concluido' AND COALESCE(OLD.status, '') <> 'concluido')
          )) THEN
        -- % do vínculo do profissional com a clínica do atendimento.
        SELECT comissao_agendamentos_percentual INTO v_pct
        FROM public.profissional_clinicas
        WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id;
        NEW.valor_comissao := ROUND((NEW.valor_total * COALESCE(v_pct, 0) / 100)::numeric, 2);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_atualizar_sessao_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_valor DECIMAL(10,2);
    v_total INT;
    v_pct   DOUBLE PRECISION;
BEGIN
    IF NEW.sessao_pacote_consumida AND NOT OLD.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = sessoes_realizadas + 1
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas < sessoes_totais;
        UPDATE public.pacotes_contratados
        SET status = 'finalizado'
        WHERE id = NEW.pacote_contratado_id
          AND sessoes_realizadas = sessoes_totais;

        -- Comissão proporcional desta sessão (não mexe na receita; revenue
        -- continua sendo o único lançamento do contrato no caixa). O % vem do
        -- PROFISSIONAL que realizou a sessão (ver 0018), não do pacote.
        SELECT valor_pago, sessoes_totais INTO v_valor, v_total
        FROM public.pacotes_contratados WHERE id = NEW.pacote_contratado_id;
        SELECT COALESCE(comissao_agendamentos_percentual, 0) INTO v_pct
        FROM public.profissional_clinicas
        WHERE profissional_id = NEW.profissional_id AND clinica_id = NEW.clinica_id;

        -- v_pct é double precision: sem o cast para numeric, o ROUND(x, 2)
        -- não existe e concluir a sessão quebrava sempre que havia comissão.
        IF v_total > 0 AND v_pct > 0 THEN
            UPDATE public.agendamentos
            SET valor_comissao = ROUND(((v_valor / v_total) * v_pct / 100)::numeric, 2)
            WHERE id = NEW.id;
        END IF;
    ELSIF OLD.sessao_pacote_consumida AND NOT NEW.sessao_pacote_consumida THEN
        UPDATE public.pacotes_contratados
        SET sessoes_realizadas = GREATEST(sessoes_realizadas - 1, 0),
            status = CASE WHEN status = 'finalizado' THEN 'ativo' ELSE status END
        WHERE id = OLD.pacote_contratado_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.relatorio_comissao_profissional(
    p_clinica UUID,
    p_profissional UUID,
    p_inicio TIMESTAMPTZ,
    p_fim TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_pct_at  NUMERIC;
    v_pct_pr  NUMERIC;
    v_at      NUMERIC;
    v_qtd     INT;
    v_dia     JSONB;
    v_serv    JSONB;
    v_prod    NUMERIC;
    v_porprod JSONB;
    v_rec     NUMERIC;
    v_rec_qtd INT;
BEGIN
    IF auth.uid() IS NULL OR NOT (
           (p_profissional = auth.uid() AND public.is_clinic_member(p_clinica))
        OR public.has_permissao(p_clinica, 'caixa')
        OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('comissao.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION '%', public.msg('comissao.sem_permissao') USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(pc.comissao_agendamentos_percentual, 0), COALESCE(pc.comissao_produtos_percentual, 0)
      INTO v_pct_at, v_pct_pr
      FROM public.profissional_clinicas pc
     WHERE pc.profissional_id = p_profissional AND pc.clinica_id = p_clinica;

    -- Atendimentos pagos no período: a comissão gravada pelos triggers.
    WITH pagos AS (
        SELECT COALESCE(a.valor_comissao, 0) AS comissao, a.data_pagamento,
               COALESCE(s.nome, 'Outros') AS servico
          FROM public.agendamentos a
          LEFT JOIN public.servicos s ON s.id = a.servico_id
         WHERE a.clinica_id = p_clinica
           AND a.profissional_id = p_profissional
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento >= p_inicio AND a.data_pagamento <= p_fim
    ),
    dia AS (
        SELECT to_char((data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d,
               SUM(comissao) AS v
          FROM pagos GROUP BY 1
    ),
    serv AS (
        SELECT servico, SUM(comissao) AS v FROM pagos GROUP BY 1
    )
    SELECT (SELECT COALESCE(SUM(comissao), 0) FROM pagos),
           (SELECT count(*)::INT FROM pagos),
           (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d), '[]'::jsonb) FROM dia),
           (SELECT COALESCE(jsonb_object_agg(servico, v), '{}'::jsonb) FROM serv)
      INTO v_at, v_qtd, v_dia, v_serv;

    -- Produtos vendidos no período.
    WITH vendas AS (
        SELECT COALESCE(pr.nome, 'Outros') AS produto,
               SUM(COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)) AS v
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND v.profissional_id = p_profissional
           AND v.criado_em >= p_inicio AND v.criado_em <= p_fim
         GROUP BY 1
    )
    SELECT COALESCE(SUM(v), 0), COALESCE(jsonb_object_agg(produto, v), '{}'::jsonb)
      INTO v_prod, v_porprod
      FROM vendas;

    -- Previsto: marcados a partir do início do período e ainda não pagos, com
    -- o % atual e a mesma conta dos triggers.
    SELECT count(*)::INT,
           COALESCE(SUM(CASE
               WHEN a.pacote_contratado_id IS NOT NULL AND COALESCE(pc.sessoes_totais, 0) > 0
                   THEN ROUND((COALESCE(pc.valor_pago, 0) / pc.sessoes_totais * v_pct_at / 100)::numeric, 2)
               ELSE ROUND((COALESCE(a.valor_total, 0) * v_pct_at / 100)::numeric, 2)
           END), 0)
      INTO v_rec_qtd, v_rec
      FROM public.agendamentos a
      LEFT JOIN public.pacotes_contratados pc ON pc.id = a.pacote_contratado_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND NOT COALESCE(a.pago, false)
       AND a.status IN ('pendente', 'confirmado', 'concluido')
       AND a.data_hora >= p_inicio;

    RETURN jsonb_build_object(
        'pct_atendimentos',   v_pct_at,
        'pct_produtos',       v_pct_pr,
        'atendimentos',       v_at,
        'atendimentos_pagos', v_qtd,
        'por_dia',            v_dia,
        'por_servico',        v_serv,
        'produtos',           v_prod,
        'por_produto',        v_porprod,
        'total',              v_at + v_prod,
        'a_receber',          v_rec,
        'a_receber_qtd',      v_rec_qtd);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Cadastro de profissional: comissão, observação e ativo vão para o vínculo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_email   TEXT := lower(btrim(p_email));
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION '%', public.msg('cadastro.tipo_nao_permitido', p_tipo)
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION '%', public.msg('cadastro.sem_permissao_na_clinica')
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION '%', public.msg('cadastro.papel_nao_permitido', p_papel)
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);

    v_user_id := public.fn_criar_usuario_auth(v_email, p_password, jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url));

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, v_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        0, 0,
        NULLIF(BTRIM(p_avatar_url), ''), NULL, true, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    -- Comissão, observação e "ativo" são desta clínica (auditoria 12/12, V1).
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (
            profissional_id, clinica_id, papel, ativo,
            comissao_agendamentos_percentual, comissao_produtos_percentual, observacoes_internas)
        VALUES (v_user_id, p_clinica, p_papel, COALESCE(p_ativo, true),
                COALESCE(p_comissao_agendamentos_percentual, 0), COALESCE(p_comissao_produtos_percentual, 0),
                NULLIF(BTRIM(p_observacoes), ''))
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET
            papel = EXCLUDED.papel,
            ativo = EXCLUDED.ativo,
            comissao_agendamentos_percentual = EXCLUDED.comissao_agendamentos_percentual,
            comissao_produtos_percentual = EXCLUDED.comissao_produtos_percentual,
            observacoes_internas = EXCLUDED.observacoes_internas;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ============================================================================
-- >>> 20261214000000_seguranca_busca_de_clientes.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V2: a busca de clientes não serve para varrer a base
-- ----------------------------------------------------------------------------
-- Antes, qualquer membro de clínica (e qualquer pessoa cria uma clínica de
-- graça) recebia o nome completo de qualquer cliente ao buscar um telefone ou
-- e-mail exato, sem limite. Agora:
-- 1. Quem não é cliente da clínica vem só com o nome abreviado ("Mariana V.",
--    fn_nome_abreviado, a mesma das avaliações públicas),
--    sem e-mail, telefone, foto nem data de cadastro. O id continua vindo, para
--    o botão "pedir vínculo".
-- 2. Busca por e-mail ou telefone exatos (a única que acha gente de fora) tem
--    limite de 60 por clínica por hora. A que só acha cliente da própria
--    clínica não conta. Passado o limite, as clientes da clínica continuam
--    aparecendo e as de fora não; se não sobrar nenhuma, a busca é recusada.
-- 3. As buscas que contam ficam registradas (clínica, quem buscou, se achou
--    alguém de fora), por 30 dias. O termo buscado não é guardado.
-- O super admin não tem limite nem abreviação.
--
-- Teste: supabase/tests/seguranca_v2_busca_clientes.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('busca_clientes.sem_permissao', 'Sem permissão para buscar clientes desta clínica.'),
    ('busca_clientes.limite', 'Muitas buscas por e-mail ou telefone na última hora. Tente de novo mais tarde ou busque pelo nome.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE TABLE IF NOT EXISTS public.busca_clientes_registro (
    id             BIGSERIAL PRIMARY KEY,
    clinica_id     UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    usuario_id     UUID NOT NULL,
    achou_de_fora  BOOLEAN NOT NULL,
    criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_busca_clientes_registro_clinica
    ON public.busca_clientes_registro(clinica_id, criado_em DESC);
ALTER TABLE public.busca_clientes_registro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.busca_clientes_registro FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.busca_clientes_registro_id_seq FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.busca_clientes_registro TO service_role;

-- Corpo de 20261204000000, com abreviação e limite. VOLATILE: grava o registro.
CREATE OR REPLACE FUNCTION public.buscar_clientes(p_clinica UUID, p_termo TEXT DEFAULT NULL)
RETURNS TABLE (id UUID, nome_completo TEXT, email TEXT, telefone TEXT, tipo TEXT,
               avatar_url TEXT, criado_em TIMESTAMPTZ, vinculado BOOLEAN)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_termo    TEXT := NULLIF(btrim(COALESCE(p_termo, '')), '');
    v_digitos  TEXT := regexp_replace(COALESCE(p_termo, ''), '\D', '', 'g');
    v_super    BOOLEAN := public.is_super_admin();
    v_por_contato BOOLEAN;
    v_de_fora  BOOLEAN := false;
    v_meu      BOOLEAN := false;
    v_usadas   INT;
    v_mostra_fora BOOLEAN := true;
BEGIN
    IF NOT (public.is_clinic_member(p_clinica) OR v_super) THEN
        RAISE EXCEPTION '%', public.msg('busca_clientes.sem_permissao') USING ERRCODE = '42501';
    END IF;

    -- Só e-mail ou telefone exatos acham gente de fora; é isso que conta.
    v_por_contato := NOT v_super AND (
        (v_termo IS NOT NULL AND position('@' IN v_termo) > 0)
        OR length(v_digitos) >= 10);

    IF v_por_contato THEN
        SELECT bool_or(NOT x.vinculo), bool_or(x.vinculo)
          INTO v_de_fora, v_meu
          FROM (
              SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo
                FROM public.perfis p
               WHERE p.tipo = 'cliente' AND p.ativo
                 AND ((v_termo IS NOT NULL AND lower(p.email) = lower(v_termo))
                      OR (length(v_digitos) >= 10
                          AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)))
          ) x;
        v_de_fora := COALESCE(v_de_fora, false);
        v_meu := COALESCE(v_meu, false);

        -- Achar só cliente da própria clínica não conta.
        IF v_de_fora OR NOT v_meu THEN
            PERFORM pg_advisory_xact_lock(hashtextextended('busca_clientes:' || p_clinica::text, 0));
            SELECT count(*) INTO v_usadas
              FROM public.busca_clientes_registro r
             WHERE r.clinica_id = p_clinica AND r.criado_em > now() - interval '1 hour';
            IF v_usadas >= 60 THEN
                v_mostra_fora := false;
                -- Sem nenhuma cliente da clínica no resultado, recusa com o aviso.
                IF NOT EXISTS (
                    SELECT 1 FROM public.perfis p
                     WHERE p.tipo = 'cliente' AND p.ativo
                       AND public.fn_cliente_da_clinica(p_clinica, p.id)
                       AND (p.nome_completo ILIKE '%' || v_termo || '%'
                            OR p.email ILIKE '%' || v_termo || '%'
                            OR (length(v_digitos) >= 3
                                AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%'))
                ) THEN
                    RAISE EXCEPTION '%', public.msg('busca_clientes.limite') USING ERRCODE = 'P0001';
                END IF;
            ELSE
                INSERT INTO public.busca_clientes_registro (clinica_id, usuario_id, achou_de_fora)
                VALUES (p_clinica, auth.uid(), v_de_fora);
                DELETE FROM public.busca_clientes_registro r
                 WHERE r.clinica_id = p_clinica AND r.criado_em < now() - interval '30 days';
            END IF;
        END IF;
    END IF;

    RETURN QUERY
    SELECT p.id,
           CASE WHEN m.vinculo OR v_super THEN p.nome_completo
                ELSE public.fn_nome_abreviado(p.nome_completo) END,
           CASE WHEN m.vinculo OR v_super THEN p.email END,
           CASE WHEN m.vinculo OR v_super THEN p.telefone END,
           p.tipo,
           CASE WHEN m.vinculo OR v_super THEN p.avatar_url END,
           CASE WHEN m.vinculo OR v_super THEN p.criado_em END,
           m.vinculo
      FROM public.perfis p
     CROSS JOIN LATERAL (
         SELECT public.fn_cliente_da_clinica(p_clinica, p.id) AS vinculo,
                (v_termo IS NOT NULL AND lower(p.email) = lower(v_termo)) AS por_email,
                (length(v_digitos) >= 10
                 AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') IN (v_digitos, '55' || v_digitos)) AS por_telefone
     ) m
     WHERE p.tipo = 'cliente' AND p.ativo
       AND (
            -- clientes da clínica: termo parcial em nome, e-mail ou telefone
            (m.vinculo
             AND (v_termo IS NULL
                  OR p.nome_completo ILIKE '%' || v_termo || '%'
                  OR p.email ILIKE '%' || v_termo || '%'
                  OR (length(v_digitos) >= 3
                      AND regexp_replace(COALESCE(p.telefone, ''), '\D', '', 'g') LIKE '%' || v_digitos || '%')))
            -- cliente de outra clínica (ou sem nenhuma): só com e-mail ou telefone exatos
         OR (v_mostra_fora AND (m.por_email OR m.por_telefone))
       )
     ORDER BY p.nome_completo
     LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_clientes(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_clientes(UUID, TEXT) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261215000000_seguranca_limites_de_reserva.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V4: reserva em massa e lista de espera sem limite
-- ----------------------------------------------------------------------------
-- Uma conta nova reservou 27 horários da mesma profissional (os horários
-- somem para as clientes de verdade e o admin recebeu 28 avisos) e pôs 20
-- entradas na lista de espera. Quando a própria cliente reserva (não a equipe
-- da clínica, não o servidor):
-- 1. no máximo 3 agendamentos pendentes futuros por clínica;
-- 2. no máximo 5 reservas criadas por hora, somando todas as clínicas
--    (criado_em é sempre o do servidor, para não dar para fugir da conta);
--    as duas contas só olham o que a própria cliente reservou
--    (criado_pela_cliente): o que a equipe marca para ela não gasta o limite;
-- 3. uma entrada aberta ("aguardando") na lista de espera por clínica.
-- A equipe da clínica continua sem limite.
-- limite_reserva_cliente: a tela pergunta antes de criar o contrato de pacote.
--
-- Teste: supabase/tests/seguranca_v4_limites_de_reserva.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('reserva.limite_pendentes', 'Você já tem 3 agendamentos aguardando confirmação nesta clínica. Espere a clínica confirmar ou cancele um deles para marcar outro.'),
    ('reserva.limite_hora', 'Você fez muitas reservas na última hora. Tente de novo mais tarde.'),
    ('lista_espera.ja_na_lista', 'Você já está na lista de espera desta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS criado_pela_cliente BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_ag_reservas_da_cliente
    ON public.agendamentos(cliente_id, criado_em DESC) WHERE criado_pela_cliente;

-- Código da mensagem do limite que a cliente logada já atingiu, ou NULL.
-- Só conta as reservas de quem chama (auth.uid()).
CREATE OR REPLACE FUNCTION public.fn_motivo_limite_reserva(p_clinica UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.clinica_id = p_clinica
                 AND a.status = 'pendente' AND a.data_hora > now()) >= 3
            THEN 'reserva.limite_pendentes'
        WHEN (SELECT count(*) FROM public.agendamentos a
               WHERE a.cliente_id = auth.uid() AND a.criado_pela_cliente
                 AND a.criado_em > now() - interval '1 hour') >= 5
            THEN 'reserva.limite_hora'
    END;
$$;
REVOKE ALL ON FUNCTION public.fn_motivo_limite_reserva(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_motivo_limite_reserva(UUID) TO authenticated, service_role;

-- Para a tela: o texto do limite da cliente logada nesta clínica, ou NULL.
CREATE OR REPLACE FUNCTION public.limite_reserva_cliente(p_clinica UUID)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_codigo TEXT;
BEGIN
    IF auth.uid() IS NULL OR public.is_clinic_member(p_clinica) THEN
        RETURN NULL;
    END IF;
    v_codigo := public.fn_motivo_limite_reserva(p_clinica);
    RETURN CASE WHEN v_codigo IS NULL THEN NULL ELSE public.msg(v_codigo) END;
END;
$$;
REVOKE ALL ON FUNCTION public.limite_reserva_cliente(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.limite_reserva_cliente(UUID) TO authenticated, service_role;

-- SECURITY INVOKER: fn_requisicao_do_app depende do papel de quem chama.
CREATE OR REPLACE FUNCTION public.fn_guard_limite_reserva()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_codigo TEXT;
BEGIN
    IF NOT public.fn_requisicao_do_app() THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        NEW.criado_pela_cliente := OLD.criado_pela_cliente;
        NEW.criado_em := OLD.criado_em;
        RETURN NEW;
    END IF;
    IF NEW.cliente_id IS DISTINCT FROM auth.uid() OR public.is_clinic_member(NEW.clinica_id) THEN
        NEW.criado_pela_cliente := false;
        RETURN NEW;
    END IF;

    NEW.criado_pela_cliente := true;
    NEW.criado_em := now();
    -- Duas abas ao mesmo tempo não passam juntas do limite.
    PERFORM pg_advisory_xact_lock(hashtextextended('reserva:' || NEW.cliente_id::text, 0));
    v_codigo := public.fn_motivo_limite_reserva(NEW.clinica_id);
    IF v_codigo IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg(v_codigo) USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_limite_reserva ON public.agendamentos;
CREATE TRIGGER trg_guard_limite_reserva
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_limite_reserva();

CREATE OR REPLACE FUNCTION public.fn_guard_lista_espera_cliente()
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

    PERFORM pg_advisory_xact_lock(hashtextextended('espera:' || NEW.cliente_id::text, 0));
    IF EXISTS (SELECT 1 FROM public.lista_espera le
                WHERE le.cliente_id = NEW.cliente_id AND le.clinica_id = NEW.clinica_id
                  AND le.status = 'aguardando') THEN
        RAISE EXCEPTION '%', public.msg('lista_espera.ja_na_lista') USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_lista_espera_cliente ON public.lista_espera;
CREATE TRIGGER trg_guard_lista_espera_cliente
    BEFORE INSERT ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_lista_espera_cliente();

-- ============================================================================
-- >>> 20261216000000_lgpd_exclusao_de_conta.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V5: "Excluir minha conta" apaga os dados pessoais (LGPD)
-- ----------------------------------------------------------------------------
-- Antes, a autoexclusão só trocava o e-mail e desligava a conta: nome,
-- telefone e CPF ficavam, a clínica seguia vendo a pessoa, e o telefone
-- continuava "em uso". Agora (decisão D4):
-- - nome vira "Cliente removida"; telefone, CPF e foto são apagados;
-- - os metadados do login (nome, telefone, CPF do cadastro) e o telefone do
--   Auth também;
-- - agendamentos futuros e a lista de espera são cancelados;
-- - o histórico (atendimentos, fichas, termos, fotos de sessão) fica com a
--   clínica pelo prazo legal, que limpar_dados_vencidos já aplica.
-- O arquivo da foto que a própria cliente enviou é apagado pela tela antes
-- desta chamada (o Storage só apaga pela API).
--
-- Teste: supabase/tests/seguranca_v5_exclusao_de_conta.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('conta.nao_autenticado', 'Não autenticado.'),
    ('conta.exclusao_so_cliente', 'Apenas contas de cliente podem usar a autoexclusão.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.excluir_meus_dados()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_tipo  TEXT;
    v_email TEXT;
    v_freed TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION '%', public.msg('conta.nao_autenticado') USING ERRCODE = '42501';
    END IF;
    SELECT p.tipo, p.email INTO v_tipo, v_email FROM public.perfis p WHERE p.id = v_uid;
    IF v_tipo IS DISTINCT FROM 'cliente' THEN
        RAISE EXCEPTION '%', public.msg('conta.exclusao_so_cliente') USING ERRCODE = '42501';
    END IF;
    -- Endereço único que libera o e-mail real para um cadastro novo.
    v_freed := 'encerrada+' || v_uid::text || '@conta-encerrada.local';

    UPDATE public.agendamentos a SET status = 'cancelado'
     WHERE a.cliente_id = v_uid AND a.data_hora > now() AND a.status NOT IN ('cancelado', 'concluido');
    UPDATE public.lista_espera le SET status = 'cancelado'
     WHERE le.cliente_id = v_uid AND le.status = 'aguardando';
    DELETE FROM public.push_subscriptions ps WHERE ps.user_id = v_uid;

    UPDATE public.perfis p
       SET ativo = false, email = v_freed, nome_completo = 'Cliente removida',
           telefone = NULL, cpf = NULL, avatar_url = NULL
     WHERE p.id = v_uid;

    UPDATE auth.users u
       SET email = v_freed, email_change = '', email_change_token_new = '',
           phone = NULL, phone_change = '', raw_user_meta_data = '{}'::jsonb
     WHERE u.id = v_uid;
    UPDATE auth.identities i
       SET identity_data = jsonb_build_object('sub', v_uid::text, 'email', v_freed),
           provider_id = CASE WHEN i.provider_id = v_email THEN v_freed ELSE i.provider_id END
     WHERE i.user_id = v_uid AND i.provider = 'email';

    -- Registro do pedido (base legal da exclusão), com o e-mail de antes.
    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto)
    VALUES (v_uid, v_email, 'exclusao_conta', '2', 'autoexclusao_cliente');
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_meus_dados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_meus_dados() TO authenticated;

-- ============================================================================
-- >>> 20261217000000_seguranca_reforcos_banco.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V7, V8, V9 e V13: reforços no banco
-- ----------------------------------------------------------------------------
-- V7: registrar_consentimento sem login aceitava qualquer e-mail de conta
--     criada há menos de 1 hora (forjar o aceite e testar se um e-mail acabou
--     de se cadastrar). Agora só com login, para a própria conta. Os dois
--     cadastros já gravam logados; o aceite do contrato da clínica é gravado
--     pela Edge Function cadastrar-clinica.
-- V8: o admin apagava um termo de consentimento assinado. Agora o termo não é
--     apagado: invalidar_termo_assinado marca quando, quem e por quê.
-- V9: a policy de leitura dos buckets públicos também liberava a listagem.
--     O arquivo público é servido sem ela; a leitura pela API fica só para o
--     dono do arquivo (a tela lista as próprias fotos para apagar ao excluir
--     a conta).
-- V13: sem TRUNCATE para anon e authenticated (a RLS não vale para TRUNCATE),
--     também nas tabelas criadas depois; o link do lembrete vale até o
--     horário do atendimento.
--
-- Teste: supabase/tests/seguranca_v7_v13_reforcos.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('consentimento.invalido', 'Não foi possível registrar o aceite.'),
    ('termo.sem_permissao', 'Só o admin da clínica invalida um termo assinado.'),
    ('termo.nao_encontrado', 'Termo não encontrado.'),
    ('termo.ja_invalidado', 'Este termo já foi invalidado.'),
    ('termo.motivo_obrigatorio', 'Diga o motivo da invalidação (até 500 caracteres).')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- V7: registrar_consentimento (corpo de 20261127001100, sem o caminho anônimo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_consentimento(
    p_email      TEXT,
    p_documento  TEXT,
    p_versao     TEXT,
    p_contexto   TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_id  UUID;
BEGIN
    -- Só o aceite do cadastro. Outros registros (ex.: exclusao_conta) são do servidor.
    IF v_uid IS NULL
       OR p_documento IS DISTINCT FROM 'privacidade_termos'
       OR p_contexto IS NULL OR p_contexto NOT IN ('cadastro_cliente', 'cadastro_clinica')
       OR p_versao IS NULL OR length(btrim(p_versao)) = 0 OR length(p_versao) > 20
       OR NOT EXISTS (SELECT 1 FROM public.perfis p
                       WHERE p.id = v_uid AND lower(btrim(p.email)) = lower(btrim(p_email))) THEN
        RAISE EXCEPTION '%', public.msg('consentimento.invalido') USING ERRCODE = 'P0001';
    END IF;

    SELECT c.id INTO v_id FROM public.consentimentos c
     WHERE c.user_id = v_uid AND c.documento = p_documento AND c.versao = p_versao
     LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    INSERT INTO public.consentimentos (user_id, email, documento, versao, contexto, user_agent)
    VALUES (v_uid, lower(btrim(p_email)), p_documento, p_versao, p_contexto, left(p_user_agent, 400))
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimento(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- V8: termo assinado é invalidado, não apagado
-- ----------------------------------------------------------------------------
ALTER TABLE public.termos_assinados
    ADD COLUMN IF NOT EXISTS invalidado_em      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS invalidado_por     UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS motivo_invalidacao TEXT;
DO $$ BEGIN
    ALTER TABLE public.termos_assinados
        ADD CONSTRAINT chk_termo_motivo_invalidacao
        CHECK (motivo_invalidacao IS NULL OR length(motivo_invalidacao) <= 500);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Termos: excluir" ON public.termos_assinados;
REVOKE DELETE ON public.termos_assinados FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.invalidar_termo_assinado(p_termo UUID, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clinica  UUID;
    v_inval    TIMESTAMPTZ;
    v_motivo   TEXT := NULLIF(btrim(COALESCE(p_motivo, '')), '');
BEGIN
    SELECT t.clinica_id, t.invalidado_em INTO v_clinica, v_inval
      FROM public.termos_assinados t WHERE t.id = p_termo;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('termo.nao_encontrado') USING ERRCODE = 'P0001';
    END IF;
    IF NOT (public.is_clinic_admin(v_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('termo.sem_permissao') USING ERRCODE = '42501';
    END IF;
    IF v_inval IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('termo.ja_invalidado') USING ERRCODE = 'P0001';
    END IF;
    IF v_motivo IS NULL OR length(v_motivo) > 500 THEN
        RAISE EXCEPTION '%', public.msg('termo.motivo_obrigatorio') USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.termos_assinados t
       SET invalidado_em = now(), invalidado_por = auth.uid(), motivo_invalidacao = v_motivo
     WHERE t.id = p_termo;
END;
$$;
REVOKE ALL ON FUNCTION public.invalidar_termo_assinado(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invalidar_termo_assinado(UUID, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- V9: buckets públicos sem listagem
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Storage: leitura pública" ON storage.objects;
DROP POLICY IF EXISTS "Storage: dono lê os próprios arquivos" ON storage.objects;
CREATE POLICY "Storage: dono lê os próprios arquivos" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id IN ('perfis','servicos','produtos','promocoes','avaliacoes','clinicas')
           AND (owner_id = auth.uid()::text OR public.is_super_admin()));

-- ----------------------------------------------------------------------------
-- V13: sem TRUNCATE para o app
-- ----------------------------------------------------------------------------
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- V13: link do lembrete vale até o horário do atendimento
--      (corpos de 20261119000000 e 20261120000000_fase1_blindar)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.agendamento_por_token(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v        JSONB;
    v_quando TIMESTAMPTZ;
BEGIN
    SELECT a.data_hora,
           jsonb_build_object(
               'cliente_nome',      c.nome_completo,
               'servico_nome',      s.nome,
               'profissional_nome', p.nome_completo,
               'data_hora',         a.data_hora,
               'status',            a.status,
               'clinica_nome',      cl.nome_comercial,
               'clinica_whatsapp',  COALESCE(cfg.whatsapp, cl.whatsapp))
      INTO v_quando, v
      FROM public.agendamentos a
      JOIN public.perfis c        ON c.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis p   ON p.id = a.profissional_id
      JOIN public.clinicas cl     ON cl.id = a.clinica_id
      LEFT JOIN public.configuracoes_clinica cfg ON cfg.clinica_id = a.clinica_id
     WHERE a.acao_token = p_token;

    IF v IS NULL THEN
        RETURN jsonb_build_object('erro', 'nao_encontrado');
    END IF;
    IF v_quando <= now() THEN
        RETURN jsonb_build_object('erro', 'expirado');
    END IF;
    RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.agendamento_por_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agendamento_por_token(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agendamento_acao_token(p_token UUID, p_acao TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a           public.agendamentos;
    v_reembolso BOOLEAN;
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
            RETURN jsonb_build_object('ok', false, 'erro', SQLERRM, 'status', a.status);
        END;
        v_reembolso := COALESCE(a.pago, false) OR COALESCE(a.valor_pago, 0) > 0;
        UPDATE public.agendamentos
           SET status = 'cancelado', reembolso_pendente = v_reembolso
         WHERE id = a.id;
        RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'reembolso_pendente', v_reembolso);

    ELSE
        RETURN jsonb_build_object('ok', false, 'erro', 'acao_invalida');
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.agendamento_acao_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agendamento_acao_token(UUID, TEXT) TO anon, authenticated, service_role;

-- ============================================================================
-- >>> 20261218000000_convite_por_email.sql
-- ============================================================================
-- ============================================================================
-- Auditoria 12/12, V6 (decisão D3): convite por e-mail
-- ----------------------------------------------------------------------------
-- Antes, toda conta criada no banco (fn_criar_usuario_auth) nascia com o
-- e-mail confirmado: a clínica podia criar a conta de uma cliente com uma
-- senha que a equipe conhecia, e qualquer um podia cadastrar uma clínica com
-- o e-mail de outra pessoa.
--
-- Agora a conta nasce SEM confirmação. O Auth não deixa entrar com senha até
-- a pessoa abrir o link do e-mail (conferido com o Auth de verdade em
-- scripts/ci/testes-auth.mjs):
--   - equipe (profissional ou admin): convite com o link de criar a senha
--     (tarefa convite_equipe da send-email). A senha que o app manda em
--     p_password é ignorada: a conta nasce com uma aleatória;
--   - cliente cadastrada pela equipe: as boas-vindas da clínica (que já
--     existiam) levam o link de criar a senha;
--   - importação: continua sem e-mail; a cliente entra pelo "Esqueci a senha";
--   - dono da clínica: a cadastrar-clinica manda o link de confirmação com as
--     boas-vindas; a senha que ele escolheu continua valendo.
-- Abrir o link de criar senha confirma o e-mail e o Auth apaga a senha
-- anterior; o "Esqueci a senha" faz o mesmo, por isso também serve de convite.
--
-- A cliente que se cadastra sozinha pelo app não muda (decisão de 08/12): a
-- conta é criada pelo Auth, já confirmada. As boas-vindas do Lembrê continuam
-- só para ela: a conta criada aqui leva origem 'servidor' e fica de fora.
--
-- Contas que já existem não mudam.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_criar_usuario_auth(p_email TEXT, p_senha TEXT, p_meta JSONB)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, last_sign_in_at,
        raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated', 'authenticated',
        p_email,
        crypt(p_senha, gen_salt('bf')),
        NULL, NULL,
        jsonb_build_object('provider', 'email', 'providers', array['email'], 'origem', 'servidor'),
        p_meta,
        false, now(), now(), '', '', '', ''
    )
    RETURNING id INTO v_user_id;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', p_email),
        'email', now(), now(), now(), p_email
    );
    RETURN v_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_criar_usuario_auth(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_user_as_admin(
    p_email                             TEXT,
    p_password                          TEXT,
    p_nome                              TEXT,
    p_tipo                              TEXT DEFAULT 'profissional',
    p_clinica                           UUID DEFAULT NULL,
    p_papel                             TEXT DEFAULT 'profissional',
    p_cargo                             TEXT DEFAULT '',
    p_telefone                          TEXT DEFAULT NULL,
    p_avatar_url                        TEXT DEFAULT NULL,
    p_observacoes                       TEXT DEFAULT NULL,
    p_ativo                             BOOLEAN DEFAULT true,
    p_comissao_produtos_percentual      DECIMAL DEFAULT 0,
    p_comissao_agendamentos_percentual  DECIMAL DEFAULT 0
) RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_email   TEXT := lower(btrim(p_email));
    -- p_password fica na assinatura (o app antigo ainda manda), mas não é usada:
    -- quem entra cria a própria senha pelo link do e-mail (auditoria 12/12, V6).
    v_senha   TEXT := gen_random_uuid()::text || gen_random_uuid()::text;
BEGIN
    -- Autorização: super_admin; ou, numa clínica, cliente por qualquer membro da
    -- equipe e profissional/admin só pelo admin dela.
    IF NOT public.is_super_admin() THEN
        IF p_tipo IS NULL OR p_tipo NOT IN ('cliente', 'profissional', 'admin') THEN
            RAISE EXCEPTION '%', public.msg('cadastro.tipo_nao_permitido', p_tipo)
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF p_clinica IS NULL
           OR (p_tipo = 'cliente' AND NOT public.is_clinic_member(p_clinica))
           OR (p_tipo <> 'cliente' AND NOT public.is_clinic_admin(p_clinica)) THEN
            RAISE EXCEPTION '%', public.msg('cadastro.sem_permissao_na_clinica')
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    IF p_papel IS NULL OR p_papel NOT IN ('profissional', 'admin', 'parceiro') THEN
        RAISE EXCEPTION '%', public.msg('cadastro.papel_nao_permitido', p_papel)
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION '%', public.msg('cadastro.email_obrigatorio');
    END IF;
    PERFORM public.fn_exigir_email_livre(v_email);

    v_user_id := public.fn_criar_usuario_auth(v_email, v_senha, jsonb_build_object('full_name', p_nome, 'avatar_url', p_avatar_url));

    -- O gatilho criou o perfil como cliente; aqui grava o tipo pedido (já validado).
    INSERT INTO public.perfis (
        id, nome_completo, email, tipo, cargo, telefone,
        comissao_produtos_percentual, comissao_agendamentos_percentual,
        avatar_url, observacoes_internas, ativo, criado_em, ultimo_login
    )
    VALUES (
        v_user_id, p_nome, v_email, p_tipo,
        NULLIF(BTRIM(p_cargo), ''), NULLIF(BTRIM(p_telefone), ''),
        0, 0,
        NULLIF(BTRIM(p_avatar_url), ''), NULL, true, now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        nome_completo = COALESCE(EXCLUDED.nome_completo, public.perfis.nome_completo),
        tipo = COALESCE(EXCLUDED.tipo, public.perfis.tipo),
        cargo = COALESCE(EXCLUDED.cargo, public.perfis.cargo),
        telefone = COALESCE(EXCLUDED.telefone, public.perfis.telefone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.perfis.avatar_url);

    -- Vincular à clínica se aplicável (profissional/admin). Cliente não tem vínculo.
    -- Comissão, observação e "ativo" são desta clínica (auditoria 12/12, V1).
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') THEN
        INSERT INTO public.profissional_clinicas (
            profissional_id, clinica_id, papel, ativo,
            comissao_agendamentos_percentual, comissao_produtos_percentual, observacoes_internas)
        VALUES (v_user_id, p_clinica, p_papel, COALESCE(p_ativo, true),
                COALESCE(p_comissao_agendamentos_percentual, 0), COALESCE(p_comissao_produtos_percentual, 0),
                NULLIF(BTRIM(p_observacoes), ''))
        ON CONFLICT (profissional_id, clinica_id) DO UPDATE SET
            papel = EXCLUDED.papel,
            ativo = EXCLUDED.ativo,
            comissao_agendamentos_percentual = EXCLUDED.comissao_agendamentos_percentual,
            comissao_produtos_percentual = EXCLUDED.comissao_produtos_percentual,
            observacoes_internas = EXCLUDED.observacoes_internas;
    END IF;

    -- Convite da equipe: o e-mail leva o link de criar a senha. A cliente
    -- recebe as boas-vindas da clínica (trigger em clinica_clientes).
    IF p_clinica IS NOT NULL AND p_tipo IN ('profissional', 'admin') AND v_email NOT LIKE '%@importado.invalid' THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'convite_equipe',
                'clinicaId', p_clinica,
                'usuarioId', v_user_id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'register_user_as_admin: convite não enviado: %', SQLERRM;
        END;
    END IF;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF session_user = 'supabase_auth_admin'
       AND COALESCE(NEW.raw_app_meta_data->>'origem', '') <> 'servidor'
       AND NEW.email_confirmed_at IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',    'boas_vindas_conta',
                'usuarioId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_boas_vindas_conta: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_boas_vindas_conta() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- >>> 20261219000000_financeiro_despesas.sql
-- ============================================================================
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

-- ============================================================================
-- >>> 20261220000000_ordem_sessoes_pacote.sql
-- ============================================================================
-- ============================================================================
-- Ordem das sessões do pacote: a sessão N fica num dia DEPOIS da sessão N-1
-- (nem antes, nem no mesmo dia) e num dia ANTES da sessão N+1. Vale para cada
-- serviço do contrato (pacote com dois serviços tem duas sequências). Sessão
-- cancelada não conta. Vale para qualquer tela: cliente, equipe e remarcação.
--
-- O dia é o de São Paulo. A checagem só roda quando muda o que importa
-- (data, status, sessão, serviço ou contrato): atendimento antigo fora de
-- ordem continua aceitando outras mudanças.
--
-- Teste: supabase/tests/ordem_sessoes_pacote.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('agenda.sessao_depois_da_anterior',
     'A sessão % precisa ser depois da sessão % (%), em outro dia. Escolha a partir de %.'),
    ('agenda.sessao_antes_da_seguinte',
     'A sessão % precisa ser antes da sessão % (%), em outro dia.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.fn_ordem_sessao_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_dia   DATE;
    v_outro RECORD;
BEGIN
    IF NEW.pacote_contratado_id IS NULL OR NEW.sessao_numero IS NULL OR NEW.status = 'cancelado' THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.data_hora IS NOT DISTINCT FROM OLD.data_hora
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.sessao_numero IS NOT DISTINCT FROM OLD.sessao_numero
       AND NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id
       AND NEW.pacote_contratado_id IS NOT DISTINCT FROM OLD.pacote_contratado_id THEN
        RETURN NEW;
    END IF;

    v_dia := (NEW.data_hora AT TIME ZONE 'America/Sao_Paulo')::date;

    -- Sessão anterior no mesmo dia ou depois: a mais tardia delas.
    SELECT a.sessao_numero, (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      INTO v_outro
      FROM public.agendamentos a
     WHERE a.pacote_contratado_id = NEW.pacote_contratado_id
       AND a.servico_id = NEW.servico_id
       AND a.id <> NEW.id
       AND a.status <> 'cancelado'
       AND a.sessao_numero < NEW.sessao_numero
       AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date >= v_dia
     ORDER BY a.data_hora DESC
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('agenda.sessao_depois_da_anterior',
            NEW.sessao_numero::text, v_outro.sessao_numero::text,
            to_char(v_outro.dia, 'DD/MM/YYYY'), to_char(v_outro.dia + 1, 'DD/MM/YYYY'))
            USING ERRCODE = 'check_violation';
    END IF;

    -- Sessão seguinte no mesmo dia ou antes: a mais cedo delas.
    SELECT a.sessao_numero, (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      INTO v_outro
      FROM public.agendamentos a
     WHERE a.pacote_contratado_id = NEW.pacote_contratado_id
       AND a.servico_id = NEW.servico_id
       AND a.id <> NEW.id
       AND a.status <> 'cancelado'
       AND a.sessao_numero > NEW.sessao_numero
       AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date <= v_dia
     ORDER BY a.data_hora ASC
     LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION '%', public.msg('agenda.sessao_antes_da_seguinte',
            NEW.sessao_numero::text, v_outro.sessao_numero::text, to_char(v_outro.dia, 'DD/MM/YYYY'))
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_ordem_sessao_pacote() FROM PUBLIC, anon, authenticated;

-- "ac": depois das guardas aa/ab, antes da checagem de horário.
DROP TRIGGER IF EXISTS trg_ac_ordem_sessao_pacote ON public.agendamentos;
CREATE TRIGGER trg_ac_ordem_sessao_pacote
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_ordem_sessao_pacote();

CREATE INDEX IF NOT EXISTS idx_agendamentos_pacote_sessao
    ON public.agendamentos (pacote_contratado_id, servico_id, sessao_numero)
    WHERE pacote_contratado_id IS NOT NULL;

-- ============================================================================
-- >>> 20261221000000_financeiro_a_receber.sql
-- ============================================================================
-- ============================================================================
-- Financeiro, PR B1 (item 11.1.2): a receber. O que as clientes devem à
-- clínica, sem tabela nova:
--   - atendimento concluído sem pagamento (o valor todo);
--   - atendimento com sinal pago e o resto em aberto (o que falta);
--   - pacote contratado e ainda não pago (o valor do contrato).
-- Fica de fora: atendimento futuro sem nada pago (é previsto, entra no fluxo
-- de caixa), cancelado ou ausente, sessão de pacote (o valor está no pacote).
-- Só quem tem a permissão 'financeiro' na clínica.
--
-- Teste: supabase/tests/financeiro_a_receber.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.financeiro_a_receber(p_clinica UUID)
RETURNS TABLE (
    origem       TEXT,
    id           UUID,
    cliente_id   UUID,
    cliente_nome TEXT,
    descricao    TEXT,
    data         TIMESTAMPTZ,
    valor_total  NUMERIC,
    valor_pago   NUMERIC,
    saldo        NUMERIC,
    situacao     TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN QUERY
    SELECT 'agendamento'::TEXT,
           a.id,
           a.cliente_id,
           c.nome_completo::TEXT,
           s.nome::TEXT,
           a.data_hora,
           a.valor_total::NUMERIC,
           COALESCE(a.valor_pago, 0)::NUMERIC,
           (a.valor_total - COALESCE(a.valor_pago, 0))::NUMERIC,
           CASE WHEN COALESCE(a.valor_pago, 0) > 0 THEN 'sinal_pago' ELSE 'atendido_sem_pagamento' END
      FROM public.agendamentos a
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
     WHERE a.clinica_id = p_clinica
       AND a.pacote_contratado_id IS NULL
       AND NOT COALESCE(a.pago, false)
       AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
       AND COALESCE(a.valor_total, 0) > COALESCE(a.valor_pago, 0)
       AND (a.status = 'concluido' OR (a.pagamento_tipo = 'sinal' AND COALESCE(a.valor_pago, 0) > 0))
    UNION ALL
    SELECT 'pacote'::TEXT,
           k.id,
           k.cliente_id,
           c.nome_completo::TEXT,
           COALESCE(t.titulo, 'Pacote')::TEXT,
           k.criado_em,
           k.valor_pago::NUMERIC,
           0::NUMERIC,
           k.valor_pago::NUMERIC,
           'pacote_em_aberto'::TEXT
      FROM public.pacotes_contratados k
      LEFT JOIN public.perfis            c ON c.id = k.cliente_id
      LEFT JOIN public.pacotes_templates t ON t.id = k.template_id
     WHERE k.clinica_id = p_clinica
       AND NOT k.pago
       AND k.status <> 'cancelado'
       AND k.valor_pago > 0
     ORDER BY 6;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_a_receber(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_a_receber(UUID) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261222000000_financeiro_fluxo.sql
-- ============================================================================
-- ============================================================================
-- Financeiro, PR B2 (item 11.1.3): fluxo de caixa. Uma linha por dia do
-- período, no fuso de São Paulo:
--   entradas            lançamentos a receber pagos (atendimento, sinal,
--                       produto, pacote, entradas manuais);
--   saidas              lançamentos a pagar pagos (despesas, saídas do caixa,
--                       estornos). Sangria e retirada não contam: são dinheiro
--                       saindo da gaveta, não gasto da clínica;
--   entradas_previstas  o que falta receber dos atendimentos marcados
--                       (pendente ou confirmado, fora de pacote), de hoje em diante;
--   saidas_previstas    despesas a vencer, de hoje em diante.
-- Período de até 400 dias. Só com a permissão 'financeiro'.
--
-- Teste: supabase/tests/financeiro_fluxo.sql
-- ============================================================================

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('financeiro.periodo_invalido', 'Escolha um período de até 400 dias, com o início antes do fim.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

CREATE OR REPLACE FUNCTION public.financeiro_fluxo(p_clinica UUID, p_de DATE, p_ate DATE)
RETURNS TABLE (
    dia                DATE,
    entradas           NUMERIC,
    saidas             NUMERIC,
    entradas_previstas NUMERIC,
    saidas_previstas   NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_de IS NULL OR p_ate IS NULL OR p_ate < p_de OR p_ate - p_de > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    WITH dias AS (
        SELECT g::date AS d FROM generate_series(p_de, p_ate, interval '1 day') g
    ),
    realizado AS (
        SELECT (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date AS d,
               sum(c.valor) FILTER (WHERE c.tipo_conta = 'receber') AS ent,
               sum(c.valor) FILTER (WHERE c.tipo_conta = 'pagar'
                                      AND COALESCE(c.categoria, '') NOT IN ('sangria', 'retirada')) AS sai
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.data_pagamento IS NOT NULL
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate
         GROUP BY 1
    ),
    a_receber AS (
        SELECT (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS d,
               sum(a.valor_total - COALESCE(a.valor_pago, 0)) AS ent
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica
           AND a.status IN ('pendente', 'confirmado')
           AND a.pacote_contratado_id IS NULL
           AND NOT COALESCE(a.pago, false)
           AND COALESCE(a.valor_total, 0) > COALESCE(a.valor_pago, 0)
           AND (a.data_hora AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN GREATEST(p_de, v_hoje) AND p_ate
         GROUP BY 1
    ),
    a_pagar AS (
        SELECT c.data_vencimento AS d, sum(c.valor) AS sai
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.despesa
           AND c.status_pagamento = 'pendente'
           AND c.data_vencimento BETWEEN GREATEST(p_de, v_hoje) AND p_ate
         GROUP BY 1
    )
    SELECT dias.d,
           COALESCE(r.ent, 0)::NUMERIC,
           COALESCE(r.sai, 0)::NUMERIC,
           COALESCE(ar.ent, 0)::NUMERIC,
           COALESCE(ap.sai, 0)::NUMERIC
      FROM dias
      LEFT JOIN realizado r  ON r.d  = dias.d
      LEFT JOIN a_receber ar ON ar.d = dias.d
      LEFT JOIN a_pagar   ap ON ap.d = dias.d
     ORDER BY dias.d;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_fluxo(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_fluxo(UUID, DATE, DATE) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261223000000_financeiro_resultado.sql
-- ============================================================================
-- ============================================================================
-- Financeiro, PR B3 (item 11.1.4): resultado do mês, pela data em que o
-- dinheiro entrou ou saiu (regime de caixa, decisão de 15/12). Devolve cada
-- linha do resultado no mês pedido e no anterior:
--   receita_servicos   lançamentos pagos de atendimento (inclui sinal)
--   receita_pacotes    pacotes pagos
--   receita_produtos   vendas de produtos
--   receita_outras     outras entradas (avulsas do caixa)
--   estornos           devoluções e chargebacks
--   custo_produtos     produtos vendidos no mês × preço de custo atual
--   comissoes          comissão dos atendimentos pagos no mês e dos produtos
--                      vendidos no mês (mesma conta do relatório de comissões)
--   despesa_<categoria> despesas pagas no mês, uma linha por categoria
--   saidas_caixa       outras saídas do caixa (sem sangria nem retirada)
-- Só com a permissão 'financeiro'.
--
-- Teste: supabase/tests/financeiro_resultado.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.financeiro_resultado(p_clinica UUID, p_mes DATE)
RETURNS TABLE (chave TEXT, mes NUMERIC, anterior NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ini   DATE := date_trunc('month', p_mes)::date;
    v_fim   DATE := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
    v_ini_a DATE := (date_trunc('month', p_mes) - interval '1 month')::date;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_mes IS NULL THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    WITH lanc AS (
        -- Lançamentos pagos dos dois meses, com a chave da linha do resultado.
        SELECT CASE
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'procedimento'  THEN 'receita_servicos'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'pacote'        THEN 'receita_pacotes'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'venda_produto' THEN 'receita_produtos'
                   WHEN c.tipo_conta = 'receber'                                   THEN 'receita_outras'
                   WHEN c.categoria = 'estorno'                                    THEN 'estornos'
                   WHEN c.despesa                                                  THEN 'despesa_' || c.categoria
                   ELSE 'saidas_caixa'
               END AS k,
               (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               c.valor
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.data_pagamento IS NOT NULL
           AND COALESCE(c.categoria, '') NOT IN ('sangria', 'retirada')
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    vendas AS (
        SELECT (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               v.quantidade * COALESCE(pr.preco_custo, 0) AS custo,
               COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0) AS comissao
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    atend AS (
        SELECT (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               COALESCE(a.valor_comissao, 0) AS comissao
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento IS NOT NULL
           AND (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    linhas AS (
        SELECT k, atual, valor AS v FROM lanc
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'custo_produtos', 'comissoes',
            'despesa_aluguel', 'despesa_insumos', 'despesa_pessoal', 'despesa_impostos',
            'despesa_marketing', 'despesa_outros', 'saidas_caixa'
        ]) AS k
    )
    SELECT ch.k,
           COALESCE(sum(l.v) FILTER (WHERE l.atual), 0)::NUMERIC,
           COALESCE(sum(l.v) FILTER (WHERE NOT l.atual), 0)::NUMERIC
      FROM chaves ch
      LEFT JOIN linhas l ON l.k = ch.k
     GROUP BY ch.k;
END;
$$;
REVOKE ALL ON FUNCTION public.financeiro_resultado(UUID, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.financeiro_resultado(UUID, DATE) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261224000000_financeiro_fechamento_comissao.sql
-- ============================================================================
-- ============================================================================
-- Financeiro, PR C (item 11.1.5): fechamento de comissão.
--
-- A clínica escolhe a profissional e o período, vê os atendimentos pagos e os
-- produtos vendidos com comissão ainda não paga, e fecha: marca como pago, com
-- a data e a forma. Os itens ficam presos ao fechamento (não entram em outro).
-- O fechamento gera uma despesa paga da categoria 'comissao' (aparece em
-- "A pagar" e no fluxo de caixa). No resultado do mês a comissão já está na
-- linha "Comissões", então a despesa 'comissao' sai das despesas de lá.
-- A profissional vê os próprios fechamentos. Desfazer apaga o fechamento e a
-- despesa e solta os itens (comissoes_fechamento_itens, uma linha por item).
--
-- Teste: supabase/tests/financeiro_fechamento_comissao.sql
-- ============================================================================

-- ── 1. Tabela e ligação dos itens ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.comissoes_fechamentos (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id         UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    profissional_id    UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    periodo_inicio     DATE NOT NULL,
    periodo_fim        DATE NOT NULL,
    qtd_atendimentos   INT NOT NULL DEFAULT 0,
    valor_atendimentos NUMERIC(10,2) NOT NULL DEFAULT 0,
    qtd_produtos       INT NOT NULL DEFAULT 0,
    valor_produtos     NUMERIC(10,2) NOT NULL DEFAULT 0,
    valor_total        NUMERIC(10,2) NOT NULL DEFAULT 0,
    forma_pagamento    TEXT NOT NULL,
    pago_em            TIMESTAMPTZ NOT NULL,
    observacao         TEXT CHECK (observacao IS NULL OR char_length(observacao) <= 500),
    conta_id           UUID REFERENCES public.contas(id) ON DELETE SET NULL,
    criado_por         UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (periodo_fim >= periodo_inicio)
);
CREATE INDEX IF NOT EXISTS idx_comissoes_fechamentos_clinica
    ON public.comissoes_fechamentos (clinica_id, profissional_id, pago_em DESC);

ALTER TABLE public.comissoes_fechamentos ENABLE ROW LEVEL SECURITY;
-- Só leitura para quem está logado (a gravação é só pelas funções).
REVOKE ALL ON public.comissoes_fechamentos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.comissoes_fechamentos TO authenticated;

-- Lê: quem tem 'financeiro' na clínica, e a própria profissional.
-- Ninguém grava direto: só pelas funções abaixo.
DROP POLICY IF EXISTS "Fechamento: lê" ON public.comissoes_fechamentos;
CREATE POLICY "Fechamento: lê" ON public.comissoes_fechamentos
    FOR SELECT TO authenticated
    USING (
        public.has_permissao(clinica_id, 'financeiro')
        OR (profissional_id = auth.uid() AND public.is_clinic_member(clinica_id))
    );

-- Itens do fechamento: cada atendimento ou venda entra em um fechamento só
-- (chave única). Sem gatilho nas tabelas de atendimento e venda.
CREATE TABLE IF NOT EXISTS public.comissoes_fechamento_itens (
    fechamento_id  UUID NOT NULL REFERENCES public.comissoes_fechamentos(id) ON DELETE CASCADE,
    agendamento_id UUID UNIQUE REFERENCES public.agendamentos(id) ON DELETE CASCADE,
    venda_id       UUID UNIQUE REFERENCES public.vendas_produtos(id) ON DELETE CASCADE,
    comissao       NUMERIC(10,2) NOT NULL,
    CHECK ((agendamento_id IS NULL) <> (venda_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_comissoes_fechamento_itens ON public.comissoes_fechamento_itens (fechamento_id);
-- Só pelas funções (sem policy: ninguém lê nem grava direto).
ALTER TABLE public.comissoes_fechamento_itens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.comissoes_fechamento_itens FROM PUBLIC, anon, authenticated;

-- ── 2. A despesa da comissão ────────────────────────────────────────────────
ALTER TABLE public.contas
    DROP CONSTRAINT IF EXISTS chk_contas_despesa,
    ADD CONSTRAINT chk_contas_despesa CHECK (
        NOT despesa OR (
            tipo_conta = 'pagar'
            AND categoria IN ('aluguel', 'insumos', 'pessoal', 'impostos', 'marketing', 'outros', 'comissao')
        )
    );

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('financeiro.despesa_de_comissao', 'Esta despesa vem de um fechamento de comissão. Para mudar, desfaça o fechamento.'),
    ('financeiro.nada_a_fechar', 'Não há comissão a pagar para esta profissional no período.'),
    ('financeiro.fechamento_nao_encontrado', 'Fechamento não encontrado.'),
    ('financeiro.profissional_fora', 'Esta profissional não é da clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- A despesa da comissão não se mexe pelas telas de despesa (corpo da
-- 20261219000000 com a nova trava).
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
    IF v.categoria = 'comissao' THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_de_comissao') USING ERRCODE = 'check_violation';
    END IF;
    RETURN v;
END;
$$;

-- ── 3. O que falta pagar ────────────────────────────────────────────────────
-- Atendimentos pagos e produtos vendidos no período (data do pagamento / da
-- venda, em São Paulo), com comissão, ainda sem fechamento.
CREATE OR REPLACE FUNCTION public.comissao_a_pagar(
    p_clinica UUID, p_profissional UUID, p_inicio DATE, p_fim DATE
) RETURNS TABLE (
    origem     TEXT,
    id         UUID,
    data       TIMESTAMPTZ,
    descricao  TEXT,
    cliente    TEXT,
    valor_base NUMERIC,
    comissao   NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio OR p_fim - p_inicio > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    SELECT 'atendimento'::TEXT, a.id, a.data_pagamento, s.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           a.valor_total::NUMERIC, a.valor_comissao::NUMERIC
      FROM public.agendamentos a
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
     WHERE a.clinica_id = p_clinica
       AND a.profissional_id = p_profissional
       AND a.pago
       AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
       AND COALESCE(a.valor_comissao, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.comissoes_fechamento_itens i WHERE i.agendamento_id = a.id)
       AND a.data_pagamento IS NOT NULL
       AND (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_inicio AND p_fim
    UNION ALL
    SELECT 'produto'::TEXT, v.id, v.criado_em, pr.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           v.valor_total::NUMERIC, COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0)::NUMERIC
      FROM public.vendas_produtos v
      LEFT JOIN public.produtos pr ON pr.id = v.produto_id
      LEFT JOIN public.perfis   c  ON c.id  = v.cliente_id
     WHERE v.clinica_id = p_clinica
       AND v.profissional_id = p_profissional
       AND COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.comissoes_fechamento_itens i WHERE i.venda_id = v.id)
       AND (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_inicio AND p_fim
     ORDER BY 3;
END;
$$;

-- ── 4. Fechar ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fechar_comissao(
    p_clinica      UUID,
    p_profissional UUID,
    p_inicio       DATE,
    p_fim          DATE,
    p_forma        TEXT,
    p_data         DATE,
    p_observacao   TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hoje   DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_id     UUID;
    v_conta  UUID;
    v_qa     INT;
    v_va     NUMERIC;
    v_qp     INT;
    v_vp     NUMERIC;
    v_nome   TEXT;
    v_quando TIMESTAMPTZ;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profissional_clinicas pc
                    WHERE pc.clinica_id = p_clinica AND pc.profissional_id = p_profissional) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.profissional_fora') USING ERRCODE = 'check_violation';
    END IF;
    IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio OR p_fim - p_inicio > 400 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;
    IF p_forma IS NULL OR p_forma NOT IN
       ('dinheiro', 'pix', 'boleto', 'transferencia', 'cartao_credito', 'cartao_debito', 'outro')
       OR char_length(COALESCE(p_observacao, '')) > 500 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.despesa_invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF p_data IS NULL OR p_data > v_hoje THEN
        RAISE EXCEPTION '%', public.msg('financeiro.data_futura') USING ERRCODE = 'check_violation';
    END IF;

    -- Um fechamento por vez por profissional (a chave única dos itens segura o resto).
    PERFORM pg_advisory_xact_lock(hashtext('fechamento:' || p_clinica::text || p_profissional::text));

    SELECT count(*) FILTER (WHERE x.origem = 'atendimento'), COALESCE(sum(x.comissao) FILTER (WHERE x.origem = 'atendimento'), 0),
           count(*) FILTER (WHERE x.origem = 'produto'),     COALESCE(sum(x.comissao) FILTER (WHERE x.origem = 'produto'), 0)
      INTO v_qa, v_va, v_qp, v_vp
      FROM public.comissao_a_pagar(p_clinica, p_profissional, p_inicio, p_fim) x;
    IF v_qa + v_qp = 0 OR v_va + v_vp <= 0 THEN
        RAISE EXCEPTION '%', public.msg('financeiro.nada_a_fechar') USING ERRCODE = 'check_violation';
    END IF;

    v_quando := (p_data + time '12:00') AT TIME ZONE 'America/Sao_Paulo';
    SELECT nome_completo INTO v_nome FROM public.perfis WHERE id = p_profissional;

    INSERT INTO public.comissoes_fechamentos (
        clinica_id, profissional_id, periodo_inicio, periodo_fim,
        qtd_atendimentos, valor_atendimentos, qtd_produtos, valor_produtos, valor_total,
        forma_pagamento, pago_em, observacao, criado_por
    ) VALUES (
        p_clinica, p_profissional, p_inicio, p_fim,
        v_qa, v_va, v_qp, v_vp, v_va + v_vp,
        p_forma, v_quando, NULLIF(btrim(COALESCE(p_observacao, '')), ''), auth.uid()
    ) RETURNING id INTO v_id;

    INSERT INTO public.contas (
        clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento, categoria,
        forma_pagamento, data_vencimento, data_pagamento, profissional_id, criado_por, despesa
    ) VALUES (
        p_clinica, 'Comissão: ' || COALESCE(v_nome, 'profissional'),
        to_char(p_inicio, 'DD/MM/YYYY') || ' a ' || to_char(p_fim, 'DD/MM/YYYY'),
        v_va + v_vp, 'pagar', 'pago', 'comissao',
        p_forma, p_data, v_quando, p_profissional, auth.uid(), true
    ) RETURNING id INTO v_conta;
    UPDATE public.comissoes_fechamentos SET conta_id = v_conta WHERE id = v_id;

    INSERT INTO public.comissoes_fechamento_itens (fechamento_id, agendamento_id, venda_id, comissao)
    SELECT v_id,
           CASE WHEN x.origem = 'atendimento' THEN x.id END,
           CASE WHEN x.origem = 'produto' THEN x.id END,
           x.comissao
      FROM public.comissao_a_pagar(p_clinica, p_profissional, p_inicio, p_fim) x;

    RETURN v_id;
END;
$$;

-- ── 5. Desfazer ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.desfazer_fechamento_comissao(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.comissoes_fechamentos;
BEGIN
    SELECT * INTO v FROM public.comissoes_fechamentos WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('financeiro.fechamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v.clinica_id, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    DELETE FROM public.contas WHERE id = v.conta_id AND despesa AND categoria = 'comissao';
    DELETE FROM public.comissoes_fechamentos WHERE id = v.id;
END;
$$;

-- Itens de um fechamento (recibo), para quem pode ler o fechamento.
CREATE OR REPLACE FUNCTION public.itens_fechamento_comissao(p_id UUID)
RETURNS TABLE (origem TEXT, data TIMESTAMPTZ, descricao TEXT, cliente TEXT, valor_base NUMERIC, comissao NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v public.comissoes_fechamentos;
BEGIN
    SELECT * INTO v FROM public.comissoes_fechamentos WHERE id = p_id;
    IF NOT FOUND OR NOT (
        public.has_permissao(v.clinica_id, 'financeiro')
        OR (v.profissional_id = auth.uid() AND public.is_clinic_member(v.clinica_id))
    ) THEN
        RAISE EXCEPTION '%', public.msg('financeiro.fechamento_nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    RETURN QUERY
    SELECT 'atendimento'::TEXT, a.data_pagamento, s.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           a.valor_total::NUMERIC, i.comissao::NUMERIC
      FROM public.comissoes_fechamento_itens i
      JOIN public.agendamentos a ON a.id = i.agendamento_id
      LEFT JOIN public.servicos s ON s.id = a.servico_id
      LEFT JOIN public.perfis   c ON c.id = a.cliente_id
     WHERE i.fechamento_id = v.id
    UNION ALL
    SELECT 'produto'::TEXT, vp.criado_em, pr.nome::TEXT, public.fn_nome_abreviado(c.nome_completo),
           vp.valor_total::NUMERIC, i.comissao::NUMERIC
      FROM public.comissoes_fechamento_itens i
      JOIN public.vendas_produtos vp ON vp.id = i.venda_id
      LEFT JOIN public.produtos pr ON pr.id = vp.produto_id
      LEFT JOIN public.perfis   c  ON c.id  = vp.cliente_id
     WHERE i.fechamento_id = v.id
     ORDER BY 2;
END;
$$;

REVOKE ALL ON FUNCTION public.comissao_a_pagar(UUID, UUID, DATE, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fechar_comissao(UUID, UUID, DATE, DATE, TEXT, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desfazer_fechamento_comissao(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.itens_fechamento_comissao(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comissao_a_pagar(UUID, UUID, DATE, DATE) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fechar_comissao(UUID, UUID, DATE, DATE, TEXT, DATE, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_fechamento_comissao(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.itens_fechamento_comissao(UUID) TO authenticated, service_role;

-- ── 6. Resultado do mês sem a despesa 'comissao' ────────────────────────────
-- (corpo da 20261223000000 com a comissão paga fora das despesas: ela já está
-- na linha "Comissões")
CREATE OR REPLACE FUNCTION public.financeiro_resultado(p_clinica UUID, p_mes DATE)
RETURNS TABLE (chave TEXT, mes NUMERIC, anterior NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ini   DATE := date_trunc('month', p_mes)::date;
    v_fim   DATE := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
    v_ini_a DATE := (date_trunc('month', p_mes) - interval '1 month')::date;
BEGIN
    IF NOT public.has_permissao(p_clinica, 'financeiro') THEN
        RAISE EXCEPTION '%', public.msg('financeiro.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_mes IS NULL THEN
        RAISE EXCEPTION '%', public.msg('financeiro.periodo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    RETURN QUERY
    WITH lanc AS (
        SELECT CASE
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'procedimento'  THEN 'receita_servicos'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'pacote'        THEN 'receita_pacotes'
                   WHEN c.tipo_conta = 'receber' AND c.categoria = 'venda_produto' THEN 'receita_produtos'
                   WHEN c.tipo_conta = 'receber'                                   THEN 'receita_outras'
                   WHEN c.categoria = 'estorno'                                    THEN 'estornos'
                   WHEN c.despesa                                                  THEN 'despesa_' || c.categoria
                   ELSE 'saidas_caixa'
               END AS k,
               (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               c.valor
          FROM public.contas c
         WHERE c.clinica_id = p_clinica
           AND c.status_pagamento = 'pago'
           AND c.data_pagamento IS NOT NULL
           AND COALESCE(c.categoria, '') NOT IN ('sangria', 'retirada')
           AND NOT (c.despesa AND c.categoria = 'comissao')
           AND (c.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    vendas AS (
        SELECT (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               v.quantidade * COALESCE(pr.preco_custo, 0) AS custo,
               COALESCE(v.valor_comissao_bruta, v.valor_comissao_liquida, 0) AS comissao
          FROM public.vendas_produtos v
          LEFT JOIN public.produtos pr ON pr.id = v.produto_id
         WHERE v.clinica_id = p_clinica
           AND (v.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    atend AS (
        SELECT (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date >= v_ini AS atual,
               COALESCE(a.valor_comissao, 0) AS comissao
          FROM public.agendamentos a
         WHERE a.clinica_id = p_clinica
           AND a.pago
           AND a.status NOT IN ('cancelado', 'ausente', 'no_show')
           AND a.data_pagamento IS NOT NULL
           AND (a.data_pagamento AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_ini_a AND v_fim
    ),
    linhas AS (
        SELECT k, atual, valor AS v FROM lanc
        UNION ALL SELECT 'custo_produtos', atual, custo FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM vendas
        UNION ALL SELECT 'comissoes', atual, comissao FROM atend
    ),
    chaves AS (
        SELECT unnest(ARRAY[
            'receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras', 'estornos',
            'custo_produtos', 'comissoes',
            'despesa_aluguel', 'despesa_insumos', 'despesa_pessoal', 'despesa_impostos',
            'despesa_marketing', 'despesa_outros', 'saidas_caixa'
        ]) AS k
    )
    SELECT ch.k,
           COALESCE(sum(l.v) FILTER (WHERE l.atual), 0)::NUMERIC,
           COALESCE(sum(l.v) FILTER (WHERE NOT l.atual), 0)::NUMERIC
      FROM chaves ch
      LEFT JOIN linhas l ON l.k = ch.k
     GROUP BY ch.k;
END;
$$;

-- ============================================================================
-- >>> 20261225000000_pagamento_online_pacote.sql
-- ============================================================================
-- ============================================================================
-- Pagamento online dos pacotes (Etapa 6, item 3, PR A) e selo de pago que
-- ninguém altera pelo app
-- ----------------------------------------------------------------------------
-- Antes: o pacote só era pago na clínica. O "pago" do agendamento podia ser
-- desmarcado por quem tem caixa mesmo quando o dinheiro tinha entrado pelo
-- Asaas, e o app deduzia o "pago online" de "pago e sem caixa".
--
-- Agora:
-- 1. A cliente escolhe na contratação: pagar online ou na clínica
--    (pacotes_contratados.pagamento_escolha). A escolha não muda depois.
-- 2. pagamentos_transacoes aceita o contrato do pacote. No máximo um Pix e
--    um cartão pendentes por contrato, como no agendamento.
-- 3. Registros do servidor, que só o pagamento online grava:
--    - agendamentos.valor_pago_online: quanto entrou pelo Asaas;
--    - pacotes_contratados.pago_online.
--    Fora de fn_pagamento_confirmar e fn_pagamento_estornar, ninguém (cliente,
--    equipe ou admin) muda esses campos.
-- 4. Pagamento online travado:
--    - agendamento todo pago online: pago, valor, forma, parcelas, data e
--      desconto não mudam;
--    - sinal pago online: dá para receber o resto na clínica, mas o valor pago
--      e o total não ficam abaixo do que entrou online;
--    - pacote pago online: pago, valor, forma, parcelas e data não mudam, e
--      as sessões dele não deixam de ser pagas.
--    Estorno ou chargeback desfazem (pelo servidor).
-- 5. fn_pagamento_confirmar e fn_pagamento_estornar tratam o contrato do
--    pacote: confirmam só contrato ativo e ainda não pago; o estorno desfaz o
--    pago, lança a saída no caixa e tira os pontos do pacote.
--
-- Selo para as telas: "Pago (online)" quando valor_pago_online cobre o total
-- (ou o contrato do pacote foi pago online); "Pago (parcial, N%)" quando só
-- parte entrou online.
-- Testes: supabase/tests/pagamento_online_pacote.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colunas
-- ----------------------------------------------------------------------------
ALTER TABLE public.agendamentos
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.agendamentos.valor_pago_online IS
    'Quanto entrou pelo pagamento online (Asaas). Só o servidor grava.';

ALTER TABLE public.pacotes_contratados
    ADD COLUMN IF NOT EXISTS pago_online BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS pagamento_escolha TEXT NOT NULL DEFAULT 'clinica';
ALTER TABLE public.pacotes_contratados
    DROP CONSTRAINT IF EXISTS chk_pacotes_contratados_pagamento_escolha;
ALTER TABLE public.pacotes_contratados
    ADD CONSTRAINT chk_pacotes_contratados_pagamento_escolha
    CHECK (pagamento_escolha IN ('online', 'clinica'));
COMMENT ON COLUMN public.pacotes_contratados.pago_online IS
    'Pago pelo pagamento online (Asaas). Só o servidor grava.';
COMMENT ON COLUMN public.pacotes_contratados.pagamento_escolha IS
    'Como a cliente escolheu pagar na contratação: online ou na clínica.';

ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS pacote_contratado_id UUID
        REFERENCES public.pacotes_contratados(id) ON DELETE SET NULL;
ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pgtx_um_alvo;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pgtx_um_alvo
    CHECK (agendamento_id IS NULL OR pacote_contratado_id IS NULL);
CREATE INDEX IF NOT EXISTS idx_pgtx_pacote ON public.pagamentos_transacoes(pacote_contratado_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_pacote_um_pix_pendente
    ON public.pagamentos_transacoes(pacote_contratado_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND pacote_contratado_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_pacote_um_cartao_pendente
    ON public.pagamentos_transacoes(pacote_contratado_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND pacote_contratado_id IS NOT NULL;

-- O que já entrou online até hoje (antes da trava existir).
UPDATE public.agendamentos a
   SET valor_pago_online = t.total
  FROM (SELECT agendamento_id, SUM(valor) AS total
          FROM public.pagamentos_transacoes
         WHERE status = 'confirmado' AND agendamento_id IS NOT NULL
         GROUP BY agendamento_id) t
 WHERE a.id = t.agendamento_id AND t.total > 0;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('pagamento.online_travado', 'Este pagamento foi feito online e não pode ser alterado. Para desfazer, estorne pelo Asaas.'),
    ('pagamento.registro_do_servidor', 'O pagamento online só é registrado pelo servidor.'),
    ('pagamento.escolha_fixa', 'A forma de pagamento escolhida na contratação não muda.'),
    ('pagamento.transacao_nao_encontrada', 'Transação não encontrada.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ----------------------------------------------------------------------------
-- 2. Travas. Só fn_pagamento_confirmar e fn_pagamento_estornar ligam
--    app.pagamento_gateway, e só em volta das próprias gravações.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_pagamento_pelo_gateway()
RETURNS BOOLEAN
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT COALESCE(current_setting('app.pagamento_gateway', true), '') = 'on'; $$;
REVOKE ALL ON FUNCTION public.fn_pagamento_pelo_gateway() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_pelo_gateway() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_pacote_online BOOLEAN := false;
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.valor_pago_online := 0;
        RETURN NEW;
    END IF;

    IF NEW.valor_pago_online IS DISTINCT FROM OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;

    IF OLD.pacote_contratado_id IS NOT NULL THEN
        SELECT pc.pago_online INTO v_pacote_online
          FROM public.pacotes_contratados pc WHERE pc.id = OLD.pacote_contratado_id;
        IF COALESCE(v_pacote_online, false) AND COALESCE(OLD.pago, false) AND NOT COALESCE(NEW.pago, false) THEN
            RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
        END IF;
    END IF;

    IF COALESCE(OLD.valor_pago_online, 0) <= 0 THEN
        RETURN NEW;
    END IF;

    -- Todo pago online: nada do pagamento muda.
    IF OLD.valor_pago_online >= COALESCE(OLD.valor_total, 0) THEN
        IF NEW.pago IS DISTINCT FROM OLD.pago
           OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
           OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
           OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
           OR NEW.data_pagamento IS DISTINCT FROM OLD.data_pagamento
           OR NEW.pagamento_tipo IS DISTINCT FROM OLD.pagamento_tipo
           OR NEW.valor_total IS DISTINCT FROM OLD.valor_total
           OR NEW.desconto_valor IS DISTINCT FROM OLD.desconto_valor THEN
            RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
        END IF;
        RETURN NEW;
    END IF;

    -- Sinal pago online: o resto pode ser recebido na clínica, sem descer
    -- abaixo do que entrou online.
    IF COALESCE(NEW.valor_pago, 0) < OLD.valor_pago_online
       OR COALESCE(NEW.valor_total, 0) < OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;

-- "ad": depois das guardas (aa, ab, ac), que zeram o pagamento de quem não
-- pode mexer nele.
DROP TRIGGER IF EXISTS trg_ad_trava_pagamento_online ON public.agendamentos;
CREATE TRIGGER trg_ad_trava_pagamento_online
    BEFORE INSERT OR UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_pagamento_online_agendamento();

CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.pago_online := false;
        RETURN NEW;
    END IF;

    IF NEW.pago_online IS DISTINCT FROM OLD.pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;
    IF NEW.pagamento_escolha IS DISTINCT FROM OLD.pagamento_escolha THEN
        RAISE EXCEPTION '%', public.msg('pagamento.escolha_fixa');
    END IF;
    IF OLD.pago_online AND (
           NEW.pago IS DISTINCT FROM OLD.pago
        OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
        OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
        OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
        OR NEW.pago_em IS DISTINCT FROM OLD.pago_em) THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_agendamento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_pacote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ad_trava_pagamento_online ON public.pacotes_contratados;
CREATE TRIGGER trg_ad_trava_pagamento_online
    BEFORE INSERT OR UPDATE ON public.pacotes_contratados
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_pagamento_online_pacote();

-- ----------------------------------------------------------------------------
-- 3. Confirmar (agendamento ou contrato do pacote)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. Estorno ou chargeback (agendamento ou contrato do pacote)
-- ----------------------------------------------------------------------------
-- Devolve true quando estornou agora; false se a transação já estava estornada.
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

-- ============================================================================
-- >>> 20261226000000_retornos.sql
-- ============================================================================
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

-- ============================================================================
-- >>> 20261227000000_retornos_da_cliente.sql
-- ============================================================================
-- ============================================================================
-- Retornos (12.1), PR B: os retornos em aberto de uma cliente, para a ficha
-- dela no painel ("Próximo retorno"). Um por serviço: o do último atendimento
-- concluído (os anteriores já são "voltou"). Fora os dispensados. Mesma
-- permissão das listas (clientes).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.retornos_da_cliente(p_clinica UUID, p_cliente UUID)
RETURNS TABLE (
    agendamento_id  UUID,
    servico_id      UUID,
    servico_nome    TEXT,
    feito_em        TIMESTAMPTZ,
    data_retorno    DATE,
    situacao        TEXT,
    agendado_em     TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permissao(p_clinica, 'clientes') THEN
        RAISE EXCEPTION '%', public.msg('retornos.sem_permissao') USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT r.agendamento_id, r.servico_id, s.nome, r.feito_em, r.data_retorno, r.situacao, r.agendado_em
      FROM public.fn_retornos(p_clinica) r
      JOIN public.servicos s ON s.id = r.servico_id
     WHERE r.cliente_id = p_cliente
       AND r.situacao IN ('atrasado', 'vence_logo', 'a_vencer', 'agendado')
     ORDER BY r.data_retorno;
END;
$$;
REVOKE ALL ON FUNCTION public.retornos_da_cliente(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retornos_da_cliente(UUID, UUID) TO authenticated;

-- ── Textos padrão neutros ───────────────────────────────────────────────────
-- "na {{clinica}}" errava o gênero com nomes como "Espaço ...". O nome da
-- clínica vai na frente, como quem assina. As clínicas que não mudaram o texto
-- passam para o novo.
ALTER TABLE public.retornos_config
    ALTER COLUMN texto_retorno SET DEFAULT '{{clinica}}: oi, {{cliente}}! Já está na hora do retorno de {{servico}}. Quer agendar? {{link}}',
    ALTER COLUMN texto_sumida SET DEFAULT '{{clinica}}: oi, {{cliente}}! Sentimos sua falta. Que tal marcar um horário? {{link}}';
UPDATE public.retornos_config SET texto_retorno = '{{clinica}}: oi, {{cliente}}! Já está na hora do retorno de {{servico}}. Quer agendar? {{link}}'
 WHERE texto_retorno = 'Oi, {{cliente}}! Já está na hora do retorno de {{servico}} na {{clinica}}. Quer agendar? {{link}}';
UPDATE public.retornos_config SET texto_sumida = '{{clinica}}: oi, {{cliente}}! Sentimos sua falta. Que tal marcar um horário? {{link}}'
 WHERE texto_sumida = 'Oi, {{cliente}}! Sentimos sua falta na {{clinica}}. Que tal marcar um horário? {{link}}';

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
                    '{{clinica}}: oi, {{cliente}}! Já está na hora do retorno de {{servico}}. Quer agendar? {{link}}') AS t_ret,
           COALESCE(cfg.texto_sumida,
                    '{{clinica}}: oi, {{cliente}}! Sentimos sua falta. Que tal marcar um horário? {{link}}') AS t_sum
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

-- ============================================================================
-- >>> 20261228000000_retornos_push_url.sql
-- ============================================================================
-- ============================================================================
-- Retornos (12.1 e 12.2), PR C: o push da notificação de retorno abre o serviço
-- (ou a clínica). O gatilho do push lê metadata.url; a notificação só gravava
-- metadata.link, e o toque no celular abria a página inicial.
-- ============================================================================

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
                    '{{clinica}}: oi, {{cliente}}! Já está na hora do retorno de {{servico}}. Quer agendar? {{link}}') AS t_ret,
           COALESCE(cfg.texto_sumida,
                    '{{clinica}}: oi, {{cliente}}! Sentimos sua falta. Que tal marcar um horário? {{link}}') AS t_sum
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
                jsonb_build_object('link', v_link, 'url', v_link, 'contatoId', c.id, 'servicoId', c.servico_id,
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

-- ============================================================================
-- >>> 20261229000000_evolucoes.sql
-- ============================================================================
-- ============================================================================
-- Etapa 6, item 11.3, PR A: evolução clínica por sessão, com produto e lote.
--
-- Uma evolução por agendamento: o que foi feito, áreas, parâmetros do
-- aparelho, intercorrências, orientações e os produtos usados (lote,
-- validade, quantidade e unidade).
--
-- Regras:
--   * escrevem só a profissional do atendimento e o admin da clínica, e só
--     pelas funções salvar_evolucao e adicionar_adendo_evolucao. O app não
--     tem INSERT, UPDATE nem DELETE direto nas tabelas;
--   * a evolução trava 24 h depois de criada (fecha_em, gravado pelo banco).
--     Depois disso, nada muda nela nem nos produtos, e a correção é por
--     adendo. O adendo nunca muda nem é apagado;
--   * a evolução não é excluída pelo app. Ela só some junto com a cliente ou
--     a clínica (exclusão de conta). Se o agendamento for apagado, ela fica,
--     com o vínculo nulo;
--   * a equipe da clínica lê pela RLS, como a ficha. A cliente lê as próprias
--     evoluções por minhas_evolucoes, sem os parâmetros do aparelho;
--   * a busca por lote (buscar_lote) é só do admin;
--   * ver, criar, editar e adendo entram em auditoria_acesso (recurso
--     'evolucao').
--
-- Teste: supabase/tests/evolucoes.sql
-- ============================================================================

-- ── 1. Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.evolucoes (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id       UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    cliente_id       UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
    profissional_id  UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    agendamento_id   UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
    servico_id       UUID REFERENCES public.servicos(id) ON DELETE SET NULL,
    servico_nome     TEXT,
    data_atendimento TIMESTAMPTZ NOT NULL,
    procedimento     TEXT,
    areas            TEXT[] NOT NULL DEFAULT '{}',
    parametros       JSONB NOT NULL DEFAULT '[]'::jsonb,
    intercorrencias  TEXT,
    orientacoes      TEXT,
    criado_por       UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_em         TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
    CONSTRAINT uq_evolucoes_agendamento UNIQUE (agendamento_id),
    CONSTRAINT chk_evolucoes_textos CHECK (
        char_length(COALESCE(servico_nome, '')) <= 120
        AND char_length(COALESCE(procedimento, '')) <= 2000
        AND char_length(COALESCE(intercorrencias, '')) <= 2000
        AND char_length(COALESCE(orientacoes, '')) <= 2000
        AND cardinality(areas) <= 30
        AND jsonb_typeof(parametros) = 'array'
        AND jsonb_array_length(parametros) <= 30
    )
);
CREATE INDEX IF NOT EXISTS idx_evolucoes_cliente
    ON public.evolucoes (clinica_id, cliente_id, data_atendimento DESC);

CREATE TABLE IF NOT EXISTS public.evolucao_produtos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evolucao_id UUID NOT NULL REFERENCES public.evolucoes(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    ordem       INT NOT NULL DEFAULT 0,
    produto     TEXT NOT NULL CHECK (char_length(btrim(produto)) BETWEEN 1 AND 120),
    lote        TEXT CHECK (lote IS NULL OR char_length(lote) BETWEEN 1 AND 60),
    validade    DATE,
    quantidade  NUMERIC(10,2) CHECK (quantidade IS NULL OR (quantidade > 0 AND quantidade <= 99999)),
    unidade     TEXT CHECK (unidade IS NULL OR unidade IN ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade'))
);
CREATE INDEX IF NOT EXISTS idx_evolucao_produtos_evolucao
    ON public.evolucao_produtos (evolucao_id, ordem);
CREATE INDEX IF NOT EXISTS idx_evolucao_produtos_lote
    ON public.evolucao_produtos (clinica_id, upper(lote) text_pattern_ops) WHERE lote IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.evolucao_adendos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evolucao_id UUID NOT NULL REFERENCES public.evolucoes(id) ON DELETE CASCADE,
    clinica_id  UUID NOT NULL REFERENCES public.clinicas(id) ON DELETE CASCADE,
    autor_id    UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    texto       TEXT NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 2000),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evolucao_adendos_evolucao
    ON public.evolucao_adendos (evolucao_id, criado_em);

-- ── 2. Quem lê e quem escreve ───────────────────────────────────────────────
-- Leitura: a equipe da clínica e o super admin. A cliente lê pela função
-- minhas_evolucoes (sem os parâmetros do aparelho). Escrita: só pelas funções.
ALTER TABLE public.evolucoes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evolucao_produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evolucao_adendos  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.evolucoes, public.evolucao_produtos, public.evolucao_adendos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.evolucoes, public.evolucao_produtos, public.evolucao_adendos TO authenticated;

DROP POLICY IF EXISTS "Evolucoes: ver" ON public.evolucoes;
CREATE POLICY "Evolucoes: ver" ON public.evolucoes
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "EvolucaoProdutos: ver" ON public.evolucao_produtos;
CREATE POLICY "EvolucaoProdutos: ver" ON public.evolucao_produtos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "EvolucaoAdendos: ver" ON public.evolucao_adendos;
CREATE POLICY "EvolucaoAdendos: ver" ON public.evolucao_adendos
    FOR SELECT TO authenticated
    USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());

-- ── 3. Trava de 24 h (vale até para as funções do banco) ────────────────────
-- Depois de fecha_em, a evolução não muda. A exceção são as chaves que o
-- próprio banco zera quando o agendamento, o serviço ou a pessoa somem
-- (ON DELETE SET NULL). Identidade, criação e prazo nunca mudam.
CREATE OR REPLACE FUNCTION public.trg_evolucoes_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.clinica_id <> OLD.clinica_id OR NEW.cliente_id <> OLD.cliente_id
       OR NEW.criado_em <> OLD.criado_em OR NEW.fecha_em <> OLD.fecha_em
       OR NEW.data_atendimento <> OLD.data_atendimento
       OR NEW.criado_por IS DISTINCT FROM OLD.criado_por AND NEW.criado_por IS NOT NULL
       OR NEW.agendamento_id IS DISTINCT FROM OLD.agendamento_id AND NEW.agendamento_id IS NOT NULL
       OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id AND NEW.profissional_id IS NOT NULL
       OR NEW.servico_id IS DISTINCT FROM OLD.servico_id AND NEW.servico_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.fecha_em <= now() AND (
           NEW.servico_nome    IS DISTINCT FROM OLD.servico_nome
        OR NEW.procedimento    IS DISTINCT FROM OLD.procedimento
        OR NEW.areas           IS DISTINCT FROM OLD.areas
        OR NEW.parametros      IS DISTINCT FROM OLD.parametros
        OR NEW.intercorrencias IS DISTINCT FROM OLD.intercorrencias
        OR NEW.orientacoes     IS DISTINCT FROM OLD.orientacoes
        OR NEW.atualizado_em   IS DISTINCT FROM OLD.atualizado_em) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucoes_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucoes_trava ON public.evolucoes;
CREATE TRIGGER trg_evolucoes_trava
    BEFORE UPDATE ON public.evolucoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucoes_trava();

-- Produto de evolução travada não entra, não muda e não sai. A exclusão em
-- cascata (cliente, clínica ou a própria evolução excluídas) passa: ela vem
-- de dentro do gatilho de chave estrangeira, com pg_trigger_depth() > 1.
CREATE OR REPLACE FUNCTION public.trg_evolucao_produtos_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_evolucao UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.evolucao_id ELSE OLD.evolucao_id END;
    v_fecha    TIMESTAMPTZ;
BEGIN
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    SELECT e.fecha_em INTO v_fecha FROM public.evolucoes e WHERE e.id = v_evolucao;
    IF FOUND AND v_fecha <= now() THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.evolucao_id <> OLD.evolucao_id OR NEW.clinica_id <> OLD.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucao_produtos_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucao_produtos_trava ON public.evolucao_produtos;
CREATE TRIGGER trg_evolucao_produtos_trava
    BEFORE INSERT OR UPDATE OR DELETE ON public.evolucao_produtos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucao_produtos_trava();

-- O adendo nunca muda (só a chave do autor, zerada pelo banco).
CREATE OR REPLACE FUNCTION public.trg_evolucao_adendos_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.evolucao_id <> OLD.evolucao_id OR NEW.clinica_id <> OLD.clinica_id
       OR NEW.texto <> OLD.texto OR NEW.criado_em <> OLD.criado_em
       OR (NEW.autor_id IS DISTINCT FROM OLD.autor_id AND NEW.autor_id IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucao_adendos_trava() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucao_adendos_trava ON public.evolucao_adendos;
CREATE TRIGGER trg_evolucao_adendos_trava
    BEFORE UPDATE ON public.evolucao_adendos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evolucao_adendos_trava();

-- ── 4. Log de acesso ────────────────────────────────────────────────────────
ALTER TABLE public.auditoria_acesso DROP CONSTRAINT IF EXISTS auditoria_acesso_recurso_check;
ALTER TABLE public.auditoria_acesso ADD CONSTRAINT auditoria_acesso_recurso_check
    CHECK (recurso IN ('ficha', 'termo', 'fotos', 'evolucao'));
ALTER TABLE public.auditoria_acesso DROP CONSTRAINT IF EXISTS auditoria_acesso_acao_check;
ALTER TABLE public.auditoria_acesso ADD CONSTRAINT auditoria_acesso_acao_check
    CHECK (acao IN ('ver', 'criar', 'editar', 'excluir', 'adendo'));

CREATE OR REPLACE FUNCTION public.trg_auditoria_prontuario()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_recurso TEXT;
    v_acao    TEXT;
    v_linha   RECORD;
BEGIN
    v_recurso := CASE TG_TABLE_NAME
        WHEN 'fichas_anamnese'  THEN 'ficha'
        WHEN 'termos_assinados' THEN 'termo'
        WHEN 'fotos_sessoes'    THEN 'fotos'
        WHEN 'evolucoes'        THEN 'evolucao'
    END;
    v_acao := CASE TG_OP WHEN 'INSERT' THEN 'criar' WHEN 'UPDATE' THEN 'editar' ELSE 'excluir' END;
    IF TG_OP = 'DELETE' THEN v_linha := OLD; ELSE v_linha := NEW; END IF;
    PERFORM public.auditoria_acesso_gravar(v_linha.clinica_id, v_linha.cliente_id, v_recurso, v_linha.id, v_acao);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_auditoria_prontuario() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_evolucoes_auditoria ON public.evolucoes;
CREATE TRIGGER trg_evolucoes_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON public.evolucoes
    FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria_prontuario();

CREATE OR REPLACE FUNCTION public.registrar_acesso_prontuario(p_recurso TEXT, p_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r RECORD;
BEGIN
    IF p_recurso NOT IN ('ficha', 'termo', 'fotos', 'evolucao') THEN
        RAISE EXCEPTION '%', public.msg('prontuario.recurso_invalido', p_recurso) USING ERRCODE = '22023';
    END IF;
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN;
    END IF;
    IF cardinality(p_ids) > 200 THEN
        RAISE EXCEPTION '%', public.msg('prontuario.ids_demais') USING ERRCODE = '22023';
    END IF;

    FOR r IN EXECUTE format(
        'SELECT DISTINCT id, clinica_id, cliente_id FROM public.%I WHERE id = ANY($1)',
        CASE p_recurso WHEN 'ficha'    THEN 'fichas_anamnese'
                       WHEN 'termo'    THEN 'termos_assinados'
                       WHEN 'evolucao' THEN 'evolucoes'
                       ELSE 'fotos_sessoes' END)
        USING p_ids
    LOOP
        IF public.is_clinic_member(r.clinica_id) OR public.is_super_admin() THEN
            PERFORM public.auditoria_acesso_gravar(r.clinica_id, r.cliente_id, p_recurso, r.id, 'ver');
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_acesso_prontuario(TEXT, UUID[]) TO authenticated;

-- ── 5. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('evolucao.sem_permissao', 'Só a profissional do atendimento ou o administrador da clínica registra a evolução.'),
    ('evolucao.agendamento_invalido', 'A evolução só é registrada em atendimento que já começou e não foi cancelado nem marcado como falta.'),
    ('evolucao.invalida', 'Confira a evolução: textos de até 2.000 letras, até 30 áreas e 30 parâmetros, e até 20 produtos com nome, lote de até 60 letras, validade, quantidade e unidade válidas.'),
    ('evolucao.fechada', 'Esta evolução já fechou (24 horas depois de criada). Para corrigir, adicione um adendo.'),
    ('evolucao.nao_encontrada', 'Evolução não encontrada.'),
    ('evolucao.adendo_invalido', 'Escreva o adendo (até 2.000 letras).'),
    ('evolucao.adendo_cedo', 'A evolução ainda pode ser editada. O adendo fica disponível depois que ela fechar.'),
    ('evolucao.so_admin', 'Só o administrador da clínica busca por lote.'),
    ('evolucao.lote_curto', 'Digite pelo menos 3 letras ou números do lote.'),
    ('prontuario.recurso_invalido', 'Recurso inválido: %'),
    ('prontuario.ids_demais', 'Ids demais (máximo 200).')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 6. Funções ──────────────────────────────────────────────────────────────
-- Texto opcional: espaços nas pontas saem; vazio vira nulo.
CREATE OR REPLACE FUNCTION public.fn_texto_ou_nulo(p TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT NULLIF(btrim(COALESCE(p, '')), '') $$;
REVOKE ALL ON FUNCTION public.fn_texto_ou_nulo(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_texto_ou_nulo(TEXT) TO authenticated, service_role;

-- Cria ou atualiza a evolução do agendamento. Produtos e parâmetros chegam
-- como listas JSON:
--   p_parametros: [{"nome": "Fluência", "valor": "18 J/cm²"}, ...]
--   p_produtos:   [{"produto": "...", "lote": "...", "validade": "2027-08-31",
--                   "quantidade": 24, "unidade": "U"}, ...]
-- A lista de produtos substitui a anterior. Devolve o id da evolução.
CREATE OR REPLACE FUNCTION public.salvar_evolucao(
    p_agendamento     UUID,
    p_procedimento    TEXT DEFAULT NULL,
    p_areas           TEXT[] DEFAULT '{}',
    p_parametros      JSONB DEFAULT '[]'::jsonb,
    p_intercorrencias TEXT DEFAULT NULL,
    p_orientacoes     TEXT DEFAULT NULL,
    p_produtos        JSONB DEFAULT '[]'::jsonb
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag       public.agendamentos;
    v_ev       public.evolucoes;
    v_areas    TEXT[];
    v_params   JSONB;
    v_id       UUID;
    v_item     JSONB;
    v_ordem    INT := 0;
    v_validade DATE;
    v_qtd      NUMERIC;
    v_tz       CONSTANT TEXT := 'America/Sao_Paulo';
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ag.clinica_id)
            OR (auth.uid() = v_ag.profissional_id AND public.is_clinic_member(v_ag.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ag.status IN ('cancelado', 'ausente', 'no_show')
       OR (v_ag.data_hora AT TIME ZONE v_tz)::date > (now() AT TIME ZONE v_tz)::date THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'check_violation';
    END IF;

    -- Áreas: sem vazias nem repetidas, até 60 letras cada.
    SELECT COALESCE(array_agg(a ORDER BY primeira), '{}') INTO v_areas
      FROM (SELECT btrim(x) AS a, min(o) AS primeira
              FROM unnest(COALESCE(p_areas, '{}')) WITH ORDINALITY AS t(x, o)
             WHERE btrim(COALESCE(x, '')) <> ''
             GROUP BY btrim(x)) s;
    IF cardinality(v_areas) > 30 OR EXISTS (SELECT 1 FROM unnest(v_areas) a WHERE char_length(a) > 60) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Parâmetros: lista de {nome, valor}; linhas sem nome saem.
    IF p_parametros IS NULL THEN p_parametros := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_parametros) <> 'array' OR jsonb_array_length(p_parametros) > 30 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    v_params := '[]'::jsonb;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_parametros) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(COALESCE(v_item->'nome', '""')) <> 'string'
           OR jsonb_typeof(COALESCE(v_item->'valor', '""')) <> 'string'
           OR char_length(btrim(COALESCE(v_item->>'nome', ''))) > 60
           OR char_length(btrim(COALESCE(v_item->>'valor', ''))) > 120 THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        IF btrim(COALESCE(v_item->>'nome', '')) <> '' THEN
            v_params := v_params || jsonb_build_array(jsonb_build_object(
                'nome', btrim(v_item->>'nome'), 'valor', btrim(COALESCE(v_item->>'valor', ''))));
        END IF;
    END LOOP;

    IF char_length(COALESCE(p_procedimento, '')) > 2000
       OR char_length(COALESCE(p_intercorrencias, '')) > 2000
       OR char_length(COALESCE(p_orientacoes, '')) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    IF p_produtos IS NULL THEN p_produtos := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_produtos) <> 'array' OR jsonb_array_length(p_produtos) > 20 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Cria ou atualiza (a trava de 24 h está no gatilho; aqui só a mensagem).
    SELECT * INTO v_ev FROM public.evolucoes WHERE agendamento_id = p_agendamento FOR UPDATE;
    IF FOUND THEN
        IF v_ev.fecha_em <= now() THEN
            RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.evolucoes SET
            procedimento    = public.fn_texto_ou_nulo(p_procedimento),
            areas           = v_areas,
            parametros      = v_params,
            intercorrencias = public.fn_texto_ou_nulo(p_intercorrencias),
            orientacoes     = public.fn_texto_ou_nulo(p_orientacoes),
            atualizado_em   = now()
         WHERE id = v_ev.id;
        v_id := v_ev.id;
        DELETE FROM public.evolucao_produtos WHERE evolucao_id = v_id;
    ELSE
        INSERT INTO public.evolucoes (
            clinica_id, cliente_id, profissional_id, agendamento_id, servico_id, servico_nome,
            data_atendimento, procedimento, areas, parametros, intercorrencias, orientacoes, criado_por
        ) VALUES (
            v_ag.clinica_id, v_ag.cliente_id, v_ag.profissional_id, v_ag.id, v_ag.servico_id,
            (SELECT left(s.nome, 120) FROM public.servicos s WHERE s.id = v_ag.servico_id),
            v_ag.data_hora, public.fn_texto_ou_nulo(p_procedimento), v_areas, v_params,
            public.fn_texto_ou_nulo(p_intercorrencias), public.fn_texto_ou_nulo(p_orientacoes), auth.uid()
        ) RETURNING id INTO v_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_produtos) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR btrim(COALESCE(v_item->>'produto', '')) = ''
           OR char_length(btrim(v_item->>'produto')) > 120
           OR char_length(btrim(COALESCE(v_item->>'lote', ''))) > 60
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_validade := NULLIF(btrim(COALESCE(v_item->>'validade', '')), '')::date;
            v_qtd := NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END;
        IF v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, ordem, produto, lote, validade, quantidade, unidade)
        VALUES (v_id, v_ag.clinica_id, v_ordem, btrim(v_item->>'produto'),
                public.fn_texto_ou_nulo(v_item->>'lote'), v_validade, round(v_qtd, 2),
                public.fn_texto_ou_nulo(v_item->>'unidade'));
        v_ordem := v_ordem + 1;
    END LOOP;

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB) TO authenticated, service_role;

-- Adendo: correção de evolução já fechada. Mesmas pessoas que editam:
-- a profissional do atendimento ou o admin. Devolve o id do adendo.
CREATE OR REPLACE FUNCTION public.adicionar_adendo_evolucao(p_evolucao UUID, p_texto TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ev public.evolucoes;
    v_id UUID;
BEGIN
    SELECT * INTO v_ev FROM public.evolucoes WHERE id = p_evolucao;
    IF NOT FOUND OR NOT (public.is_clinic_member(v_ev.clinica_id) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.nao_encontrada') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ev.clinica_id)
            OR (auth.uid() = v_ev.profissional_id AND public.is_clinic_member(v_ev.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ev.fecha_em > now() THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_cedo') USING ERRCODE = 'check_violation';
    END IF;
    IF public.fn_texto_ou_nulo(p_texto) IS NULL OR char_length(btrim(p_texto)) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.adendo_invalido') USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.evolucao_adendos (evolucao_id, clinica_id, autor_id, texto)
    VALUES (v_ev.id, v_ev.clinica_id, auth.uid(), btrim(p_texto))
    RETURNING id INTO v_id;
    PERFORM public.auditoria_acesso_gravar(v_ev.clinica_id, v_ev.cliente_id, 'evolucao', v_ev.id, 'adendo');
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.adicionar_adendo_evolucao(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adicionar_adendo_evolucao(UUID, TEXT) TO authenticated, service_role;

-- A cliente lê as próprias evoluções (só leitura, sem os parâmetros do
-- aparelho), com produtos e adendos. p_clinica filtra por uma clínica.
CREATE OR REPLACE FUNCTION public.minhas_evolucoes(p_clinica UUID DEFAULT NULL)
RETURNS TABLE (
    id                UUID,
    clinica_id        UUID,
    clinica_nome      TEXT,
    agendamento_id    UUID,
    data_atendimento  TIMESTAMPTZ,
    profissional_nome TEXT,
    servico_nome      TEXT,
    procedimento      TEXT,
    areas             TEXT[],
    intercorrencias   TEXT,
    orientacoes       TEXT,
    produtos          JSONB,
    adendos           JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT e.id, e.clinica_id, c.nome_comercial, e.agendamento_id, e.data_atendimento, pr.nome_completo,
           e.servico_nome, e.procedimento, e.areas, e.intercorrencias, e.orientacoes,
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
                        'produto', p.produto, 'lote', p.lote, 'validade', p.validade,
                        'quantidade', p.quantidade, 'unidade', p.unidade) ORDER BY p.ordem)
                       FROM public.evolucao_produtos p WHERE p.evolucao_id = e.id), '[]'::jsonb),
           COALESCE((SELECT jsonb_agg(jsonb_build_object('texto', a.texto, 'criado_em', a.criado_em)
                                      ORDER BY a.criado_em)
                       FROM public.evolucao_adendos a WHERE a.evolucao_id = e.id), '[]'::jsonb)
      FROM public.evolucoes e
      JOIN public.clinicas c ON c.id = e.clinica_id
      LEFT JOIN public.perfis pr ON pr.id = e.profissional_id
     WHERE auth.uid() IS NOT NULL
       AND e.cliente_id = auth.uid()
       AND (p_clinica IS NULL OR e.clinica_id = p_clinica)
     ORDER BY e.data_atendimento DESC
     LIMIT 500;
$$;
REVOKE ALL ON FUNCTION public.minhas_evolucoes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minhas_evolucoes(UUID) TO authenticated, service_role;

-- Busca por lote (recall): quem recebeu, quando, quem aplicou e quanto.
-- Só o admin. O lote é comparado sem diferença de maiúsculas, pelo começo
-- (mínimo 3 letras). Cada evolução encontrada entra no log como 'ver'.
CREATE OR REPLACE FUNCTION public.buscar_lote(p_clinica UUID, p_lote TEXT)
RETURNS TABLE (
    evolucao_id       UUID,
    cliente_id        UUID,
    cliente_nome      TEXT,
    data_atendimento  TIMESTAMPTZ,
    profissional_nome TEXT,
    produto           TEXT,
    lote              TEXT,
    validade          DATE,
    quantidade        NUMERIC,
    unidade           TEXT
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_lote TEXT := upper(btrim(COALESCE(p_lote, '')));
    r      RECORD;
BEGIN
    IF NOT (public.is_clinic_admin(p_clinica) OR public.is_super_admin()) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.so_admin') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF char_length(v_lote) < 3 OR char_length(v_lote) > 60 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.lote_curto') USING ERRCODE = 'check_violation';
    END IF;
    v_lote := replace(replace(replace(v_lote, '\', '\\'), '%', '\%'), '_', '\_');

    FOR r IN
        SELECT e.id AS ev, e.cliente_id AS cli, cl.nome_completo AS cli_nome, e.data_atendimento AS dt,
               pr.nome_completo AS prof_nome, p.produto AS prod, p.lote AS lt, p.validade AS val,
               p.quantidade AS qtd, p.unidade AS un
          FROM public.evolucao_produtos p
          JOIN public.evolucoes e ON e.id = p.evolucao_id
          LEFT JOIN public.perfis cl ON cl.id = e.cliente_id
          LEFT JOIN public.perfis pr ON pr.id = e.profissional_id
         WHERE p.clinica_id = p_clinica
           AND p.lote IS NOT NULL
           AND upper(p.lote) LIKE v_lote || '%'
         ORDER BY e.data_atendimento DESC, p.ordem
         LIMIT 500
    LOOP
        PERFORM public.auditoria_acesso_gravar(p_clinica, r.cli, 'evolucao', r.ev, 'ver');
        evolucao_id := r.ev; cliente_id := r.cli; cliente_nome := r.cli_nome; data_atendimento := r.dt;
        profissional_nome := r.prof_nome; produto := r.prod; lote := r.lt; validade := r.val;
        quantidade := r.qtd; unidade := r.un;
        RETURN NEXT;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.buscar_lote(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_lote(UUID, TEXT) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261230000000_evolucao_mapa.sql
-- ============================================================================
-- ============================================================================
-- Etapa 6, item 11.3, PR D: mapa de aplicação na evolução
-- ----------------------------------------------------------------------------
-- A profissional marca no desenho (rosto de frente, corpo de frente ou de
-- costas) onde aplicou cada produto e quanto. Os pontos ficam na própria
-- evolução (coluna mapa), gravados pela salvar_evolucao: valem a mesma trava de
-- 24 h, as mesmas permissões e o mesmo log de acesso.
--
-- Cada ponto: {vista, x, y, produto, quantidade, unidade}. x e y em % do
-- desenho (0 a 100). O produto tem de ser um dos produtos da evolução.
-- A cliente não vê o mapa (minhas_evolucoes não muda).
-- ============================================================================

ALTER TABLE public.evolucoes
    ADD COLUMN IF NOT EXISTS mapa JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.evolucoes DROP CONSTRAINT IF EXISTS evolucoes_mapa_lista;
ALTER TABLE public.evolucoes
    ADD CONSTRAINT evolucoes_mapa_lista CHECK (jsonb_typeof(mapa) = 'array' AND jsonb_array_length(mapa) <= 200);

-- A trava de 24 h lista coluna por coluna o que congela: o mapa entra nela.
CREATE OR REPLACE FUNCTION public.trg_evolucoes_trava()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.clinica_id <> OLD.clinica_id OR NEW.cliente_id <> OLD.cliente_id
       OR NEW.criado_em <> OLD.criado_em OR NEW.fecha_em <> OLD.fecha_em
       OR NEW.data_atendimento <> OLD.data_atendimento
       OR NEW.criado_por IS DISTINCT FROM OLD.criado_por AND NEW.criado_por IS NOT NULL
       OR NEW.agendamento_id IS DISTINCT FROM OLD.agendamento_id AND NEW.agendamento_id IS NOT NULL
       OR NEW.profissional_id IS DISTINCT FROM OLD.profissional_id AND NEW.profissional_id IS NOT NULL
       OR NEW.servico_id IS DISTINCT FROM OLD.servico_id AND NEW.servico_id IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.fecha_em <= now() AND (
           NEW.servico_nome    IS DISTINCT FROM OLD.servico_nome
        OR NEW.procedimento    IS DISTINCT FROM OLD.procedimento
        OR NEW.areas           IS DISTINCT FROM OLD.areas
        OR NEW.parametros      IS DISTINCT FROM OLD.parametros
        OR NEW.intercorrencias IS DISTINCT FROM OLD.intercorrencias
        OR NEW.orientacoes     IS DISTINCT FROM OLD.orientacoes
        OR NEW.mapa            IS DISTINCT FROM OLD.mapa
        OR NEW.atualizado_em   IS DISTINCT FROM OLD.atualizado_em) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_evolucoes_trava() FROM PUBLIC, anon, authenticated;

INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('evolucao.mapa_invalido', 'Confira o mapa de aplicação: até 200 pontos, cada um num dos desenhos, com um dos produtos da evolução e quantidade e unidade válidas.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- A assinatura muda (p_mapa no fim): a de 7 parâmetros sai, senão a chamada
-- antiga ficaria ambígua entre as duas.
DROP FUNCTION IF EXISTS public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.salvar_evolucao(
    p_agendamento     UUID,
    p_procedimento    TEXT DEFAULT NULL,
    p_areas           TEXT[] DEFAULT '{}',
    p_parametros      JSONB DEFAULT '[]'::jsonb,
    p_intercorrencias TEXT DEFAULT NULL,
    p_orientacoes     TEXT DEFAULT NULL,
    p_produtos        JSONB DEFAULT '[]'::jsonb,
    p_mapa            JSONB DEFAULT '[]'::jsonb
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ag       public.agendamentos;
    v_ev       public.evolucoes;
    v_areas    TEXT[];
    v_params   JSONB;
    v_mapa     JSONB;
    v_nomes    TEXT[];
    v_id       UUID;
    v_item     JSONB;
    v_ordem    INT := 0;
    v_validade DATE;
    v_qtd      NUMERIC;
    v_x        NUMERIC;
    v_y        NUMERIC;
    v_tz       CONSTANT TEXT := 'America/Sao_Paulo';
BEGIN
    SELECT * INTO v_ag FROM public.agendamentos WHERE id = p_agendamento;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT (public.is_clinic_admin(v_ag.clinica_id)
            OR (auth.uid() = v_ag.profissional_id AND public.is_clinic_member(v_ag.clinica_id))) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_ag.status IN ('cancelado', 'ausente', 'no_show')
       OR (v_ag.data_hora AT TIME ZONE v_tz)::date > (now() AT TIME ZONE v_tz)::date THEN
        RAISE EXCEPTION '%', public.msg('evolucao.agendamento_invalido') USING ERRCODE = 'check_violation';
    END IF;

    -- Áreas: sem vazias nem repetidas, até 60 letras cada.
    SELECT COALESCE(array_agg(a ORDER BY primeira), '{}') INTO v_areas
      FROM (SELECT btrim(x) AS a, min(o) AS primeira
              FROM unnest(COALESCE(p_areas, '{}')) WITH ORDINALITY AS t(x, o)
             WHERE btrim(COALESCE(x, '')) <> ''
             GROUP BY btrim(x)) s;
    IF cardinality(v_areas) > 30 OR EXISTS (SELECT 1 FROM unnest(v_areas) a WHERE char_length(a) > 60) THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Parâmetros: lista de {nome, valor}; linhas sem nome saem.
    IF p_parametros IS NULL THEN p_parametros := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_parametros) <> 'array' OR jsonb_array_length(p_parametros) > 30 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;
    v_params := '[]'::jsonb;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_parametros) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(COALESCE(v_item->'nome', '""')) <> 'string'
           OR jsonb_typeof(COALESCE(v_item->'valor', '""')) <> 'string'
           OR char_length(btrim(COALESCE(v_item->>'nome', ''))) > 60
           OR char_length(btrim(COALESCE(v_item->>'valor', ''))) > 120 THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        IF btrim(COALESCE(v_item->>'nome', '')) <> '' THEN
            v_params := v_params || jsonb_build_array(jsonb_build_object(
                'nome', btrim(v_item->>'nome'), 'valor', btrim(COALESCE(v_item->>'valor', ''))));
        END IF;
    END LOOP;

    IF char_length(COALESCE(p_procedimento, '')) > 2000
       OR char_length(COALESCE(p_intercorrencias, '')) > 2000
       OR char_length(COALESCE(p_orientacoes, '')) > 2000 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    IF p_produtos IS NULL THEN p_produtos := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_produtos) <> 'array' OR jsonb_array_length(p_produtos) > 20 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
    END IF;

    -- Mapa: até 200 pontos; cada um num desenho, com um produto desta evolução.
    IF p_mapa IS NULL THEN p_mapa := '[]'::jsonb; END IF;
    IF jsonb_typeof(p_mapa) <> 'array' OR jsonb_array_length(p_mapa) > 200 THEN
        RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
    END IF;
    SELECT COALESCE(array_agg(btrim(e->>'produto')), '{}') INTO v_nomes
      FROM jsonb_array_elements(p_produtos) e
     WHERE jsonb_typeof(e) = 'object';
    v_mapa := '[]'::jsonb;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_mapa) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR COALESCE(v_item->>'vista', '') NOT IN ('rosto', 'corpo_frente', 'corpo_costas')
           OR jsonb_typeof(v_item->'x') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'y') IS DISTINCT FROM 'number'
           OR jsonb_typeof(COALESCE(v_item->'produto', 'null')) <> 'string'
           OR NOT (btrim(v_item->>'produto') = ANY (v_nomes))
           OR jsonb_typeof(COALESCE(v_item->'quantidade', 'null')) NOT IN ('number', 'null')
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_x := (v_item->>'x')::numeric;
        v_y := (v_item->>'y')::numeric;
        v_qtd := (v_item->>'quantidade')::numeric;
        IF v_x < 0 OR v_x > 100 OR v_y < 0 OR v_y > 100
           OR (v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999)) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.mapa_invalido') USING ERRCODE = 'check_violation';
        END IF;
        v_mapa := v_mapa || jsonb_build_array(jsonb_build_object(
            'vista', v_item->>'vista',
            'x', round(v_x, 1),
            'y', round(v_y, 1),
            'produto', btrim(v_item->>'produto'),
            'quantidade', round(v_qtd, 2),
            'unidade', public.fn_texto_ou_nulo(v_item->>'unidade')));
    END LOOP;

    -- Cria ou atualiza (a trava de 24 h está no gatilho; aqui só a mensagem).
    SELECT * INTO v_ev FROM public.evolucoes WHERE agendamento_id = p_agendamento FOR UPDATE;
    IF FOUND THEN
        IF v_ev.fecha_em <= now() THEN
            RAISE EXCEPTION '%', public.msg('evolucao.fechada') USING ERRCODE = 'check_violation';
        END IF;
        UPDATE public.evolucoes SET
            procedimento    = public.fn_texto_ou_nulo(p_procedimento),
            areas           = v_areas,
            parametros      = v_params,
            intercorrencias = public.fn_texto_ou_nulo(p_intercorrencias),
            orientacoes     = public.fn_texto_ou_nulo(p_orientacoes),
            mapa            = v_mapa,
            atualizado_em   = now()
         WHERE id = v_ev.id;
        v_id := v_ev.id;
        DELETE FROM public.evolucao_produtos WHERE evolucao_id = v_id;
    ELSE
        INSERT INTO public.evolucoes (
            clinica_id, cliente_id, profissional_id, agendamento_id, servico_id, servico_nome,
            data_atendimento, procedimento, areas, parametros, intercorrencias, orientacoes, mapa, criado_por
        ) VALUES (
            v_ag.clinica_id, v_ag.cliente_id, v_ag.profissional_id, v_ag.id, v_ag.servico_id,
            (SELECT left(s.nome, 120) FROM public.servicos s WHERE s.id = v_ag.servico_id),
            v_ag.data_hora, public.fn_texto_ou_nulo(p_procedimento), v_areas, v_params,
            public.fn_texto_ou_nulo(p_intercorrencias), public.fn_texto_ou_nulo(p_orientacoes), v_mapa, auth.uid()
        ) RETURNING id INTO v_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_produtos) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR btrim(COALESCE(v_item->>'produto', '')) = ''
           OR char_length(btrim(v_item->>'produto')) > 120
           OR char_length(btrim(COALESCE(v_item->>'lote', ''))) > 60
           OR (public.fn_texto_ou_nulo(v_item->>'unidade') IS NOT NULL AND btrim(v_item->>'unidade') NOT IN
               ('U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade')) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        BEGIN
            v_validade := NULLIF(btrim(COALESCE(v_item->>'validade', '')), '')::date;
            v_qtd := NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END;
        IF v_qtd IS NOT NULL AND (v_qtd <= 0 OR v_qtd > 99999) THEN
            RAISE EXCEPTION '%', public.msg('evolucao.invalida') USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.evolucao_produtos (evolucao_id, clinica_id, ordem, produto, lote, validade, quantidade, unidade)
        VALUES (v_id, v_ag.clinica_id, v_ordem, btrim(v_item->>'produto'),
                public.fn_texto_ou_nulo(v_item->>'lote'), v_validade, round(v_qtd, 2),
                public.fn_texto_ou_nulo(v_item->>'unidade'));
        v_ordem := v_ordem + 1;
    END LOOP;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_evolucao(UUID, TEXT, TEXT[], JSONB, TEXT, TEXT, JSONB, JSONB) TO authenticated, service_role;

-- ============================================================================
-- >>> 20261231000000_orcamentos.sql
-- ============================================================================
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

-- ============================================================================
-- >>> 20270101000000_orcamento_entrega.sql
-- ============================================================================
-- ============================================================================
-- Etapa 6, item 11.2, PR B: entrega dos produtos do orçamento aprovado.
--
-- Os produtos do orçamento aprovado ficam "a entregar". Quando a cliente leva
-- o produto, a equipe toca em Entregar: a venda entra no caixa aberto pelo
-- valor do orçamento (o item já com a parte dele no desconto), baixa o
-- estoque e conta a comissão da responsável, como qualquer venda.
--
-- Regras:
--   * entrega quem tem a permissão "vender_produtos" (o admin sempre);
--   * só o produto de um orçamento aprovado, uma vez só, com o caixa aberto e
--     estoque para a quantidade toda;
--   * o valor é o do orçamento, nunca o da tela nem o do catálogo de hoje;
--   * a entrega não muda o conteúdo do orçamento: a trava dos itens passa a
--     aceitar só a gravação da entrega (e nunca desfaz uma entrega).
--
-- Teste: supabase/tests/orcamento_entrega.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.orcamento_itens
    ADD COLUMN IF NOT EXISTS entregue_em  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS entregue_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS venda_id     UUID REFERENCES public.vendas_produtos(id) ON DELETE SET NULL;

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orcamento.entrega_sem_permissao', 'Você não tem permissão para vender produtos nesta clínica.'),
    ('orcamento.entrega_indisponivel', 'Só se entrega o produto de um orçamento aprovado.'),
    ('orcamento.ja_entregue', 'Este produto já foi entregue.'),
    ('orcamento.produto_removido', 'Este produto não está mais no cadastro da clínica.'),
    ('orcamento.caixa_fechado', 'Abra o caixa antes de entregar o produto.'),
    ('orcamento.sem_estoque', 'Não há estoque de "%" para a entrega.'),
    ('orcamento.forma_invalida', 'Escolha a forma de pagamento.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Trava dos itens (a do PR A, mais a entrega) ──────────────────────────
-- Itens só entram, mudam e saem no rascunho. A exclusão em cascata (cliente,
-- clínica) passa: vem do gatilho da chave estrangeira (pg_trigger_depth() > 1).
-- A chave zerada pelo banco (serviço, pacote ou produto apagado) também passa.
-- Novo: com o conteúdo igual, só a entrega muda (e uma entrega não se desfaz).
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
       AND NEW.entregue_em IS NOT DISTINCT FROM OLD.entregue_em
       AND (NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id OR NEW.servico_id IS NULL)
       AND (NEW.pacote_id  IS NOT DISTINCT FROM OLD.pacote_id  OR NEW.pacote_id  IS NULL)
       AND (NEW.produto_id IS NOT DISTINCT FROM OLD.produto_id OR NEW.produto_id IS NULL) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.id = OLD.id AND NEW.orcamento_id = OLD.orcamento_id AND NEW.clinica_id = OLD.clinica_id
       AND NEW.ordem = OLD.ordem AND NEW.tipo = OLD.tipo AND NEW.nome = OLD.nome
       AND NEW.quantidade = OLD.quantidade AND NEW.valor_unitario = OLD.valor_unitario
       AND NEW.valor_bruto = OLD.valor_bruto AND NEW.valor_final = OLD.valor_final
       AND NEW.servicos = OLD.servicos
       AND NEW.servico_id IS NOT DISTINCT FROM OLD.servico_id
       AND NEW.pacote_id  IS NOT DISTINCT FROM OLD.pacote_id
       AND NEW.produto_id IS NOT DISTINCT FROM OLD.produto_id THEN
        -- Só a entrega mudou: do produto, uma vez, com o orçamento aprovado.
        IF NEW.entregue_em IS NOT DISTINCT FROM OLD.entregue_em
           AND (NEW.entregue_por IS NOT DISTINCT FROM OLD.entregue_por OR NEW.entregue_por IS NULL)
           AND (NEW.venda_id IS NOT DISTINCT FROM OLD.venda_id OR NEW.venda_id IS NULL) THEN
            RETURN NEW;
        END IF;
        SELECT o.status INTO v_status FROM public.orcamentos o WHERE o.id = v_orc;
        IF OLD.entregue_em IS NULL AND NEW.entregue_em IS NOT NULL
           AND NEW.tipo = 'produto' AND v_status = 'aprovado' THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    SELECT o.status INTO v_status FROM public.orcamentos o WHERE o.id = v_orc;
    IF NOT FOUND OR v_status <> 'rascunho' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.orcamento_id <> OLD.orcamento_id OR NEW.clinica_id <> OLD.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    -- No rascunho, a entrega não existe.
    IF TG_OP <> 'DELETE' AND (NEW.entregue_em IS NOT NULL OR NEW.venda_id IS NOT NULL OR NEW.entregue_por IS NOT NULL) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.alterado') USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_orcamento_itens_trava() FROM PUBLIC, anon, authenticated;

-- ── 4. Entregar ─────────────────────────────────────────────────────────────
-- Lança a venda do produto no caixa aberto, pelo valor do orçamento, e marca
-- o item como entregue. p_forma: dinheiro, pix, cartao_credito, cartao_debito
-- ou transferencia; no crédito, p_parcelas de 1 a 12. Devolve o id da venda.
CREATE OR REPLACE FUNCTION public.entregar_produto_orcamento(
    p_item     UUID,
    p_forma    TEXT,
    p_parcelas INT DEFAULT 1
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item    public.orcamento_itens;
    v_orc     public.orcamentos;
    v_caixa   UUID;
    v_estoque INT;
    v_prof    UUID;
    v_venda   UUID;
BEGIN
    SELECT * INTO v_item FROM public.orcamento_itens WHERE id = p_item FOR UPDATE;
    IF FOUND THEN
        SELECT * INTO v_orc FROM public.orcamentos WHERE id = v_item.orcamento_id;
    END IF;
    IF v_orc.id IS NULL OR auth.uid() IS NULL OR NOT public.is_clinic_member(v_orc.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_orc.clinica_id, 'vender_produtos') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_item.tipo <> 'produto' OR v_orc.status <> 'aprovado' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF v_item.entregue_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.ja_entregue') USING ERRCODE = 'check_violation';
    END IF;
    IF p_forma IS NULL OR p_forma NOT IN ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.forma_invalida') USING ERRCODE = 'check_violation';
    END IF;

    SELECT c.id INTO v_caixa FROM public.caixas c
     WHERE c.clinica_id = v_orc.clinica_id AND c.status = 'aberto'
     ORDER BY c.aberto_em DESC LIMIT 1;
    IF v_caixa IS NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.caixa_fechado') USING ERRCODE = 'check_violation';
    END IF;

    SELECT COALESCE(p.estoque_atual, 0) INTO v_estoque FROM public.produtos p
     WHERE p.id = v_item.produto_id AND p.clinica_id = v_orc.clinica_id
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('orcamento.produto_removido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_estoque < v_item.quantidade THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_estoque', v_item.nome) USING ERRCODE = 'check_violation';
    END IF;

    -- A comissão vai para a responsável, se ainda atende na clínica.
    v_prof := CASE WHEN v_orc.profissional_id IS NOT NULL
                        AND public.fn_profissional_atende(v_orc.profissional_id, v_orc.clinica_id)
                   THEN v_orc.profissional_id END;

    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, usuario_id,
                                        quantidade, valor_unitario, valor_total, forma_pagamento, parcelas)
    VALUES (v_orc.clinica_id, v_item.produto_id, v_caixa, v_orc.cliente_id, v_prof, auth.uid(),
            v_item.quantidade, round(v_item.valor_final / v_item.quantidade, 2), v_item.valor_final, p_forma,
            CASE WHEN p_forma = 'cartao_credito' THEN LEAST(GREATEST(COALESCE(p_parcelas, 1), 1), 12) ELSE 1 END)
    RETURNING id INTO v_venda;

    UPDATE public.orcamento_itens
       SET entregue_em = now(), entregue_por = auth.uid(), venda_id = v_venda
     WHERE id = v_item.id;
    RETURN v_venda;
END;
$$;
REVOKE ALL ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) TO authenticated, service_role;

-- ============================================================================
-- >>> 20270102000000_orcamento_pagamento_online.sql
-- ============================================================================
-- ============================================================================
-- Etapa 6, item 11.2, PR C1: pagamento online do orçamento (banco).
--
-- A cliente aprovou o orçamento escolhendo pagar online (aguardando_pagamento).
-- Logada, ela paga o sinal (se o orçamento tiver) ou o total, por Pix ou
-- cartão (process-payment, com orcamentoId). Quando o Asaas confirma:
--   * o primeiro pagamento confirmado cria o contrato "Plano de tratamento"
--     (fn_orcamento_converter(id, 'online')) e o orçamento fica aprovado;
--   * o valor abate primeiro o plano de tratamento e só a sobra abate os
--     produtos, na ordem do orçamento (decisão de 17/12);
--   * plano pago por inteiro: o contrato fica pago e pago online, e o caixa
--     recebe a entrada pelo gatilho de sempre. Plano pago em parte (sinal):
--     o contrato guarda valor_pago_online, a entrada do sinal vai para o
--     financeiro na hora, e a clínica recebe só o restante no caixa;
--   * a parte dos produtos entra no financeiro na confirmação (decisão de
--     17/12). Na entrega, o produto já pago só baixa o estoque e conta a
--     comissão: sem forma de pagamento, sem caixa e sem nova entrada;
--   * o que passar do valor do orçamento, ou o pagamento de um orçamento
--     cancelado, fica marcado na transação como valor a devolver.
-- O estorno (ou chargeback) desfaz o que aquele pagamento aplicou e lança a
-- saída no financeiro. O orçamento continua aprovado.
--
-- Regras:
--   * só o servidor grava valor_pago_online (contrato, orçamento e itens) e
--     valor_pago_antes (venda);
--   * o preço do contrato com sinal online não fica abaixo do que já entrou;
--   * responder "online" só vale se a clínica recebe pagamento online.
--
-- Teste: supabase/tests/orcamento_pagamento_online.sql
-- ============================================================================

-- ── 1. Colunas ──────────────────────────────────────────────────────────────
ALTER TABLE public.pagamentos_transacoes
    ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS aplicacao    JSONB;
COMMENT ON COLUMN public.pagamentos_transacoes.aplicacao IS
    'Pagamento de orçamento: o que a confirmação aplicou (plano, produtos e valor a devolver). Usado no estorno.';
ALTER TABLE public.pagamentos_transacoes
    DROP CONSTRAINT IF EXISTS chk_pgtx_um_alvo;
ALTER TABLE public.pagamentos_transacoes
    ADD CONSTRAINT chk_pgtx_um_alvo
    CHECK (num_nonnulls(agendamento_id, pacote_contratado_id, orcamento_id) <= 1);
CREATE INDEX IF NOT EXISTS idx_pgtx_orcamento ON public.pagamentos_transacoes(orcamento_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_orcamento_um_pix_pendente
    ON public.pagamentos_transacoes(orcamento_id)
    WHERE status = 'pendente' AND metodo = 'pix' AND orcamento_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pgtx_orcamento_um_cartao_pendente
    ON public.pagamentos_transacoes(orcamento_id)
    WHERE status = 'pendente' AND metodo = 'cartao_credito' AND orcamento_id IS NOT NULL;

ALTER TABLE public.pacotes_contratados
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.pacotes_contratados.valor_pago_online IS
    'Quanto do contrato entrou pelo pagamento online do orçamento (sinal ou total). Só o servidor grava.';

ALTER TABLE public.orcamentos
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.orcamentos.valor_pago_online IS
    'Quanto entrou pelo pagamento online deste orçamento (sem o valor a devolver). Só o servidor grava.';

ALTER TABLE public.orcamento_itens
    ADD COLUMN IF NOT EXISTS valor_pago_online NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.orcamento_itens.valor_pago_online IS
    'Produto: quanto do item já foi pago online. Só o servidor grava.';

ALTER TABLE public.vendas_produtos
    ADD COLUMN IF NOT EXISTS valor_pago_antes NUMERIC(10,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.vendas_produtos.valor_pago_antes IS
    'Parte da venda que já entrou no financeiro antes (pagamento online do orçamento). Só o servidor grava.';
ALTER TABLE public.vendas_produtos
    DROP CONSTRAINT IF EXISTS chk_vendas_valor_pago_antes;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_valor_pago_antes CHECK (valor_pago_antes >= 0);
-- Venda sem caixa só quando já estava toda paga (produto pago online).
ALTER TABLE public.vendas_produtos ALTER COLUMN caixa_id DROP NOT NULL;
ALTER TABLE public.vendas_produtos
    DROP CONSTRAINT IF EXISTS chk_vendas_caixa_ou_pago_antes;
ALTER TABLE public.vendas_produtos
    ADD CONSTRAINT chk_vendas_caixa_ou_pago_antes
    CHECK (caixa_id IS NOT NULL OR valor_pago_antes >= valor_total);

-- ── 2. Mensagens ────────────────────────────────────────────────────────────
INSERT INTO public.mensagens_sistema (codigo, texto) VALUES
    ('orcamento.sem_pagamento_online', 'Esta clínica não recebe pagamento online. Escolha pagar na clínica.'),
    ('venda.produto_outra_clinica', 'Produto não é desta clínica.')
ON CONFLICT (codigo) DO UPDATE SET texto = EXCLUDED.texto;

-- ── 3. Travas ───────────────────────────────────────────────────────────────
-- Contrato: a de antes, mais o valor pago online do orçamento.
CREATE OR REPLACE FUNCTION public.fn_trava_pagamento_online_pacote()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_pagamento_pelo_gateway() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.pago_online := false;
        NEW.valor_pago_online := 0;
        RETURN NEW;
    END IF;

    IF NEW.pago_online IS DISTINCT FROM OLD.pago_online
       OR NEW.valor_pago_online IS DISTINCT FROM OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.registro_do_servidor');
    END IF;
    IF NEW.pagamento_escolha IS DISTINCT FROM OLD.pagamento_escolha THEN
        RAISE EXCEPTION '%', public.msg('pagamento.escolha_fixa');
    END IF;
    IF OLD.pago_online AND (
           NEW.pago IS DISTINCT FROM OLD.pago
        OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago
        OR NEW.forma_pagamento IS DISTINCT FROM OLD.forma_pagamento
        OR NEW.parcelas IS DISTINCT FROM OLD.parcelas
        OR NEW.pago_em IS DISTINCT FROM OLD.pago_em) THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    -- Sinal online: o restante pode ser recebido na clínica, mas o preço do
    -- contrato não fica abaixo do que já entrou.
    IF OLD.valor_pago_online > 0 AND COALESCE(NEW.valor_pago, 0) < OLD.valor_pago_online THEN
        RAISE EXCEPTION '%', public.msg('pagamento.online_travado');
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_trava_pagamento_online_pacote() FROM PUBLIC, anon, authenticated;

-- Venda: pelo app, valor_pago_antes é sempre 0 e não muda.
CREATE OR REPLACE FUNCTION public.fn_trava_venda_pago_antes()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.fn_requisicao_do_app() THEN
        NEW.valor_pago_antes := CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.valor_pago_antes END;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_trava_venda_pago_antes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ab_trava_venda_pago_antes ON public.vendas_produtos;
CREATE TRIGGER trg_ab_trava_venda_pago_antes
    BEFORE INSERT OR UPDATE ON public.vendas_produtos
    FOR EACH ROW EXECUTE FUNCTION public.fn_trava_venda_pago_antes();

-- ── 4. Entrada no financeiro ────────────────────────────────────────────────
-- Pacote pago: lança no caixa só o que ainda não entrou (o sinal online já
-- entrou; um estorno anterior volta a contar). Antes, qualquer entrada do
-- pacote fazia pular o lançamento inteiro.
CREATE OR REPLACE FUNCTION public.fn_processar_pagamento_pacote()
RETURNS TRIGGER AS $$
DECLARE
    v_cliente TEXT;
    v_titulo  TEXT;
    v_lancado NUMERIC;
    v_resto   NUMERIC;
BEGIN
    IF NOT (NEW.pago = true AND (OLD.pago = false OR OLD.pago IS NULL)) THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(SUM(CASE WHEN categoria = 'estorno' THEN -valor ELSE valor END), 0)
      INTO v_lancado
      FROM public.contas
     WHERE clinica_id = NEW.clinica_id
       AND categoria IN ('pacote', 'estorno')
       AND (metadata->>'pacote_contratado_id') = NEW.id::text;
    v_resto := COALESCE(NEW.valor_pago, 0) - v_lancado;

    SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = NEW.cliente_id;
    SELECT titulo        INTO v_titulo  FROM public.pacotes_templates WHERE id = NEW.template_id;

    IF v_resto > 0 THEN
        INSERT INTO public.contas (
            clinica_id, caixa_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            NEW.clinica_id, NEW.caixa_id,
            'Pacote: ' || COALESCE(v_titulo, 'Pacote'),
            'Pagamento de pacote. Cliente: ' || COALESCE(v_cliente, 'N/A') ||
                CASE WHEN COALESCE(NEW.parcelas, 1) > 1 THEN ' (' || NEW.parcelas || 'x)' ELSE '' END,
            v_resto, 'receber', 'pacote',
            COALESCE(NEW.forma_pagamento, 'outro'), 'pago',
            COALESCE(NEW.pago_em, now())::date, COALESCE(NEW.pago_em, now()),
            NEW.cliente_id, NEW.profissional_id,
            jsonb_build_object('pacote_contratado_id', NEW.id, 'origem', 'pacote_trigger')
        );
    END IF;

    UPDATE public.agendamentos
        SET pago = true, data_pagamento = COALESCE(data_pagamento, COALESCE(NEW.pago_em, now()))
        WHERE pacote_contratado_id = NEW.id
          AND (pago = false OR pago IS NULL)
          AND status <> 'cancelado';

    IF v_resto > 0 THEN
        PERFORM public.registrar_atividade_dashboard(
            NEW.clinica_id, 'pagamento', 'Pagamento de Pacote',
            'R$ ' || v_resto || ' de ' || COALESCE(v_cliente, 'Cliente') ||
                ' (' || COALESCE(v_titulo, 'Pacote') || ')',
            jsonb_build_object('pacote_contratado_id', NEW.id, 'valor', v_resto),
            NEW.profissional_id
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Venda de produto: lança no caixa só a parte que não foi paga antes.
CREATE OR REPLACE FUNCTION public.fn_processar_venda_produto()
RETURNS TRIGGER AS $$
DECLARE
    v_produto TEXT;
    v_estoque INT;
    v_minimo INT;
    v_pct DECIMAL;
    v_com DECIMAL;
    v_net DECIMAL;
    v_receber DECIMAL;
BEGIN
    SELECT nome, estoque_atual, estoque_minimo, comissao_percentual
        INTO v_produto, v_estoque, v_minimo, v_pct
    FROM public.produtos WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('venda.produto_outra_clinica');
    END IF;

    IF NEW.profissional_id IS NOT NULL THEN
        v_com := (NEW.valor_total * COALESCE(v_pct, 0)) / 100;
        v_net := NEW.valor_total - v_com;
    ELSE
        v_com := 0; v_net := NEW.valor_total;
    END IF;

    UPDATE public.vendas_produtos
        SET valor_comissao_bruta = v_com, valor_comissao_liquida = v_net
        WHERE id = NEW.id;

    UPDATE public.produtos
        SET estoque_atual = COALESCE(estoque_atual, 0) - NEW.quantidade
        WHERE id = NEW.produto_id AND clinica_id = NEW.clinica_id;

    INSERT INTO public.historico_estoque (
        produto_id, clinica_id, tipo_movimentacao, quantidade, motivo, criado_por
    ) VALUES (
        NEW.produto_id, NEW.clinica_id, 'saida', NEW.quantidade,
        'Venda direta (Ref: ' || NEW.id || ')', NEW.profissional_id
    );

    v_receber := NEW.valor_total - COALESCE(NEW.valor_pago_antes, 0);
    IF v_receber > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, status_pagamento,
            categoria, forma_pagamento, cliente_id, profissional_id,
            data_vencimento, data_pagamento, caixa_id, metadata
        ) VALUES (
            NEW.clinica_id,
            'Venda: ' || COALESCE(v_produto, 'Produto'),
            'Venda de ' || NEW.quantidade || ' unid. (comissão ' || COALESCE(v_pct, 0) || '%)',
            v_receber, 'receber', 'pago', 'venda_produto',
            NEW.forma_pagamento, NEW.cliente_id, NEW.profissional_id,
            CURRENT_DATE, now(), NEW.caixa_id,
            jsonb_build_object('venda_id', NEW.id, 'tipo', 'venda_produto', 'produto_id', NEW.produto_id)
        );
    END IF;

    PERFORM public.registrar_atividade_dashboard(
        NEW.clinica_id, 'venda', 'Venda',
        'Produto ' || COALESCE(v_produto, 'Indefinido') || ' vendido por R$ ' || NEW.valor_total,
        jsonb_build_object('venda_id', NEW.id, 'produto', v_produto)
    );

    IF (v_estoque - NEW.quantidade <= v_minimo) THEN
        PERFORM public.notificar_admins(
            NEW.clinica_id, 'Estoque baixo!',
            'O produto ' || v_produto || ' atingiu estoque crítico (' ||
            (v_estoque - NEW.quantidade) || ' un).',
            'estoque_baixo'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ── 5. A clínica recebe online? ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_pagamento_online_disponivel(p_clinica UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.pagamentos_config c
                    WHERE c.clinica_id = p_clinica AND c.ativo AND c.provedor = 'asaas'
                      AND (c.aceita_pix OR c.aceita_cartao));
$$;
REVOKE ALL ON FUNCTION public.fn_pagamento_online_disponivel(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagamento_online_disponivel(UUID) TO service_role;

-- ── 6. Aplicar o pagamento confirmado ───────────────────────────────────────
-- Chamada por fn_pagamento_confirmar. Idempotente: a transação guarda o que
-- foi aplicado. Devolve false quando o valor todo fica para devolver.
CREATE OR REPLACE FUNCTION public.fn_orcamento_aplicar_pagamento(p_transacao UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx        public.pagamentos_transacoes;
    v_orc       public.orcamentos;
    v_pc        public.pacotes_contratados;
    v_contrato  UUID;
    v_resto     NUMERIC;
    v_falta     NUMERIC := 0;
    v_plano     NUMERIC := 0;
    v_parte     NUMERIC;
    v_soma_prod NUMERIC := 0;
    v_produtos  JSONB := '[]'::jsonb;
    v_cliente   TEXT;
    r           RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.orcamento_id IS NULL THEN
        RETURN false;
    END IF;
    IF v_tx.aplicacao IS NOT NULL THEN
        RETURN COALESCE((v_tx.aplicacao ->> 'ok')::boolean, true);
    END IF;

    SELECT * INTO v_orc FROM public.orcamentos
     WHERE id = v_tx.orcamento_id AND clinica_id = v_tx.clinica_id FOR UPDATE;
    -- Só o orçamento que a cliente aprovou para pagar online. Cancelado ou
    -- recusado: nada muda e o valor fica para devolver.
    IF NOT FOUND OR v_orc.pagamento_escolha IS DISTINCT FROM 'online'
       OR v_orc.status NOT IN ('aguardando_pagamento', 'vencido', 'aprovado') THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem  = 'Orçamento cancelado quando o pagamento foi confirmado. Valor a devolver.',
               aplicacao = jsonb_build_object('ok', false, 'plano', 0, 'produtos', '[]'::jsonb, 'devolver', v_tx.valor)
         WHERE id = v_tx.id;
        RETURN false;
    END IF;

    -- O contrato nasce no primeiro pagamento confirmado (o dinheiro entrou,
    -- mesmo que a validade tenha passado enquanto o Pix era pago).
    IF v_orc.status = 'aprovado' THEN
        v_contrato := v_orc.pacote_contratado_id;
    ELSE
        v_contrato := public.fn_orcamento_converter(v_orc.id, 'online');
    END IF;

    v_resto := v_tx.valor;

    -- 1º o plano de tratamento.
    IF v_contrato IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados WHERE id = v_contrato FOR UPDATE;
        IF FOUND AND v_pc.status = 'ativo' AND NOT COALESCE(v_pc.pago, false) THEN
            v_falta := GREATEST(COALESCE(v_pc.valor_pago, 0) - v_pc.valor_pago_online, 0);
            v_plano := LEAST(v_resto, v_falta);
        END IF;
    END IF;
    IF v_plano > 0 THEN
        PERFORM set_config('app.pagamento_gateway', 'on', true);
        IF v_plano >= v_falta THEN
            -- Pago por inteiro: o gatilho do pacote lança o que falta no caixa.
            UPDATE public.pacotes_contratados
               SET pago              = true,
                   pago_online       = true,
                   pago_em           = now(),
                   forma_pagamento   = v_tx.metodo,
                   parcelas          = CASE WHEN v_tx.metodo = 'cartao_credito' THEN COALESCE(v_tx.parcelas, 1) ELSE 1 END,
                   valor_pago_online = valor_pago_online + v_plano
             WHERE id = v_pc.id;
        ELSE
            UPDATE public.pacotes_contratados
               SET valor_pago_online = valor_pago_online + v_plano
             WHERE id = v_pc.id;
            SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_pc.cliente_id;
            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, profissional_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Pacote: Plano de tratamento (sinal online)',
                'Sinal pago online do orçamento. Cliente: ' || COALESCE(v_cliente, 'N/A'),
                v_plano, 'receber', 'pacote',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
                v_pc.cliente_id, v_pc.profissional_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'orcamento_id', v_orc.id,
                                   'transacao_id', v_tx.id, 'origem', 'sinal_online')
            );
        END IF;
        PERFORM set_config('app.pagamento_gateway', 'off', true);
        v_resto := v_resto - v_plano;
    END IF;

    -- 2º os produtos ainda não entregues, na ordem do orçamento.
    FOR r IN
        SELECT i.id, i.valor_final, i.valor_pago_online
          FROM public.orcamento_itens i
         WHERE i.orcamento_id = v_orc.id AND i.tipo = 'produto'
           AND i.entregue_em IS NULL AND i.valor_final > i.valor_pago_online
         ORDER BY i.ordem
           FOR UPDATE
    LOOP
        EXIT WHEN v_resto <= 0;
        v_parte := LEAST(v_resto, r.valor_final - r.valor_pago_online);
        UPDATE public.orcamento_itens SET valor_pago_online = valor_pago_online + v_parte WHERE id = r.id;
        v_produtos := v_produtos || jsonb_build_array(jsonb_build_object('item', r.id, 'valor', v_parte));
        v_soma_prod := v_soma_prod + v_parte;
        v_resto := v_resto - v_parte;
    END LOOP;
    IF v_soma_prod > 0 THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, profissional_id, metadata
        ) VALUES (
            v_orc.clinica_id, 'Venda: produtos do orçamento (pago online)',
            'Produtos pagos online, a entregar. Cliente: ' || COALESCE(v_cliente, 'N/A'),
            v_soma_prod, 'receber', 'venda_produto',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(),
            v_orc.cliente_id, v_orc.profissional_id,
            jsonb_build_object('orcamento_id', v_orc.id, 'transacao_id', v_tx.id, 'origem', 'orcamento_online')
        );
    END IF;

    UPDATE public.orcamentos
       SET valor_pago_online = valor_pago_online + (v_tx.valor - v_resto),
           atualizado_em     = now()
     WHERE id = v_orc.id;

    UPDATE public.pagamentos_transacoes
       SET aplicacao = jsonb_build_object('ok', true, 'plano', v_plano, 'produtos', v_produtos, 'devolver', v_resto),
           mensagem  = CASE WHEN v_resto > 0
                            THEN 'Parte do pagamento passou do valor do orçamento. Valor a devolver: R$ '
                                 || translate(to_char(v_resto, 'FM999,999,990.00'), ',.', '.,') || '.'
                            ELSE mensagem END
     WHERE id = v_tx.id;

    IF v_orc.profissional_id IS NOT NULL AND v_resto < v_tx.valor THEN
        SELECT nome_completo INTO v_cliente FROM public.perfis WHERE id = v_orc.cliente_id;
        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (v_orc.profissional_id, v_orc.clinica_id, 'Pagamento do orçamento confirmado',
                COALESCE(v_cliente, 'A cliente') || ' pagou online R$ '
                    || translate(to_char(v_tx.valor - v_resto, 'FM999,999,990.00'), ',.', '.,')
                    || ' do orçamento.',
                'orcamento',
                jsonb_build_object('orcamentoId', v_orc.id, 'status', 'aprovado'));
    END IF;
    RETURN v_resto < v_tx.valor;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_aplicar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_aplicar_pagamento(UUID) TO service_role;

-- ── 7. Desfazer no estorno ──────────────────────────────────────────────────
-- Chamada por fn_pagamento_estornar, só para transação que estava confirmada.
-- Desfaz o que a aplicação gravou. O plano volta a não pago (a clínica recebe
-- de novo o que faltar); o produto já entregue fica como estava, e a
-- transação avisa o valor a cobrar na clínica.
CREATE OR REPLACE FUNCTION public.fn_orcamento_estornar_pagamento(p_transacao UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tx        public.pagamentos_transacoes;
    v_orc       public.orcamentos;
    v_pc        public.pacotes_contratados;
    v_plano     NUMERIC;
    v_prod      NUMERIC := 0;
    v_entregue  NUMERIC := 0;
    v_pontos    INT;
    p           RECORD;
BEGIN
    SELECT * INTO v_tx FROM public.pagamentos_transacoes WHERE id = p_transacao FOR UPDATE;
    IF NOT FOUND OR v_tx.aplicacao IS NULL OR NOT COALESCE((v_tx.aplicacao ->> 'ok')::boolean, false) THEN
        RETURN;
    END IF;
    SELECT * INTO v_orc FROM public.orcamentos WHERE id = v_tx.orcamento_id FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    v_plano := COALESCE((v_tx.aplicacao ->> 'plano')::numeric, 0);
    IF v_plano > 0 AND v_orc.pacote_contratado_id IS NOT NULL THEN
        SELECT * INTO v_pc FROM public.pacotes_contratados WHERE id = v_orc.pacote_contratado_id FOR UPDATE;
        IF FOUND THEN
            PERFORM set_config('app.pagamento_gateway', 'on', true);
            UPDATE public.pacotes_contratados
               SET valor_pago_online = GREATEST(valor_pago_online - v_plano, 0),
                   pago = false, pago_online = false, pago_em = NULL,
                   forma_pagamento = NULL, parcelas = 1
             WHERE id = v_pc.id;
            IF COALESCE(v_pc.pago, false) THEN
                UPDATE public.agendamentos
                   SET pago = false, data_pagamento = NULL
                 WHERE pacote_contratado_id = v_pc.id
                   AND pago
                   AND COALESCE(valor_pago_online, 0) = 0
                   AND caixa_id IS NULL;
            END IF;
            PERFORM set_config('app.pagamento_gateway', 'off', true);

            INSERT INTO public.contas (
                clinica_id, titulo, descricao, valor, tipo_conta, categoria,
                forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
                cliente_id, metadata
            ) VALUES (
                v_pc.clinica_id, 'Estorno de pagamento online',
                'Estorno ou chargeback do pagamento do orçamento (plano de tratamento).',
                v_plano, 'pagar', 'estorno',
                v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_pc.cliente_id,
                jsonb_build_object('pacote_contratado_id', v_pc.id, 'orcamento_id', v_orc.id,
                                   'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
            );

            IF COALESCE(v_pc.pago, false) THEN
                SELECT COALESCE(SUM(pontos), 0)::INT INTO v_pontos
                  FROM public.fidelidade_transacoes
                 WHERE origem = 'pacote' AND ref_id = v_pc.id;
                IF v_pontos > 0 THEN
                    INSERT INTO public.fidelidade_transacoes
                        (clinica_id, cliente_id, pontos, tipo, origem, ref_id, descricao)
                    VALUES (v_pc.clinica_id, v_pc.cliente_id, -v_pontos, 'ajuste', 'pacote', v_pc.id,
                            'Estorno do pagamento do plano de tratamento');
                END IF;
            END IF;
        END IF;
    END IF;

    FOR p IN
        SELECT (x ->> 'item')::uuid AS item, (x ->> 'valor')::numeric AS valor
          FROM jsonb_array_elements(COALESCE(v_tx.aplicacao -> 'produtos', '[]'::jsonb)) x
    LOOP
        v_prod := v_prod + p.valor;
        IF EXISTS (SELECT 1 FROM public.orcamento_itens WHERE id = p.item AND entregue_em IS NOT NULL) THEN
            v_entregue := v_entregue + p.valor;
        ELSE
            UPDATE public.orcamento_itens
               SET valor_pago_online = GREATEST(valor_pago_online - p.valor, 0)
             WHERE id = p.item;
        END IF;
    END LOOP;
    IF v_prod > 0 THEN
        INSERT INTO public.contas (
            clinica_id, titulo, descricao, valor, tipo_conta, categoria,
            forma_pagamento, status_pagamento, data_vencimento, data_pagamento,
            cliente_id, metadata
        ) VALUES (
            v_orc.clinica_id, 'Estorno de pagamento online',
            'Estorno ou chargeback do pagamento do orçamento (produtos).',
            v_prod, 'pagar', 'estorno',
            v_tx.metodo, 'pago', public.fn_hoje_sp(), now(), v_orc.cliente_id,
            jsonb_build_object('orcamento_id', v_orc.id, 'transacao_id', v_tx.id, 'origem', 'estorno_gateway')
        );
    END IF;

    UPDATE public.orcamentos
       SET valor_pago_online = GREATEST(valor_pago_online - (v_plano + v_prod), 0),
           atualizado_em     = now()
     WHERE id = v_orc.id;

    IF v_entregue > 0 THEN
        UPDATE public.pagamentos_transacoes
           SET mensagem = 'Estornado com produto já entregue. Cobrar R$ '
                          || translate(to_char(v_entregue, 'FM999,999,990.00'), ',.', '.,') || ' na clínica.'
         WHERE id = v_tx.id;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_orcamento_estornar_pagamento(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_orcamento_estornar_pagamento(UUID) TO service_role;

-- ── 8. Confirmar e estornar (as de antes, mais o orçamento) ─────────────────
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

-- ── 9. Entregar o produto (a do PR B, mais o produto pago online) ──────────
-- Já pago online por inteiro: só baixa o estoque e conta a comissão; a forma
-- de pagamento e o caixa não são pedidos (p_forma é ignorado). Pago em parte:
-- cobra o restante no caixa aberto, na forma escolhida.
CREATE OR REPLACE FUNCTION public.entregar_produto_orcamento(
    p_item     UUID,
    p_forma    TEXT,
    p_parcelas INT DEFAULT 1
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item      public.orcamento_itens;
    v_orc       public.orcamentos;
    v_caixa     UUID;
    v_estoque   INT;
    v_prof      UUID;
    v_venda     UUID;
    v_pago_antes NUMERIC;
    v_forma     TEXT := p_forma;
    v_parcelas  INT;
BEGIN
    SELECT * INTO v_item FROM public.orcamento_itens WHERE id = p_item FOR UPDATE;
    IF FOUND THEN
        SELECT * INTO v_orc FROM public.orcamentos WHERE id = v_item.orcamento_id;
    END IF;
    IF v_orc.id IS NULL OR auth.uid() IS NULL OR NOT public.is_clinic_member(v_orc.clinica_id) THEN
        RAISE EXCEPTION '%', public.msg('orcamento.nao_encontrado') USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT public.has_permissao(v_orc.clinica_id, 'vender_produtos') THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_sem_permissao') USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_item.tipo <> 'produto' OR v_orc.status <> 'aprovado' THEN
        RAISE EXCEPTION '%', public.msg('orcamento.entrega_indisponivel') USING ERRCODE = 'check_violation';
    END IF;
    IF v_item.entregue_em IS NOT NULL THEN
        RAISE EXCEPTION '%', public.msg('orcamento.ja_entregue') USING ERRCODE = 'check_violation';
    END IF;

    v_pago_antes := LEAST(v_item.valor_pago_online, v_item.valor_final);
    IF v_pago_antes >= v_item.valor_final THEN
        -- Pago online: a forma é a do último pagamento confirmado do orçamento.
        SELECT t.metodo INTO v_forma FROM public.pagamentos_transacoes t
         WHERE t.orcamento_id = v_orc.id AND t.status = 'confirmado'
         ORDER BY t.criado_em DESC LIMIT 1;
        v_forma := COALESCE(v_forma, 'pix');
        v_parcelas := 1;
    ELSE
        IF p_forma IS NULL OR p_forma NOT IN ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia') THEN
            RAISE EXCEPTION '%', public.msg('orcamento.forma_invalida') USING ERRCODE = 'check_violation';
        END IF;
        SELECT c.id INTO v_caixa FROM public.caixas c
         WHERE c.clinica_id = v_orc.clinica_id AND c.status = 'aberto'
         ORDER BY c.aberto_em DESC LIMIT 1;
        IF v_caixa IS NULL THEN
            RAISE EXCEPTION '%', public.msg('orcamento.caixa_fechado') USING ERRCODE = 'check_violation';
        END IF;
        v_parcelas := CASE WHEN p_forma = 'cartao_credito' THEN LEAST(GREATEST(COALESCE(p_parcelas, 1), 1), 12) ELSE 1 END;
    END IF;

    SELECT COALESCE(p.estoque_atual, 0) INTO v_estoque FROM public.produtos p
     WHERE p.id = v_item.produto_id AND p.clinica_id = v_orc.clinica_id
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '%', public.msg('orcamento.produto_removido') USING ERRCODE = 'check_violation';
    END IF;
    IF v_estoque < v_item.quantidade THEN
        RAISE EXCEPTION '%', public.msg('orcamento.sem_estoque', v_item.nome) USING ERRCODE = 'check_violation';
    END IF;

    -- A comissão vai para a responsável, se ainda atende na clínica.
    v_prof := CASE WHEN v_orc.profissional_id IS NOT NULL
                        AND public.fn_profissional_atende(v_orc.profissional_id, v_orc.clinica_id)
                   THEN v_orc.profissional_id END;

    INSERT INTO public.vendas_produtos (clinica_id, produto_id, caixa_id, cliente_id, profissional_id, usuario_id,
                                        quantidade, valor_unitario, valor_total, forma_pagamento, parcelas,
                                        valor_pago_antes)
    VALUES (v_orc.clinica_id, v_item.produto_id, v_caixa, v_orc.cliente_id, v_prof, auth.uid(),
            v_item.quantidade, round(v_item.valor_final / v_item.quantidade, 2), v_item.valor_final, v_forma,
            v_parcelas, v_pago_antes)
    RETURNING id INTO v_venda;

    UPDATE public.orcamento_itens
       SET entregue_em = now(), entregue_por = auth.uid(), venda_id = v_venda
     WHERE id = v_item.id;
    RETURN v_venda;
END;
$$;
REVOKE ALL ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_produto_orcamento(UUID, TEXT, INT) TO authenticated, service_role;

-- ── 10. A cliente pelo link: pago online e se a clínica recebe online ──────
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
        'pagamento_online', public.fn_pagamento_online_disponivel(o.clinica_id),
        'valor_pago_online', o.valor_pago_online,
        'sou_a_cliente', COALESCE(auth.uid() = o.cliente_id, false),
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

-- Aprovar ou recusar (a do PR A; "online" só se a clínica recebe online).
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
        IF v_escolha = 'online' AND NOT public.fn_pagamento_online_disponivel(v_orc.clinica_id) THEN
            RAISE EXCEPTION '%', public.msg('orcamento.sem_pagamento_online') USING ERRCODE = 'check_violation';
        END IF;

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

-- ============================================================================
-- >>> 20270103000000_orcamento_lembrete.sql
-- ============================================================================
-- ============================================================================
-- Etapa 6, item 11.2, PR C3: lembrete automático do orçamento perto de vencer.
--
-- Todo dia às 09:05 (Brasília), logo depois do aviso dos retornos, o cron
-- avisa a cliente dos orçamentos que vencem em até 2 dias:
--   * 'enviado': ela ainda não respondeu;
--   * 'aguardando_pagamento': aprovou para pagar online e não pagou.
-- Vai uma notificação no app (com push, pelo gatilho que já existe) e um
-- e-mail (send-email, tarefa orcamento_vencendo). Um lembrete por orçamento
-- (orcamentos.lembrete_enviado_em). Não lembra o que acabou de ser enviado ou
-- respondido (menos de 36 horas), para não chegar junto com o próprio envio.
--
-- A clínica desliga em orcamentos_config.lembrete_ativo (o padrão é ligado);
-- lê a equipe da clínica e muda só o admin, como em retornos_config.
--
-- Os e-mails do dia dividem o limite do plano grátis do Resend com o aviso
-- dos retornos (80 por dia, somados).
--
-- Teste: supabase/tests/orcamento_lembrete.sql
-- ============================================================================

-- ── 1. Configuração da clínica ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.orcamentos_config (
    clinica_id      UUID PRIMARY KEY REFERENCES public.clinicas(id) ON DELETE CASCADE,
    lembrete_ativo  BOOLEAN NOT NULL DEFAULT true,
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.orcamentos_config IS
    'Configuração dos orçamentos por clínica: o lembrete automático 2 dias antes de vencer.';

ALTER TABLE public.orcamentos_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orcamentos_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.orcamentos_config TO authenticated;
GRANT ALL ON public.orcamentos_config TO service_role;

DROP POLICY IF EXISTS "Orcamentos_config: equipe lê" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: equipe lê" ON public.orcamentos_config
    FOR SELECT TO authenticated USING (public.is_clinic_member(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Orcamentos_config: admin cria" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: admin cria" ON public.orcamentos_config
    FOR INSERT TO authenticated WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "Orcamentos_config: admin muda" ON public.orcamentos_config;
CREATE POLICY "Orcamentos_config: admin muda" ON public.orcamentos_config
    FOR UPDATE TO authenticated
    USING (public.is_clinic_admin(clinica_id) OR public.is_super_admin())
    WITH CHECK (public.is_clinic_admin(clinica_id) OR public.is_super_admin());

-- ── 2. Quando o lembrete saiu ───────────────────────────────────────────────
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS lembrete_enviado_em TIMESTAMPTZ;
COMMENT ON COLUMN public.orcamentos.lembrete_enviado_em IS
    'Quando saiu o lembrete automático de que o orçamento vai vencer. Só o banco grava.';

-- ── 3. Cron diário ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_lembrar_orcamentos()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    -- Plano grátis do Resend: 100 e-mails por dia ao todo (somado aos retornos).
    c_limite_emails CONSTANT INT := 80;
    v_hoje   DATE := public.fn_hoje_sp();
    v_inicio TIMESTAMPTZ := v_hoje::timestamp AT TIME ZONE 'America/Sao_Paulo';
    v_emails INT;
    v_n      INT := 0;
    v_dias   INT;
    r        RECORD;
BEGIN
    SELECT (SELECT count(*) FROM public.retornos_contatos WHERE email AND criado_em >= v_inicio)
         + (SELECT count(*) FROM public.orcamentos WHERE lembrete_enviado_em >= v_inicio)
      INTO v_emails;

    FOR r IN
        SELECT o.id, o.clinica_id, o.cliente_id, o.status, o.validade, o.token,
               cl.nome_comercial, p.email
          FROM public.orcamentos o
          JOIN public.clinicas cl ON cl.id = o.clinica_id AND cl.ativo
          JOIN public.perfis p ON p.id = o.cliente_id AND p.ativo
          LEFT JOIN public.orcamentos_config cfg ON cfg.clinica_id = o.clinica_id
         WHERE o.status IN ('enviado', 'aguardando_pagamento')
           AND o.lembrete_enviado_em IS NULL
           AND o.validade BETWEEN v_hoje AND v_hoje + 2
           AND GREATEST(o.ultimo_envio_em, o.respondido_em) < now() - interval '36 hours'
           AND COALESCE(cfg.lembrete_ativo, true)
         ORDER BY o.validade, o.id
         FOR UPDATE OF o SKIP LOCKED
    LOOP
        UPDATE public.orcamentos SET lembrete_enviado_em = now() WHERE id = r.id;
        v_dias := r.validade - v_hoje;

        INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
        VALUES (r.cliente_id, r.clinica_id,
                CASE WHEN r.status = 'enviado' THEN 'Seu orçamento vai vencer'
                     ELSE 'Falta o pagamento do orçamento' END,
                CASE WHEN r.status = 'enviado'
                     THEN 'O orçamento de ' || r.nome_comercial || ' vale até '
                          || to_char(r.validade, 'DD/MM/YYYY') || '. Aprove ou recuse antes disso.'
                     ELSE 'Você aprovou o orçamento de ' || r.nome_comercial
                          || '. Pague online até ' || to_char(r.validade, 'DD/MM/YYYY') || ' para confirmar.' END,
                'orcamento',
                jsonb_build_object('link', '/orcamento/' || r.token, 'orcamentoId', r.id, 'dias', v_dias));

        IF v_emails < c_limite_emails AND r.email IS NOT NULL AND r.email NOT LIKE '%@importado.invalid' THEN
            BEGIN
                PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                    'tarefa', 'orcamento_vencendo', 'orcamentoId', r.id));
                v_emails := v_emails + 1;
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'fn_lembrar_orcamentos: %', SQLERRM;
            END;
        END IF;
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_lembrar_orcamentos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_lembrar_orcamentos() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lembrar_orcamentos') THEN
        PERFORM cron.unschedule('lembrar_orcamentos');
    END IF;
END $$;

-- 12:05 UTC = 09:05 em Brasília (depois do aviso dos retornos, às 09:00).
SELECT cron.schedule('lembrar_orcamentos', '5 12 * * *', $$SELECT public.fn_lembrar_orcamentos();$$);

-- ============================================================================
-- >>> 20270104000000_admin_cancela_pacote.sql
-- ============================================================================
-- ============================================================================
-- Admin cancela pacote sem pagamento registrado
-- ----------------------------------------------------------------------------
-- O painel não tinha como cancelar um pacote contratado. O cancelamento passa
-- por esta RPC, que confere no servidor:
--   * quem pede é admin da clínica do contrato (ou super admin);
--   * o contrato está ativo;
--   * não há pagamento registrado: nem pago, nem pago online, nem lançado no
--     caixa, nem transação confirmada, nem sessão do pacote paga.
-- Cancela também as sessões ainda abertas (reservado, pendente, confirmado);
-- as já realizadas ficam como estão.
-- Devolve { ok } ou { ok:false, erro }.
--
-- Teste: supabase/tests/admin_cancela_pacote.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_cancelar_pacote(p_contrato UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    c public.pacotes_contratados;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'sem_login');
    END IF;

    SELECT * INTO c FROM public.pacotes_contratados WHERE id = p_contrato FOR UPDATE;
    IF NOT FOUND OR NOT (public.is_clinic_admin(c.clinica_id) OR public.is_super_admin()) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado');
    END IF;

    IF c.status <> 'ativo' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'status_invalido', 'status', c.status);
    END IF;

    IF COALESCE(c.pago, false)
       OR COALESCE(c.pago_online, false)
       OR c.caixa_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.pagamentos_transacoes t
                   WHERE t.pacote_contratado_id = c.id AND t.status = 'confirmado')
       OR EXISTS (SELECT 1 FROM public.agendamentos a
                   WHERE a.pacote_contratado_id = c.id
                     AND (COALESCE(a.pago, false) OR COALESCE(a.valor_pago_online, 0) > 0)) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'pagamento_registrado');
    END IF;

    UPDATE public.agendamentos
       SET status = 'cancelado'
     WHERE pacote_contratado_id = c.id
       AND status IN ('reservado', 'pendente', 'confirmado');

    UPDATE public.pacotes_contratados SET status = 'cancelado' WHERE id = c.id;

    RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancelar_pacote(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancelar_pacote(UUID) TO authenticated;

-- ============================================================================
-- >>> 20270105000000_email_reagendamento.sql
-- ============================================================================
-- ============================================================================
-- E-mail de reagendamento
-- ----------------------------------------------------------------------------
-- Quando o horário de um agendamento muda (pela clínica ou pela cliente), a
-- cliente recebe "Reagendamento realizado com sucesso", com a data anterior e
-- a nova. Antes, a troca de horário de um agendamento confirmado mandava outra
-- confirmação, sem dizer o que mudou.
--
--   * trg_email_agendamento_reagendado: o horário muda num agendamento em
--     aberto (reservado, pendente ou confirmado) para um horário futuro. Manda
--     a data anterior junto, porque depois do UPDATE o banco já não a tem.
--   * fn_email_agendamento_confirmado: a confirmação sai quando o status vira
--     'confirmado' sem troca de horário. A clínica reagenda e confirma no mesmo
--     UPDATE: sai só o e-mail do reagendamento.
--
-- Os dois chamam a send-email pelo invoke_edge_function; o pg_net só chama
-- depois do COMMIT e a falha nunca bloqueia o agendamento.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_confirmado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'confirmado'
       AND NEW.data_hora > now()
       AND (TG_OP = 'INSERT'
            OR (OLD.status IS DISTINCT FROM 'confirmado'
                AND OLD.data_hora IS NOT DISTINCT FROM NEW.data_hora)) THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_confirmado',
                'agendamentoId', NEW.id
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_confirmado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_confirmado() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_email_agendamento_reagendado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.data_hora IS DISTINCT FROM NEW.data_hora
       AND NEW.status IN ('reservado', 'pendente', 'confirmado')
       AND NEW.data_hora > now() THEN
        BEGIN
            PERFORM public.invoke_edge_function('send-email', jsonb_build_object(
                'tarefa',        'agendamento_reagendado',
                'agendamentoId', NEW.id,
                'anteriorEm',    OLD.data_hora
            ));
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'fn_email_agendamento_reagendado: %', SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_email_agendamento_reagendado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_email_agendamento_reagendado ON public.agendamentos;
CREATE TRIGGER trg_email_agendamento_reagendado
    AFTER UPDATE OF data_hora ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_agendamento_reagendado();

-- ============================================================================
-- >>> 20270106000000_link_pagamento.sql
-- ============================================================================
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

    -- v_resto já inclui o que não foi aplicado (agendamento alterado) e o
    -- que veio a mais.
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

-- ============================================================================
-- >>> 20270107000000_link_pagamento_tentativas.sql
-- ============================================================================
-- ============================================================================
-- Item 14.3, PR B: limite de tentativas da página pública de pagamento.
--
-- A Edge Function pagar-cobranca não pede login (basta o token do link). Para
-- ninguém criar cobranças sem parar no Asaas da clínica, cada pedido de Pix ou
-- de cartão conta uma tentativa por IP (guardado só como hash) e por link:
--   * no máximo 20 por IP em 1 hora;
--   * no máximo 15 por link em 1 hora.
-- Reaproveitar o Pix ou o cartão pendente também conta (é o mesmo pedido).
--
-- Teste: supabase/tests/link_pagamento_tentativas.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cobranca_avulsa_tentativas (
    id          BIGSERIAL PRIMARY KEY,
    ip_hash     TEXT NOT NULL CHECK (char_length(ip_hash) <= 128),
    cobranca_id UUID NOT NULL REFERENCES public.cobrancas_avulsas(id) ON DELETE CASCADE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cobranca_tentativas_ip
    ON public.cobranca_avulsa_tentativas (ip_hash, criado_em);
CREATE INDEX IF NOT EXISTS idx_cobranca_tentativas_cobranca
    ON public.cobranca_avulsa_tentativas (cobranca_id, criado_em);

ALTER TABLE public.cobranca_avulsa_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cobranca_avulsa_tentativas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cobranca_avulsa_tentativas TO service_role;

-- Registra a tentativa e diz se ela pode seguir.
CREATE OR REPLACE FUNCTION public.cobranca_avulsa_tentativa(p_ip_hash TEXT, p_cobranca UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ip TEXT := left(COALESCE(NULLIF(btrim(p_ip_hash), ''), 'sem-ip'), 128);
BEGIN
    IF p_cobranca IS NULL THEN RETURN false; END IF;
    -- Guarda só o necessário para a janela de 1 hora.
    DELETE FROM public.cobranca_avulsa_tentativas WHERE criado_em < now() - interval '1 day';

    IF (SELECT count(*) FROM public.cobranca_avulsa_tentativas
         WHERE ip_hash = v_ip AND criado_em > now() - interval '1 hour') >= 20
       OR (SELECT count(*) FROM public.cobranca_avulsa_tentativas
            WHERE cobranca_id = p_cobranca AND criado_em > now() - interval '1 hour') >= 15 THEN
        RETURN false;
    END IF;

    INSERT INTO public.cobranca_avulsa_tentativas (ip_hash, cobranca_id) VALUES (v_ip, p_cobranca);
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cobranca_avulsa_tentativa(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cobranca_avulsa_tentativa(TEXT, UUID) TO service_role;
