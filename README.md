# Lembrê

[![CI](https://github.com/jpbertti/clinica-estetica-web/actions/workflows/ci.yml/badge.svg)](https://github.com/jpbertti/clinica-estetica-web/actions/workflows/ci.yml)

Sistema de agendamento e gestão para clínicas de estética: reserva online, agenda da equipe, prontuário, caixa, pacotes, orçamentos e assinatura do próprio Lembrê. Em produção em [lembre.app.br](https://lembre.app.br).

Há quatro perfis: cliente, profissional, admin da clínica e super admin. O que cada um faz, e o que falta, está em [FEATURES.md](FEATURES.md).

| Documento | Para quê |
|---|---|
| [FEATURES.md](FEATURES.md) | O que o app faz hoje e o que falta |
| [DESIGN.md](DESIGN.md) | Regras de design: cores, espaçamento, componentes, movimento |
| [supabase/README.md](supabase/README.md) | Como criar e aplicar migrations |
| [supabase/database/BACKUP_RESTORE.md](supabase/database/BACKUP_RESTORE.md) | Backup diário e restauração |
| [e2e/README.md](e2e/README.md) | Testes de ponta a ponta |
| [scripts/dev/README.md](scripts/dev/README.md) | Dados fictícios para desenvolver |

---

## Stack

- **Tela:** React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query (dados do servidor) e Zustand (sessão e configuração da clínica).
- **Servidor:** Supabase, com Postgres 17, Auth, Storage e Edge Functions em Deno. As permissões valem no banco (RLS e funções), não só na tela.
- **Cobrança:** Asaas, tanto na assinatura do Lembrê quanto nos pagamentos online de cada clínica.
- **Hospedagem:** Vercel. O `vercel.json` traz o CSP e manda qualquer rota para o `index.html`.

---

## Como rodar

```bash
npm install
cp .env.example .env     # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev              # http://localhost:5173
```

O caminho seguro é apontar o `.env` para um Supabase local, com dados fictícios. Precisa do Docker e da [Supabase CLI](https://supabase.com/docs/guides/local-development):

```bash
supabase start                                       # mostra a URL e a anon key locais
psql "$DB_URL" -X -q -f scripts/dev/seed_demo.sql    # clínicas e pessoas de mentira
```

O seed é só para o banco local. Não desenvolva apontando para o banco de produção: ele tem dados de verdade.

## Scripts

```bash
npm run dev            # servidor de desenvolvimento
npm run build          # confere os tipos e gera dist/
npm run preview        # abre o build
npm run typecheck      # confere os tipos
npm run lint           # ESLint
npm run test           # Vitest, acompanhando as mudanças
npm run test:run       # Vitest, uma vez
npm run test:coverage  # Vitest com cobertura
npm run types:gen      # gera src/types/database.ts a partir do projeto linkado
```

---

## Estrutura do projeto

```
src/
├── main.tsx          # entrada
├── routes/           # rotas e guardas por perfil
├── pages/            # telas: admin, profissional, usuario (cliente), publico, super, auth, landing, legal, status
├── features/         # partes de tela e regras por assunto (agenda, evolucao, financeiro, orcamentos...)
├── components/       # ui (base), common, agenda, layouts
├── repositories/     # única camada que fala com o Supabase
├── stores/           # sessão e configuração da clínica (Zustand)
├── i18n/             # textos em português e inglês
├── theme/            # cores e testes que guardam as regras do projeto
├── security/, edge/  # testes de segurança e das Edge Functions
└── types/            # tipos do app e do banco
supabase/
├── migrations/       # fonte de verdade do banco, em ordem de data
├── database/         # estrutura_completa.sql (o banco inteiro num arquivo) e o guia de backup
├── functions/        # Edge Functions: index.ts liga as peças, handler.ts tem a regra e é testado
└── tests/            # testes do banco em SQL
e2e/                  # testes de ponta a ponta
api/                  # função da Vercel
```

### Regras da casa

- Tela não importa `@/lib/supabase`: passa por um repositório.
- Texto visível fica em `src/i18n`, nos dois idiomas.
- Mudança no banco é uma migration nova. A mesma mudança entra em `supabase/database/estrutura_completa.sql` e em `src/types/database.ts`.
- Função do banco avisa erro com `public.msg('codigo')`, com o texto em `mensagens_sistema`.
- Pagamento só vale quando o webhook do Asaas confirma. A tela nunca decide isso.

Boa parte dessas regras tem teste em `src/theme` e `src/i18n`, então o CI acusa quando uma é quebrada.

### Idioma dos identificadores

O código é escrito em **português**: variáveis, funções, tipos, campos, componentes e arquivos novos. O banco já usa português na maior parte das tabelas, colunas e funções, e o código segue o mesmo idioma para que o nome no TypeScript bata com o nome na coluna.

- **Ficam como estão** os termos do React e das bibliotecas: `useState`, `useEffect`, `props`, `children`, `onClick`, `className`, `queryKey`, `dataKey` e afins. Os hooks próprios seguem o padrão `use` + nome em português (`useEvento`, `useT`).
- **Código antigo** em inglês passa para o português quando for mexido; não precisa de PR só para renomear.
- **Chaves de i18n** seguem `area.item`, com a área por inteiro e em português (`navegacao.dashboard`, `adminRelatorios.sum.totalRevenue`), nunca abreviada (`nav.`, `arep.`). Área nova entra na lista de `src/i18n/namespaces.test.ts`. O item depois do ponto ainda pode estar em inglês e passa para o português quando for mexido.
- Os exemplos citados na auditoria já foram trocados (`utils/format.ts`: `moeda`, `dataBR`, `mascaraTelefone`, `cpfValido`, …; campos dos relatórios: `receitaTotal`, `ticketMedio`, `taxaAusencia`, …). O teste `src/theme/idioma-identificadores.test.ts` impede que esses nomes voltem.

---

## Testes

- **Tela, regras e Edge Functions:** `npm run test:run`.
- **Banco:** `DB_URL=... bash scripts/ci/testes-banco.sh`, num banco local com as migrations e o seed. Cada arquivo de `supabase/tests` roda numa transação que é desfeita no fim.
- **Ponta a ponta:** veja [e2e/README.md](e2e/README.md).

## CI/CD

`.github/workflows/ci.yml` roda em todo push e PR para `main`: tipos, lint, testes com cobertura, build, tipos das Edge Functions, testes do banco e do Auth, conferência da `estrutura_completa.sql` e os fluxos de ponta a ponta. Os secrets `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` do repositório servem ao build.

Juntar um PR na `main` publica o site sozinho, pela Vercel. O banco não sobe junto. Quando o PR traz migration:

1. faça o backup do banco antes de juntar;
2. junte o PR num horário calmo e espere o CI da `main` ficar verde;
3. rode logo o **Deploy do Supabase**. Entre a publicação do site e esse passo, telas que usam funções novas do banco podem dar erro.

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

`.github/workflows/backup.yml` copia o banco e os arquivos todos os dias. Precisa dos secrets descritos em [BACKUP_RESTORE.md](supabase/database/BACKUP_RESTORE.md).

---

## Observabilidade (opcional)

Sentry e PostHog ligam **só** se as envs estiverem definidas (veja `.env.example`).
Sem elas ficam desligados e o app roda normal. Funções de apoio:

- `src/lib/monitoring.ts`: `captureError()`, `setMonitoringUser()`
- `src/lib/analytics.ts`: `track(evento, props)`, `identifyUser()`
- `src/components/common/ErrorBoundary.tsx`: captura erros de render (envolve o app)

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
- **UptimeRobot** (plano grátis, desde 09/12): confere as mesmas duas URLs a cada
  5 minutos e manda e-mail ao titular da conta quando uma delas cai.
