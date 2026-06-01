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

| Falta | Por quê | Sugestão p/ o stack |
|---|---|---|
| **Zero testes** (Vitest nem instalado) | Cada edit pode quebrar caixa/agenda silenciosamente | Vitest + Testing Library nos fluxos críticos (agendamento, caixa, billing) |
| **Sem CI/CD** (não há `.github/`) | Deploy manual, sem gate de qualidade | GitHub Actions: `tsc` + `lint` + testes em todo PR |
| **Migrations manuais** (SQL colado à mão) | Não-reprodutível, sem histórico, fácil divergir | Supabase CLI (`supabase/migrations/`) versionado no git |
| **Sem monitoramento de erros** | Só descobre bug quando o cliente reclama | **Sentry** (erros) + **ErrorBoundary** React (hoje um throw quebra a tela toda em branco) |
| **Sem product analytics** | Não sabe o que clínicas usam/abandonam | **PostHog** (free tier generoso, funnels + feature flags) |
| **Fetch manual** (`useState`/`useEffect` em todo repo) | Dados velhos, sem cache, sem retry, "piscadas" de loading | **TanStack Query** — cache, revalidação, optimistic updates |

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
- **Pagamento online do cliente** (Pix/cartão no ato do agendamento) + sinal/antecipação.
- **Emissão fiscal** (NFS-e) — integração com prefeitura / Focus NFe.
- **Relatórios exportáveis** (CSV/PDF) e **fechamento de comissão** automático do profissional.
- **Programa de fidelidade / cashback** e **NPS pós-atendimento**.
- **PWA** (instalável + push) — já é SPA, falta pouco.

---

## 🟢 P3 — Crescimento e operação

- **Onboarding guiado** pós-signup (checklist: cadastre serviços → profissionais → horários). Hoje o dono cai numa tela vazia.
- **Página pública de planos** + landing de marketing.
- **Status page** + **backups testados** (não basta o backup do Supabase — testar o *restore*).
- **LGPD**: aceite de termos/privacidade, exportar e excluir dados do titular, registro de consentimento.
- **i18n / acessibilidade** (a11y) para escalar além do nicho.
- **Feature flags** (de graça com PostHog) para liberar features por plano.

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
