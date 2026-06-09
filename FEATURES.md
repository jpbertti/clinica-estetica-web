# FEATURES — Roadmap & Estado do Produto (visão SaaS)

> Auditoria viva do **Clínica Estética — Web** (React 18 + TS + Vite + Tailwind +
> Supabase). Mostra o que já está pronto e o que falta para escalar e faturar.

> 📘 **Manual do Administrador:** veja **[MANUAL_ADMIN.md](MANUAL_ADMIN.md)** — guia
> completo, do cadastro à operação. **Documento vivo: ainda será revisado/expandido**
> conforme o produto evolui. Ao mexer em qualquer funcionalidade do admin, atualize
> o manual junto.

---

## Estado atual (fundação madura)

- **Multi-tenant real** — clínicas + super-admin + papéis (cliente / profissional / admin).
- **Self-signup de clínica** com aceite de Política/Termos (LGPD).
- **Planos / trial** + banner de trial.
- **Log de auditoria** (`dashboard_atividades` + triggers).
- **Caixa / financeiro**, **RLS** em todo o Supabase.
- **Pagamento online do cliente** (Pix/cartão simulado + sinal) com **config de gateway por clínica**.
- **LGPD completo** (consentimento, exportar e excluir dados, banner de cookies).
- **Onboarding guiado**, **PWA + Push**, **lembretes WhatsApp**, **NFS-e configurável**.
- **Dados via TanStack Query** (cache/revalidação) nas telas de leitura.
- **i18n PT/EN no app inteiro** (UI + componentes compartilhados + notificações bilíngues).

---

## 🔴 P0 — Bloqueiam virar um SaaS de verdade

### 1. Cobrança real (gateway + assinatura da clínica) — ✅ IMPLEMENTADO (Asaas)
Ver a seção **[💳 Cobrança & Assinaturas (Asaas)](#-cobrança--assinaturas-asaas)**
abaixo para o detalhamento. Resumo:
- **Fluxo 1 — cliente → clínica** (P0.1): Edge Functions `process-payment` +
  `asaas-webhook` (PIX/cartão reais, valor no servidor, QR + copia-e-cola, webhook
  confirma e marca o agendamento pago). Cai no modo **simulado** se a clínica não
  configurou gateway.
- **Fluxo 2 — clínica → plataforma** (mensalidade): assinatura recorrente na conta
  Asaas da plataforma. Ver o checklist v1/futuro logo abaixo.

### 2. Enforcement dos limites de plano — ✅ IMPLEMENTADO (P0.2)
`max_profissionais` / `max_admins` e as **feature flags pagas** (pacotes/produtos,
NF-e) agora são bloqueados no **backend** (triggers + `fn_clinic_plan_limits` /
`fn_clinic_has_feature`). Trial expirado e inadimplência cortam o acesso via
`clinicas.ativo` (`fn_processar_assinaturas_vencidas`). Permissivo quando a clínica
não tem plano; super_admin sempre passa.

### 3. Segredos e ambientes
- Tirar credenciais reais commitadas (placeholders + variáveis do host).
- Separar **staging × produção** (hoje há um único Supabase).

---

## 💳 Cobrança & Assinaturas (Asaas)

São **dois fluxos separados**, em **contas Asaas distintas**:

| | Fluxo 1 | Fluxo 2 |
|---|---|---|
| Quem paga | Cliente da clínica | A **clínica** |
| Quem recebe | A clínica | **A plataforma (você)** |
| Conta Asaas | a da clínica (`pagamentos_config`) | a da plataforma (secrets) |
| Webhook | `asaas-webhook` | `asaas-platform-webhook` |

### Mensalidade do SaaS (fluxo 2)

**v1 (implementado):**
- Assinar (cartão / PIX / boleto), com 3 ciclos (mensal/semestral/anual) — preço em
  `planos_precos_ciclo` (fonte única).
- Webhook atualiza status (`ativa` / `inadimplente` / vencimento / valor pago).
- Tela da clínica (**/admin/assinatura**) + histórico de faturas.
- Restrição de inadimplente (carência de **7 dias** após o vencimento, depois bloqueia).
- (super admin vê status — **pendente**, ver follow-ups).

**Futuro:**
- Cupons, troca de cartão self-service, proração ao mudar de plano, NF-e da mensalidade.
- Trocar/cancelar plano self-service e troca de cartão.
- Refatorar a **landing/cadastro** para lerem os preços de `planos_precos_ciclo`
  (hoje ainda calculam no front).
- Definir **o que cada plano bloqueia** ao ficar inadimplente (a decidir).
- Visão de **assinaturas/inadimplência no super admin**.

**Para ativar (quando quiser ligar de verdade):**
1. Rodar `database/migration_saas_billing.sql` no Supabase.
2. `supabase functions deploy subscription-create asaas-platform-webhook`.
3. Secrets: `ASAAS_PLATFORM_API_KEY`, `ASAAS_PLATFORM_AMBIENTE`,
   `ASAAS_PLATFORM_WEBHOOK_TOKEN` (passo a passo no
   `supabase/functions/subscription-create/README.md`).
4. Cadastrar o webhook da **conta plataforma** no Asaas.

---

## 🟠 P1 — Profissionalização de engenharia ✅ CONCLUÍDO

| Item | Status |
|---|---|
| **Testes** (Vitest + Testing Library) | ✅ |
| **CI/CD** (GitHub Actions: tsc + lint + testes) | ✅ |
| **Migrations versionadas** (`estrutura_completa.sql` canônico + migrações idempotentes) | ✅ |
| **Monitoramento de erros** (Sentry + ErrorBoundary raiz e por rota) | ✅ |
| **Product analytics** (PostHog, com consentimento de cookies) | ✅ |
| **Fetch via TanStack Query** | ✅ telas de dados/listas (admin, profissional, usuário) |

> *Pendente p/ produção (config, não código):* `VITE_SENTRY_DSN` e `VITE_POSTHOG_KEY` no host.
> Telas de **formulário/detalhe** e páginas baseadas no store `appConfig` seguem em
> `useState` por design (ganho de cache baixo) — migração incremental se necessário.

---

## 🟡 P2 — Funcionalidades de produto ✅ (essencial entregue)

- ✅ **Lembretes automáticos por WhatsApp** (config por clínica, dedupe, Edge Function com adapter).
- ✅ **Confirmação de presença pelo cliente** (link no lembrete, RPCs SECURITY DEFINER).
- ✅ **Lista de espera + encaixe**.
- ✅ **Prontuário / fichas de anamnese** schema-driven + **modelos personalizáveis** (clínica/meus/de outros).
- ✅ **Termo de consentimento digital** (assinatura na tela, imutável).
- ✅ **Fotos antes/depois** (bucket privado + URL assinada).
- ✅ **Recibo do procedimento** (PDF via impressão).
- ✅ **Relatórios** exportáveis em **CSV e PDF** (todas as categorias), comissões com
  filtro por profissional, formas de pagamento com rótulos corretos, **faturamento por
  origem (online × presencial)**.
- ✅ **NFS-e configurável por clínica**.
- ✅ **Central de notificações** (sino) para cliente e profissional — agendamentos,
  confirmações/cancelamentos, pagamentos (com valor), avaliações e boas-vindas; detalhe
  mostra a clínica de origem (nome, endereço, telefone). Bilíngue (ver i18n em P3).
- ✅ **Pagamento de pacote** (cobrança única) + **pacotes** no fluxo de agendamento.
- ✅ **Pagamento online do cliente**: após confirmar o agendamento, escolhe **pagar na
  clínica** ou **online** (checkout Pix/cartão), com opção de **sinal (parcial)** ou
  **valor total**, conforme a config da clínica. Selo "Pago"/"Sinal pago" na agenda e nos detalhes.
- ⏳ Falta: **pagamento online real** (depende do P0.1 — gateway).

---

## 🟢 P3 — Crescimento e operação

- ✅ **LGPD** — Política de Privacidade + Termos (`/privacidade`, `/termos`), **aceite no
  cadastro** com registro de consentimento, **exportar meus dados** (JSON), **excluir
  minha conta** (desativa o acesso — a clínica mantém o histórico/nome; cliente fica
  INATIVO — e **libera o e-mail**, permitindo recadastro do zero com o mesmo e-mail)
  e **banner de cookies** que só liga o PostHog após o aceite.
- ✅ **Onboarding guiado** — checklist no Dashboard (serviços → profissionais → horários)
  + passos opcionais (pagamento online, identidade), detecção automática e dispensar.
- ✅ **Backups com restore testado** — runbook **[database/BACKUP_RESTORE.md](database/BACKUP_RESTORE.md)**
  + scripts `scripts/db-backup.ps1` e `scripts/db-restore-test.ps1` (restaura num
  Postgres descartável em Docker e roda validações). *Operacional: agendar o backup
  diário e registrar os testes de restore.*
- ✅ **i18n (PT/EN) — COMPLETO (app inteiro)** — infraestrutura leve (`src/i18n`, sem
  dependência nova) com **interpolação de parâmetros**, seletor de idioma persistido,
  `<html lang>` dinâmico e datas/horas via `Intl`. Cobertura:
  - **CLIENTE** completo (`usuario/**`: agenda, serviços/pacotes, perfil, checkout,
    confirmações/reagendamentos, alterar senha, notificações) + funil de entrada
    (login, cadastro, **cadastro de clínica**, **escolher clínica**, bottom nav).
  - **PROFISSIONAL** completo (Início + KPIs, Perfil, Config. da Agenda, Agenda, Novo
    agendamento, Notificações, Relatórios e Detalhes — incl. PDF/CSV).
  - **ADMIN** completo (Dashboard, Agendamentos, Lista de espera, Clientes, Caixa,
    Relatórios, cadastros, **Configurações inteiras**, **Lembretes**, prontuário/anamnese,
    termo, fotos) + **editores de modelos de ficha/termo**.
  - **SUPER-ADMIN** (clínicas, formulário, membros) e **páginas legais** (Termos, Política).
  - **Componentes compartilhados**: visualizações da agenda (lista/grid/mês, menu de ações,
    badges de status), diálogos de **pagamento** e **seleção de cliente**, **sinos** de
    notificação (cliente/profissional e atividades do admin), banner de trial, onboarding e
    shells.
  - **Notificações bilíngues** — gravadas com `metadata.i18n` (chave + params) e
    **renderizadas no idioma do usuário** na exibição (datas via `Intl`), com **fallback PT**
    para notificações antigas.
- ✅ **Acessibilidade** — foco visível por teclado (`:focus-visible`), **prefers-reduced-motion**,
  **skip-link "pular para o conteúdo"** ligado em todos os shells, **modais com foco preso
  (focus trap), `role="dialog"`/`aria-modal` e retorno de foco**, inputs com
  `aria-invalid`/`aria-describedby`, `aria-label` em botões de ícone. *Decisão de marca:
  o dourado (`#C7A36B`) é **mantido** como identidade visual (usado sobretudo em títulos
  e elementos de destaque, não em texto corrido pequeno).*
- ✅ **Status page** — página pública **`/status`** (in-app, i18n PT/EN) com semáforo por
  componente (App, Banco/API, Edge Functions), latência e "verificar de novo", + Edge
  Function **`health`** (sonda pública do banco → `200 ok` / `503 degraded`, CORS liberado)
  como fonte canônica para a página e para monitores externos. Link no rodapé do login.
  *Operacional (config, sem domínio):* ligar um monitor externo grátis (UptimeRobot/Better
  Stack) apontando para `…/functions/v1/health` — ver checklist de produção.
- ✅ **Feature flags por plano (híbrido)** — `useFeature(key)` + `<FeatureGate feature="…">`
  com **fonte da verdade no plano** (`planos_assinatura.recursos`, casado por tokens no
  catálogo `src/features/flags/catalog.ts`) e **override do PostHog por cima** (`featureOverride`
  → rollout/kill-switch). Exemplo aplicado: seções **avançadas de relatórios** (operacional,
  vendas) gated por `relatorios_avancados`. ⚠️ **É só UX** (esconde/mostra UI) — o bloqueio
  real precisa ser **no backend (RLS/RPC) = P0.2**.
- **Falta:** **Página pública de planos + landing**.

---

## 🔵 P4 — Área do PROFISSIONAL ✅ CONCLUÍDO

Aba **Início** (hub + KPIs), Agenda, Relatórios, Perfil, e — **gated por permissão da
clínica** — Caixa, Clientes, Lista de espera, Vender produtos, Modelos de ficha/termo.
Permissões definidas no Editar Profissional e **enforce no backend** (RLS +
`has_permissao`). Mantêm-se restritos ao admin: gerenciar profissionais/comissões,
configurações da clínica, NFS-e, promoções e horários globais.

---

## ⚙️ Checklist de produção (config/deploy — não é código)

- **Env no host:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN`,
  `VITE_POSTHOG_KEY`, `VITE_VAPID_PUBLIC_KEY`.
- **Edge Functions:** deploy + secrets de `send-push` (VAPID), `send-whatsapp-reminders`
  (`WHATSAPP_PROVIDER`, cron, `APP_BASE_URL`) e `emitir-nfse` (token do provedor).
- **Status page:** deploy da função `health` **pública** —
  `supabase functions deploy health --no-verify-jwt` (ela não expõe dado, só "ok"). Opcional
  (sem domínio): criar monitor grátis (UptimeRobot/Better Stack/Instatus) com check HTTP em
  `…/functions/v1/health` (espera `200`); a página de status hospedada por eles dá histórico
  de uptime independente. Com domínio depois, apontar `status.seudominio.com` para lá.
- **Migrações SQL** a rodar no Supabase (idempotentes; já espelhadas no
  `estrutura_completa.sql` para bancos novos):
  - `database/migration_pagamentos_config.sql`
  - `database/migration_lgpd_consentimentos.sql`
  - `database/migration_lgpd_direitos.sql`
  - `database/migration_almoco_agendamento.sql` *(trigger `trg_check_almoco`: rejeita
    agendamento sobre o intervalo de almoço do profissional — reforço server-side)*
- **Backups:** agendar `scripts/db-backup.ps1` (diário, cópia off-site) e executar o
  **teste de restore** periodicamente (ver runbook), registrando o resultado.
