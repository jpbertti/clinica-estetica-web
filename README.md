# Clínica Estética — Web

[![CI](https://github.com/jpbertti/clinica-estetica-web/actions/workflows/ci.yml/badge.svg)](https://github.com/jpbertti/clinica-estetica-web/actions/workflows/ci.yml)

Versão web do app **Clínica Estética** (originalmente em Flutter) reescrita em
**React + TypeScript + Vite + Tailwind CSS + Supabase JS**.

Compartilha o **mesmo backend Supabase** do app Flutter — mesmas tabelas, mesma autenticação,
mesma camada de dados. Você pode rodar Flutter e Web em paralelo.

---

## Por que esse stack

| Decisão | Motivo |
|---|---|
| **React 18 + Vite (SPA)** | App autenticado, sem necessidade de SEO → SPA é mais leve que Next.js e o modelo mental fica próximo do Flutter (uma árvore de componentes com router no topo). |
| **TypeScript** | Tipagem espelha os `Model` do Dart e evita bugs na migração. |
| **Tailwind CSS** | Permite reproduzir o design system Playfair + Inter + paleta verde/dourado pixel a pixel via tokens. |
| **React Router v6** | `ShellRoute` (GoRouter) → "layout routes" do RR6, mapeamento 1:1. |
| **Zustand** | Equivalente direto do `ValueNotifier`/`AppConfig` em Flutter — store global simples, sem provider boilerplate. |
| **Supabase JS** | Mesma API do `supabase_flutter`. Migrar um repositório vira copiar e colar trocando `select()` por encadeamento async. |
| **recharts** | Substitui `fl_chart` para gráficos dos relatórios. |
| **lucide-react** | Substitui Material Icons. |
| **react-hot-toast** | Substitui `SnackBar` do Flutter. |
| **TanStack Query** | Cache, revalidação e retry para dados (migração gradual dos repositórios). |
| **Sentry** | Monitoramento de erros em produção (opcional via env). |
| **PostHog** | Product analytics + feature flags (opcional via env). |
| **Vitest + Testing Library** | Testes unitários e de componente. |
| **ESLint (flat config)** | Lint de TS/React. |

Deploy estático em Vercel/Netlify/Cloudflare Pages/qualquer S3+CDN. Build sai em ~600 KB gzipped.

---

## Scripts

```bash
npm run dev            # dev server (http://localhost:5173)
npm run build          # build de produção (dist/)
npm run preview        # preview do build
npm run typecheck      # tsc --noEmit
npm run lint           # ESLint
npm run test           # Vitest (watch)
npm run test:run       # Vitest (1x, usado no CI)
npm run test:coverage  # Vitest com cobertura
```

## Observabilidade (opcional)

Sentry e PostHog ligam **só** se as envs estiverem definidas (veja `.env.example`).
Sem elas, viram no-op — o app roda normal em dev. Helpers:

- `src/lib/monitoring.ts` — `captureError()`, `setMonitoringUser()`
- `src/lib/analytics.ts` — `track(evento, props)`, `identifyUser()`
- `src/components/common/ErrorBoundary.tsx` — captura erros de render (envolve o app)

### Sentry em produção

1. Em sentry.io, crie um projeto **React** e copie o **DSN** (Settings → Client Keys).
2. Na Vercel: `vercel env add VITE_SENTRY_DSN production`, cole o DSN e faça um novo
   deploy de produção. O CSP do `vercel.json` já libera `*.ingest.sentry.io` e
   `*.ingest.us.sentry.io`.
3. Alertas no Sentry (Alerts → Create Alert): "um issue novo aparece" e "um issue
   passa de N eventos em 1 h", mandando e-mail para o responsável.
4. Para conferir, force um erro em produção e veja se ele chega ao Sentry com
   `environment=production` e `release` igual ao commit.

O `environment` e o `release` saem de `src/lib/env.ts`: `VITE_APP_ENV` e
`VITE_APP_VERSION`, se existirem; senão, o que a Vercel entrega ao build
(`VITE_VERCEL_ENV`, que separa `preview` de `production`, e os 7 primeiros
caracteres de `VITE_VERCEL_GIT_COMMIT_SHA`). Para isso, "Enable access to System
Environment Variables" precisa estar ligado na Vercel (Settings → Environment
Variables), como está hoje.

### Disponibilidade (uptime)

- A função **`health`** é pública (`verify_jwt = false`) e responde
  `{"status":"ok"}` com HTTP 200, ou `degraded` com HTTP 503 se o banco cair. Ela
  não devolve mensagem de erro: o detalhe fica no log da função.
  URL: `https://hbvhrnapsfgvbiiiecgd.supabase.co/functions/v1/health`.
- **`.github/workflows/monitor.yml`** confere o site (`https://lembre.app.br`)
  e a `health` a cada 15 minutos. Se falhar, o GitHub manda e-mail. É uma rede de
  segurança: o agendamento do GitHub pode atrasar e para após 60 dias sem atividade.
- **Recomendado:** um monitor externo (UptimeRobot ou Better Stack, plano grátis,
  a cada 5 min) nas mesmas duas URLs, com alerta por e-mail ou WhatsApp.

## CI/CD

`.github/workflows/ci.yml` roda em todo push/PR para `main`:
**typecheck → lint → test → build**. Configure os secrets `VITE_SUPABASE_URL` e
`VITE_SUPABASE_ANON_KEY` no repositório (Settings → Secrets) para o build.

`.github/workflows/deploy.yml` leva as migrations e as Edge Functions da `main`
para o banco de produção (projeto lembre):

- **Prévia automática:** depois de cada CI verde na `main`, o job *Prévia* lista
  as migrations que ainda não subiram (`supabase db push --dry-run`). Ela não muda nada.
- **Deploy à mão:** Actions → **Deploy do Supabase** → **Run workflow** na `main`,
  digitando `PRODUCAO`. O workflow confere a branch e se o CI daquele commit está
  verde, roda `supabase db push` e depois `supabase functions deploy` (todas as
  funções, com o `verify_jwt` do `supabase/config.toml`). Dá para desmarcar as funções.
- **Secrets necessários:** `SUPABASE_ACCESS_TOKEN` (token pessoal em
  supabase.com/dashboard/account/tokens) e `SUPABASE_DB_PASSWORD` (senha do banco).
  Sem eles a prévia é pulada e o deploy para com erro.

Em repositório privado, o plano gratuito do GitHub não tem revisor obrigatório
por ambiente. Por isso a aprovação é o disparo manual com a confirmação digitada.

## Banco de dados

Schema versionado em `supabase/migrations/` (Supabase CLI). Veja `supabase/README.md`.

---

## Como rodar

```bash
cd clinica_estetica_web

# 1. instalar dependências
npm install

# 2. configurar credenciais Supabase
cp .env.example .env
# edite .env e preencha:
#   VITE_SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
#   VITE_SUPABASE_ANON_KEY=...
# Use o MESMO project ref do app Flutter — o banco é compartilhado.

# 3. dev server
npm run dev
# abre em http://localhost:5173

# 4. build de produção
npm run build
# saída em dist/
```

---

## Estrutura do projeto

```
clinica_estetica_web/
├── public/                      # assets estáticos
├── src/
│   ├── main.tsx                 # entry point (boot + RouterProvider)
│   ├── index.css                # Tailwind + design tokens (CSS vars)
│   ├── lib/
│   │   ├── supabase.ts          # cliente Supabase JS (substitui supabase_flutter)
│   │   └── cn.ts                # helper clsx + tailwind-merge
│   ├── theme/
│   ├── types/models.ts          # TODOS os models Dart como interfaces TS
│   ├── stores/
│   │   ├── auth.ts              # AuthService → Zustand (login/logout/role)
│   │   └── appConfig.ts         # AppConfig.loadConfig() → Zustand
│   ├── repositories/            # 14 repositórios Supabase (espelham lib/core/data/repositories)
│   │   ├── appointments.ts
│   │   ├── services.ts
│   │   ├── professionals.ts
│   │   ├── clients.ts
│   │   ├── packages.ts
│   │   ├── products.ts
│   │   ├── promotions.ts
│   │   ├── notifications.ts
│   │   ├── evaluations.ts
│   │   ├── caixa.ts
│   │   ├── dashboard.ts
│   │   ├── adminLog.ts
│   │   └── index.ts
│   ├── components/
│   │   ├── ui/                  # Button, Input, Card, Badge (design system base)
│   │   ├── common/              # Loading, EmptyState, PageHeader, Avatar, StubPage
│   │   └── layouts/             # UsuarioShell, AdminShell, ProfissionalShell
│   ├── routes/
│   │   ├── index.tsx            # createBrowserRouter — espelha app_router.dart
│   │   └── guards.tsx           # redirect logic (role-based) — espelha o redirect do GoRouter
│   ├── pages/
│   │   ├── auth/                # Login, Cadastro, EsqueciSenha, RedefinirSenha, Logout
│   │   ├── usuario/             # Cliente (Inicio, Serviços, Agenda, Perfil, etc.)
│   │   ├── admin/               # Admin (Dashboard, Clientes, Agendamentos, etc.)
│   │   └── profissional/        # Profissional (Agenda, Relatórios, Perfil, etc.)
│   └── utils/format.ts          # moeda, dataBR, mascaraTelefone, mascaraCpf
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── tailwind.config.ts
└── postcss.config.js
```

---

## Idioma dos identificadores

O código é escrito em **português**: variáveis, funções, tipos, campos, componentes e arquivos novos. O banco já usa português na maior parte das tabelas, colunas e funções, e o código segue o mesmo idioma para que o nome no TypeScript bata com o nome na coluna.

- **Ficam como estão** os termos do React e das bibliotecas: `useState`, `useEffect`, `props`, `children`, `onClick`, `className`, `queryKey`, `dataKey` e afins. Os hooks próprios seguem o padrão `use` + nome em português (`useEvento`, `useT`).
- **Código antigo** em inglês passa para o português quando for mexido; não precisa de PR só para renomear.
- **Chaves de i18n** seguem `area.item`, com a área por inteiro e em português (`navegacao.dashboard`, `adminRelatorios.sum.totalRevenue`), nunca abreviada (`nav.`, `arep.`). Área nova entra na lista de `src/i18n/namespaces.test.ts`. O item depois do ponto ainda pode estar em inglês e passa para o português quando for mexido.
- Os exemplos citados na auditoria já foram trocados (`utils/format.ts`: `moeda`, `dataBR`, `mascaraTelefone`, `cpfValido`, …; campos dos relatórios: `receitaTotal`, `ticketMedio`, `taxaAusencia`, …). O teste `src/theme/idioma-identificadores.test.ts` impede que esses nomes voltem.

---

## O que já está pronto vs. o que falta

### Pronto (100% funcional)

- **Toda a camada de dados** — 12 modelos TypeScript + 14 repositórios Supabase. Cobre todas as queries que o app Flutter faz.
- **Autenticação completa** — login, cadastro, recuperação de senha, redefinição via email, logout, detecção de role (cliente / profissional / admin), persistência de sessão.
- **Roteador com guardas de permissão** — replica fielmente o `redirect` do `app_router.dart`: recovery → `/redefinir-senha`; não autenticado → `/login`; admin não pode entrar em `/profissional` etc.
- **3 shells** com navegação:
  - `UsuarioShell` (bottom nav cliente)
  - `AdminShell` (sidebar admin)
  - `ProfissionalShell` (top tabs profissional)
- **Design system** — cores, tipografia (Playfair Display + Inter), botões, inputs, cards, badges, avatars, estados de loading/empty, todos espelhando o tema Flutter.
- **Páginas migradas funcionalmente** (CRUD/listagem completa):
  - `LoginPage`, `CadastroPage`, `EsqueciSenhaPage`, `RedefinirSenhaPage`, `ConfirmacaoLogoutPage`
  - Cliente: `InicioPage`, `ServicosPage`, `ServicoDetalhesPage`, `AgendaPage`, `PerfilPage`, `NotificacoesPage`, `AjudaSuportePage`, `AlterarSenhaPage`, telas de sucesso (cancelamento, reagendamento, avaliação, etc.)
  - Admin: `AdminDashboardPage`, `AdminClientesPage`, `AdminAddClientePage`, `AdminDetalhesClientePage`, `AdminAgendamentosPage`, `AdminServicosPage`, `AdminProfissionaisPage`, `AdminProdutosPage`, `AdminConfiguracoesPage`, `AdminRelatoriosPage`, `AdminConfirmacaoLogoutPage`
  - Profissional: `ProfissionalAgendaPage`, `ProfissionalRelatoriosPage`, `ProfissionalPerfilPage`, `ProfissionalNotificacoesPage`, `ProfissionalConfirmacaoLogoutPage`

### Pendente (telas com **stubs prontos**)

São telas onde a rota, o shell, a guarda de permissão e o repositório de dados já funcionam — falta apenas implementar o formulário/visualização. Cada uma usa o componente `<StubPage>` que mostra a referência do arquivo Flutter original.

**Cliente** (formulários/wizards):
- `AgendamentoPage` — wizard de agendamento (profissional → data → horário)
- `ConfirmacaoAgendamentoPage`, `DetalhesAgendamentoPage`, `CancelarAgendamentoPage`
- `PacoteDetalhesPage`, `PacoteConfirmacaoPage`, `PacoteSessaoSelecaoPage`
- `AvaliarAtendimentoPage`, `MeusPacotesPage`, `MeusProdutosPage`, `HistoricoAvaliacoesPage`

**Admin** (CRUDs):
- `AdminNovoAgendamentoPage`
- `AdminAddProcedimentoPage`, `AdminEditProcedimentoPage`
- `AdminGerenciadorPacotesPage`, `AdminAddEditPacotePage`
- `AdminAddProfissionalPage`, `AdminEditProfissionalPage`, `AdminVincularServicosPage`, `AdminVincularPacotesPage`, `AdminProfessionalLunchPage`
- `AdminAddEditProdutoPage`
- `AdminCaixaPage`, `AdminCaixaHistoryPage`
- `AdminTaxasFinanceirasPage`, `AdminHorariosPage`, `AdminGerenciadorPromocoesPage`
- `AdminDetalhesRelatorioPage` (gráficos com `recharts`)

**Profissional**:
- `ProfissionalNovoAgendamentoPage`
- `ProfissionalConfigAgendaPage`
- `ProfissionalDetalhesRelatorioPage`

---

## Guia de migração página por página

A receita funciona para qualquer página Flutter da lista de pendentes. Veja como
foi feito em `pages/admin/clientes/AdminClientesPage.tsx`:

### 1. Equivalência de conceitos

| Flutter | React/Web |
|---|---|
| `StatefulWidget` + `setState` | `useState` em componente funcional |
| `initState` / `FutureBuilder` | `useEffect(() => { (async () => …)(); }, [deps])` |
| `Navigator.push(...)` | `useNavigate()(path, { state })` |
| `state.extra` (GoRouter) | `useLocation().state` |
| `state.pathParameters['id']` | `useParams().id` |
| `Scaffold > AppBar + body` | já vem do shell; basta retornar conteúdo |
| `ListView.builder` | `array.map(…)` |
| `Container(decoration: …)` | `<div className="rounded-lg bg-bg-card p-5 shadow-card">` |
| `Theme.of(context).primaryColor` | classes Tailwind: `text-primary`, `bg-primary` |
| `Color(0xFF2F5E46)` | já mapeado em `tailwind.config.ts` |
| `TextStyle(fontFamily: 'Playfair Display')` | `className="font-display"` |
| `showSnackBar` | `toast.success(...)` / `toast.error(...)` |
| `MaterialPageRoute` | `navigate('/path')` |
| `Supabase.instance.client.from('x').select()` | `supabase.from('x').select()` — **idêntico** |
| `ValueListenableBuilder` | `useStore(state => state.x)` (Zustand) |
| `flutter_local_notifications` | Web Notifications API ou `react-hot-toast` |
| `fl_chart` | `recharts` |
| `pdf` + `printing` | `pdf-lib` ou `jspdf` (instale quando precisar) |
| `image_picker` | `<input type="file" accept="image/*" />` + upload em `supabase.storage` |

### 2. Receita: migrar uma página Flutter para React

Pegue, por exemplo, `admin_add_edit_pacote_page.dart`:

1. **Abra o arquivo Dart** e identifique:
   - state vars (`_titulo`, `_valor`, `_servicosSelecionados`…)
   - chamada de carregamento (`initState`)
   - função `_salvar` que chama o repositório
   - widgets do `build` (TextField, DropdownButton, ListView, ElevatedButton…)

2. **Abra o stub** em `src/pages/admin/servicos/AdminAddEditPacotePage.tsx`.

3. **Substitua** o conteúdo do stub por:
   ```tsx
   import { useEffect, useState } from 'react';
   import { useLocation, useNavigate } from 'react-router-dom';
   import toast from 'react-hot-toast';
   import { packagesRepo, servicesRepo } from '@/repositories';
   import { PageHeader } from '@/components/common/PageHeader';
   import { Card } from '@/components/ui/Card';
   import { Input } from '@/components/ui/Input';
   import { Button } from '@/components/ui/Button';

   export default function AdminAddEditPacotePage() {
     const navigate = useNavigate();
     const editing = (useLocation().state as any)?.pacote;
     const [titulo, setTitulo] = useState(editing?.titulo ?? '');
     // ... espelhe cada state var

     useEffect(() => {
       // espelhe initState (ex: carregar lista de serviços)
     }, []);

     const submit = async (e: React.FormEvent) => {
       e.preventDefault();
       try {
         if (editing) await packagesRepo.updateTemplate(editing.id, { titulo /* ... */ });
         else await packagesRepo.createTemplate({ titulo /* ... */ });
         toast.success('Salvo!');
         navigate(-1);
       } catch (err: any) {
         toast.error(err?.message ?? 'Erro');
       }
     };

     return (
       <div>
         <PageHeader title={editing ? 'Editar pacote' : 'Novo pacote'} />
         <Card>
           <form onSubmit={submit} className="space-y-4">
             <Input label="Título" value={titulo} onChange={e => setTitulo(e.target.value)} required />
             {/* ... espelhe cada TextField, Dropdown etc */}
             <Button type="submit">Salvar</Button>
           </form>
         </Card>
       </div>
     );
   }
   ```

4. **Pronto** — a rota já está montada, o shell já cuida da navegação, o repositório
   já existe.

### 3. Padrões úteis já implementados

Olhe nestes arquivos para padrões prontos antes de inventar do zero:

- **Listagem com busca**: `pages/admin/clientes/AdminClientesPage.tsx`
- **Form de criação**: `pages/admin/clientes/AdminAddClientePage.tsx`
- **Detalhe com sub-listagem**: `pages/admin/clientes/AdminDetalhesClientePage.tsx`
- **Dashboard com KPIs**: `pages/admin/dashboard/AdminDashboardPage.tsx`
- **Tabela com badges**: `pages/admin/produtos/AdminProdutosPage.tsx`
- **Carousel de cards**: `pages/usuario/home/InicioPage.tsx`
- **Tabs internas**: `pages/usuario/servicos/ServicosPage.tsx`
- **Modal de confirmação**: `pages/auth/ConfirmacaoLogoutPage.tsx`
- **Telas "sucesso"**: `pages/usuario/agenda/SucessoAgendamentoPage.tsx`

---

## Mapeamento Supabase

A camada `src/repositories/*.ts` assume os **mesmos nomes de tabelas e colunas**
do schema usado pelo app Flutter (`schema.sql` na raiz do projeto Flutter).
Tabelas referenciadas:

- `auth.users` (Supabase Auth)
- `profiles` (com `tipo` ∈ `cliente | profissional | admin`)
- `agendamentos`
- `servicos`, `categorias_servicos`, `profissional_servicos`
- `pacotes_templates`, `pacote_servicos`, `pacotes_contratados`
- `produtos`
- `promocoes`
- `notificacoes`
- `avaliacoes`
- `caixa`, `caixa_movimentos`
- `admin_logs`
- `configuracoes_clinica`

Se algum nome de coluna diferir no seu banco, ajuste o `mapRow` / `select` no
repositório correspondente — toda a UI consome o tipo do modelo TS, então a
mudança fica isolada.

---

## Deploy

```bash
npm run build       # gera dist/
# Vercel:   vercel deploy --prod
# Netlify:  netlify deploy --prod --dir=dist
# S3+CDN:   aws s3 sync dist/ s3://meu-bucket/
```

Como é SPA, configure o host para fazer **fallback de rotas para `/index.html`**
(qualquer 404 servir o `index.html`). Em Vercel/Netlify é automático.

---

## Próximos passos sugeridos

1. **Instalar e rodar** (`npm install && npm run dev`) — login deve funcionar
   imediatamente com as credenciais do seu Supabase.
2. **Migrar primeiro o wizard de agendamento do cliente** (`AgendamentoPage`) —
   é a feature mais usada e dá retorno rápido.
3. **Em seguida, os CRUDs admin** restantes (procedimentos, profissionais, produtos)
   — todos seguem o padrão `AdminClientesPage` + `AdminAddClientePage`.
4. **Por último, os relatórios com gráficos** usando `recharts`.

O Flutter continua funcionando em paralelo enquanto a versão web amadurece —
mesmo banco, mesma autenticação.
