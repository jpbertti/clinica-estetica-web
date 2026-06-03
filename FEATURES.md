# FEATURES — Roadmap de Profissionalização (visão SaaS)

> Auditoria do projeto **Clínica Estética — Web** (React 18 + TS + Vite + Tailwind + Supabase)
> sob a ótica de um SaaS. Lista o que falta para sair de "sistema que funciona" para
> "produto SaaS que escala e fatura".

## Estado atual (base já madura)

A fundação já está acima de um MVP típico:

- **Multi-tenant real** — clínicas + super-admin + papéis (cliente / profissional / admin).
- **Self-signup de clínica** (`CadastroClinicaPage`).
- **Conceito de planos / trial** (`repositories/subscriptions.ts` + `components/common/TrialBanner.tsx`).
- **Log de auditoria** (`dashboard_atividades` + triggers de log completo).
- **Caixa / financeiro** (abertura/fechamento, sangria, vendas).
- **RLS** no Supabase.

O que falta é o que separa "funciona" de "produto SaaS que escala e fatura".

---

## 🔴 P0 — Bloqueiam virar um SaaS de verdade

### 1. Cobrança real (billing está "meio-pronto")
Hoje o sistema **lê** `status` (trial/active/past_due) mas **ninguém grava `active`** — não há gateway.
Sem isso, o trial expira e não há como converter em pago.

- Integrar **gateway** (BR: **Stripe**, **Pagar.me** ou **Asaas** — Asaas/Pagar.me têm Pix + boleto + cartão recorrente).
- **Webhook** (Supabase Edge Function) que recebe o evento de pagamento e flipa `assinaturas_clinicas.status`.
- **Dunning**: e-mail automático em `past_due`, retry, e *grace period* antes de bloquear.
- **Self-service**: upgrade/downgrade de plano, trocar cartão, histórico de faturas, cancelamento.

### 2. Enforcement dos limites de plano
Existe `max_profissionais` e `max_clientes_ativos` no modelo, mas **nada bloqueia**. Plano sem enforcement é plano de mentira.

- Checar limite no **backend** (RLS / RPC `SECURITY DEFINER`), não só na UI (UI é burlável).
- Bloquear ações quando `status not in (trial, active)` — hoje um trial vencido provavelmente continua usando tudo.

### 3. Segredos e ambientes
- `.env.example` e `BANCO_DE_DADOS.md` têm **URL + anon key reais commitadas**. A anon key é "pública", mas commitar credencial real vaza o `project_ref`. Usar placeholders e mover segredos reais para variáveis do host (Vercel/Netlify).
- Separar ambientes **staging × produção** (hoje parece haver 1 só Supabase, compartilhado até com o Flutter). Misturar dev e produção é risco sério.

---

## 🟠 P1 — Profissionalização de engenharia (confiabilidade)

| Item | Status | Observação |
|---|---|---|
| **Testes** | ✅ feito | Vitest + Testing Library (24 testes nos fluxos críticos). |
| **CI/CD** | ✅ feito | GitHub Actions roda `tsc` + `lint` + testes (usa `npm install`). |
| **Migrations versionadas** | ✅ feito | `supabase/migrations/` + espelho idempotente em `database/` + `estrutura_completa.sql` canônico. |
| **Monitoramento de erros** | ✅ feito | **Sentry** (`lib/monitoring.ts`, ligado por `VITE_SENTRY_DSN`, user no login) + **ErrorBoundary** raiz e **por rota** (`RouteErrorBoundary` nos shells). |
| **Product analytics** | ✅ feito | **PostHog** (`lib/analytics.ts`, ligado por `VITE_POSTHOG_KEY`). |
| **Fetch via TanStack Query** | ⚠️ parcial | Instalado e com `QueryClient`/provider montados, mas **ainda não adotado** nas telas (repos seguem em `useState`/`useEffect`). Migrar tela a tela. |

> *Pendente p/ produção (config, não código):* setar `VITE_SENTRY_DSN` e `VITE_POSTHOG_KEY` no host. Sem elas, ambos ficam no-op.

---

## 🟡 P2 — Funcionalidades de produto (diferencial p/ clínica estética)

O que faz a clínica **pagar e ficar**:

- ✅ **Lembretes automáticos** de agendamento via WhatsApp — *maior redutor de no-show; recurso #1 pedido por clínicas.* **Implementado** (infra agnóstica): config por clínica (`lembretes_config`), log/dedupe (`lembretes_log`), Edge Function `send-whatsapp-reminders` com adapter plugável (simulado→evolution→meta) e número central. Tela **Admin → Lembretes**. *Pendente p/ produção:* rodar migration, `supabase functions deploy`, agendar cron e setar `WHATSAPP_PROVIDER` real.
- ✅ **Confirmação de presença pelo cliente** (link `{{link}}` no lembrete) — página pública `/lembrete/:token` (sem login) com Confirmar / Falar com atendente / Cancelar. Token por agendamento (`acao_token`) + RPCs `agendamento_por_token`/`agendamento_acao_token` (SECURITY DEFINER). Ação só no clique (seguro contra prefetch). *Pendente:* setar `APP_BASE_URL` na Edge Function.
- **Confirmação de presença pelo cliente** (link no lembrete) + **lista de espera**.
- ✅ **Prontuário / ficha de anamnese** (Fase 1) — fichas schema-driven (campos declarados, respostas em JSONB), versionadas por cliente, vínculo opcional a um atendimento. Edição **por papel**: cliente preenche auto-relato, profissional/admin a avaliação técnica (separação garantida por RLS + trigger). Aba **Prontuário** no detalhe do cliente; cliente acessa pelo detalhe do atendimento (`/minha-ficha/:id`). IMC calculado, tabelas (perimetria/bioimpedância) e **impressão A4 fiel ao PDF** (rodapé com criada em / impressa em). *Pendente p/ produção:* rodar `database/migration_fichas_anamnese.sql`.
- ✅ **Modelos de ficha personalizáveis** — a clínica cria/edita os próprios modelos (não só Facial/Corporal): tela **Modelos de Ficha**, editor simples (seções com "quem preenche", campos de vários tipos com opções de resposta próprias, reordenar, pré-visualizar). Tabela `modelos_ficha` (schema em JSONB por clínica). Facial/Corporal viram modelos-semente ("Criar modelos padrão"). A ficha preenchida guarda um **snapshot do schema** (`fichas_anamnese.schema_snapshot`) — editar o modelo não altera fichas antigas. Admin + profissional editam. *Pendente p/ produção:* rodar `database/migration_modelos_ficha.sql`.
- ✅ **Fotos antes/depois** (Fase 2) — álbum por **sessão** (`fotos_sessoes`) com N fotos marcadas antes/depois (`fotos_arquivos`); cada sessão pode ser vinculada a um atendimento. Imagens em **bucket privado** `antes-depois` (não público como os demais), exibidas via **URL assinada** temporária; path `{clinica_id}/{cliente_id}/{sessao_id}/...` autoriza a RLS de storage por membro da clínica OU pelo próprio cliente. Compressão no front via `<canvas>` (sem libs, ~JPEG 1600px). Aba **Fotos** no detalhe do cliente (criar sessão, adicionar/remover fotos, editar dados, imprimir A4 com comparação); cliente vê em **Perfil → Fotos Antes/Depois** e no detalhe do atendimento. Atalho **"Fotos antes/depois"** no menu da agenda. Notifica o cliente ao criar a sessão (tipo `foto`). *Pendente p/ produção:* rodar `database/migration_fotos_antes_depois.sql` (cria as tabelas **e o bucket privado + policies de storage**).
- ✅ **Termo de consentimento digital** (Fase 3) — modelos de termo editáveis por clínica (`termos_modelo`, tela **Modelos de Termo**), assinatura **na tela** (canvas, sem libs) coletada pela equipe, vinculada a um atendimento. Termo assinado (`termos_assinados`) guarda **snapshot do texto + imagem da assinatura (base64)** e é **imutável** (sem UPDATE na RLS). Aba **Termos** no detalhe do cliente; cliente vê em **Perfil → Termos de Consentimento** e no detalhe do atendimento. Impressão A4 (texto + assinatura + rodapé assinado/impresso em). *Pendente p/ produção:* rodar `database/migration_termos_consentimento.sql`.
- ✅ **Recibo do procedimento** — no detalhe do atendimento do cliente, quando pago, botão **Recibo** abre pré-visualização com **Imprimir** e **Salvar PDF** (documento A4 via impressão do navegador, sem libs). Mostra cliente, procedimento, valor pago, forma e data.
- ✅ **Relatórios exportáveis (CSV)** + **fechamento de comissão (PDF)** — botão **Exportar CSV** em todas as categorias (admin e profissional; `;`+BOM p/ Excel) e **Fechamento (PDF)** na aba Comissões (documento A4 imprimível por profissional/período). Sem libs novas (`utils/exportCsv.ts` + `ComissaoPrint`).
- ✅ **PWA instalável + Push completo** — `manifest.webmanifest` + service worker (`public/sw.js`, offline básico + handlers `push`/`notificationclick`) + botão **Instalar aplicativo** no Perfil. **Notificações push:** inscrição por dispositivo (`push_subscriptions` + RLS por dono), toggle **Ativar/Desativar notificações** no Perfil (`lib/push.ts` + `usePushNotifications`), Edge Function **`send-push`** (VAPID via `web-push`, poda inscrições mortas 404/410) e trigger `trg_notificacao_push` que dispara o push a cada nova `notificacao` (via `pg_net`, best-effort). *Pendente p/ produção:* rodar `database/migration_push_subscriptions.sql`, gerar par VAPID (`npx web-push generate-vapid-keys`), setar `VITE_VAPID_PUBLIC_KEY` no host + secrets `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` e `supabase functions deploy send-push` (opcional: `pg_net` + `app.settings.*` para o disparo automático).
- ✅ **NFS-e configurável por clínica** — config fiscal por clínica (`nfse_config`: provedor, ambiente, CNPJ, IM, regime, código de serviço, alíquota ISS) na tela **Configurações → NFS-e**, e log de notas (`nfse_notas`). *Pendente p/ produção:* rodar `database/migration_nfse.sql` e implantar a Edge Function `emitir-nfse` do provedor (token nas secrets).
- ✅ **Pagamento de pacote (cobrança única)** — a clínica "recebe o pagamento do pacote" uma vez (à vista ou parcelado no cartão) pelo detalhe do cliente → aba **Pacotes** → **Receber pagamento** (reusa o `PaymentDialog`). Lança **uma** entrada no caixa (categoria `pacote`), marca **todas as sessões como pagas** (inclusive futuras, que herdam) e distribui a **comissão por sessão concluída**. Contrato passa a exibir Pago/Parcelas. *Pendente p/ produção:* rodar `database/migration_pacote_pagamento.sql`.
- **Pagamento online do cliente** (Pix/cartão no ato do agendamento) + sinal/antecipação.
- ✅ **Lista de espera + encaixe** — tabela `lista_espera` (cliente + serviço/profissional opcionais + preferência), tela **Admin → Lista de espera** (adicionar via busca de cliente, **Encaixar** quando abre vaga → notifica o cliente e leva ao novo agendamento, remover). *Pendente p/ produção:* rodar `database/migration_lista_espera.sql`.

---

## 🟢 P3 — Crescimento e operação

- **Onboarding guiado** pós-signup (checklist: cadastre serviços → profissionais → horários). Hoje o dono cai numa tela vazia.
- **Página pública de planos** + landing de marketing.
- **Status page** + **backups testados** (não basta o backup do Supabase — testar o *restore*).
- **LGPD**: aceite de termos/privacidade, exportar e excluir dados do titular, registro de consentimento.
- **i18n / acessibilidade** (a11y) para escalar além do nicho.
- **Feature flags** (de graça com PostHog) para liberar features por plano.

---

## 🔵 P4 — Paridade e melhorias da área do PROFISSIONAL

> Hoje o profissional tem só **Agenda, Relatórios e Perfil** (+ páginas compartilhadas —
> cliente, fichas, termos, fotos, modelos — acessadas só via ação na agenda). O admin tem
> ~11 áreas. Várias capacidades do admin fazem sentido para o profissional
> (recepção/autoatendimento); outras devem seguir restritas.

### Bugs / quick wins
- **Histórico de caixa mostra o ID do operador** (ex.: `b0000001`) em vez do nome — exibir
  `perfis.nome_completo` via join/lookup (`AdminCaixaHistoryPage` + `caixaRepo`).
- **"Alterar Senha" do profissional** navega para `/alterar-senha` (rota do cliente) —
  apontar para página própria/guard de papel (`ProfissionalPerfilPage.tsx`).
- **Títulos inconsistentes** no profissional (ex.: título do mês `text-xl` sem responsivo em
  `ProfissionalAgendaPage.tsx`) — padronizar com `text-2xl md:text-3xl`.

### Funcionalidades a adicionar (alto valor, próprias do papel)
- **Caixa do profissional** — abrir/fechar/sangria/entrada + histórico (reusar
  `AdminCaixaPage`/`AdminCaixaHistoryPage` + `caixaRepo`). Liberar por permissão da clínica.
- **Exportar relatórios (CSV/PDF)** — a infra já existe (`utils/exportCsv`, `ComissaoPrint`);
  hoje só o admin exporta.
- **Clientes: adicionar/editar + observações** — o profissional só vê o detalhe; falta criar
  cliente e editar dados (reusar `AdminAddClientePage` e edição do `AdminDetalhesClientePage`).
- **Lista de espera (ver/encaixar)** — reusar `AdminListaEsperaPage`.
- **Home/Dashboard do profissional** — hoje cai direto na agenda; criar visão inicial com
  KPIs próprios (atendimentos do dia, próximos, comissão do período, avaliações).
- **Venda de produtos** ao cliente (se permitido) — reusar o dialog de venda do admin.
- **Pacotes** — ver/contratar pacote para o cliente (hoje sem acesso).
- **Acesso direto** às páginas compartilhadas (Modelos de Ficha/Termo, Prontuário) por menu,
  não só via ação na agenda.

### ✅ Modelos de Ficha e de Termo para o profissional (implementado)
O profissional agora acessa **Modelos de Ficha** e **Modelos de Termo** (atalhos no Perfil) e
cria os **próprios modelos**, registrados no seu usuário (`criado_por` = `auth.uid()`). Cada
modelo tem um toggle **"Compartilhar com a equipe"**: compartilhado → todos os profissionais
e admin veem; privado → só o dono (RLS: `compartilhado OR criado_por = auth.uid()`; editar/
excluir = dono OR admin da clínica OR super). Retrocompatível (modelos antigos = compartilhados).
*Pendente p/ produção:* rodar `database/migration_modelos_compartilhamento.sql`.

### Manter restrito ao admin (NÃO expor por padrão)
Gerenciar outros profissionais e comissões (%), configurações da clínica, NFS-e, promoções,
horários globais.

### ✅ Modelo de permissões por profissional (UI no admin — implementado)
Cada vínculo `profissional_clinicas` tem um mapa `permissoes` (JSONB) com flags **caixa,
clientes, vender_produtos, lista_espera**. O admin define no **Editar Profissional** (card
"Permissões do profissional"; só aparece para papel profissional — admin tem tudo).
`professionalsRepo.getPermissoes/setPermissoes` + `src/features/permissoes/permissoes.ts`.
*Pendente p/ produção:* rodar `database/migration_permissoes_profissional.sql`.
*Próximo passo:* **gating no frontend** (menus/rotas do profissional) e **enforce no backend**
(RLS/RPC) conforme cada feature do P4 for construída — hoje as telas-alvo ainda não existem
para o profissional, então as flags ficam prontas para uso.

### Caixa — modelo de data (decisão)
Manter o **modelo híbrido** (recomendado p/ SaaS de clínica): conferência/fechamento por
**sessão** (`caixa_id`, já implementado) + faturamento/relatórios pela **data real** do
pagamento (`data_pagamento`, já implementado). **Não** migrar para "tudo na data de abertura"
(distorce faturamento diário e quebra conciliação com cartão/PIX). Único ajuste sugerido
(cosmético): rotular a sessão como "Caixa de DD/MM (aberto HH:MM)" no histórico e avisar
quando um caixa fica aberto por mais de 1 dia.

---

## Roadmap sugerido (ordem de retorno)

1. **Fechar o billing** (gateway + webhook + enforcement) → sem isso não há receita recorrente.
2. **Sentry + ErrorBoundary + CI (tsc/lint/test)** → para de quebrar em produção.
3. **Lembretes automáticos (WhatsApp)** → maior valor percebido, reduz no-show.
4. **TanStack Query + migrations versionadas** → saúde técnica para crescer.
5. **Prontuário + termo digital + pagamento online** → diferencial de produto.
6. **Onboarding + analytics + LGPD** → conversão e conformidade.

---

## Quick wins (alto impacto, baixo esforço)

- **ErrorBoundary + Sentry** (~1 sessão) — evita telas brancas em produção.
- **Enforcement de plano + bloqueio de trial vencido** — fecha o buraco do billing que já existe.
- **Esqueleto de lembretes via Edge Function** — a feature que mais vende.
