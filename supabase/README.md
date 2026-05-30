# Supabase — Migrations versionadas

Esta pasta passa a ser a **fonte de verdade** do schema do banco, versionada no
git e aplicável de forma reprodutível com a Supabase CLI.

> Antes, todo SQL era colado à mão no SQL Editor (pasta `database/`). Isso não é
> reprodutível e diverge fácil entre ambientes. A partir de agora, **toda mudança
> de schema vira um arquivo de migration aqui**.

## Estrutura

```
supabase/
├── config.toml          # config da CLI (project ref, etc.)
├── migrations/          # migrations versionadas (aplicadas em ordem por timestamp)
│   └── <timestamp>_<descricao>.sql
└── seed.sql             # dados de seed para ambiente local/dev (opcional)
```

## Pré-requisitos

```bash
npm install -g supabase   # ou: npx supabase ...
supabase login
supabase link --project-ref SEU_PROJECT_REF
```

## Fluxo de trabalho

### Criar uma nova migration

```bash
supabase migration new nome_da_mudanca
# cria supabase/migrations/<timestamp>_nome_da_mudanca.sql — edite o SQL nele
```

Escreva o SQL **idempotente** sempre que possível (`create table if not exists`,
`add column if not exists`, `drop ... if exists` antes de `create`).

### Aplicar em produção/staging

```bash
supabase db push           # aplica as migrations pendentes no banco linkado
```

### Resetar o banco local (dev)

```bash
supabase db reset          # recria do zero aplicando todas as migrations + seed.sql
```

### Gerar uma migration a partir de mudanças feitas no Studio

```bash
supabase db diff -f nome_da_mudanca   # captura o diff e cria a migration
```

## Migração dos SQLs antigos (`database/`)

Os arquivos abaixo já existiam em `database/` e foram consolidados como a
**migration base** (`0000_baseline.sql`) — ela representa o schema atual.
Os arquivos originais continuam em `database/` apenas como referência histórica
e **não devem mais ser editados** — toda alteração nova vira uma migration aqui.

Ordem histórica (já refletida no baseline):

1. `estrutura_completa.sql` — schema canônico (tabelas, RLS, funções, triggers)
2. `migration_detalhes_clinica.sql`
3. `migration_endereco_estruturado.sql`
4. `migration_sync_endereco_clinica.sql`
5. `migration_dashboard_atividades.sql`
6. `migration_notificacoes_rls.sql`
7. `migration_log_completo.sql`
8. `migration_produto_codigo_barras.sql`

> ⚠️ **Importante:** se o banco de produção já tem essas mudanças aplicadas (via
> SQL Editor), **NÃO rode o baseline por cima**. Use a CLI para "marcar" o
> baseline como já aplicado:
> ```bash
> supabase migration repair --status applied 0000
> ```
> A partir daí, só novas migrations (`0001+`) serão aplicadas.

## Convenções

- Nome: `NNNN_descricao_curta.sql` (ex.: `0001_add_codigo_barras_produtos.sql`).
- SQL idempotente — pode rodar mais de uma vez sem quebrar.
- Schema canônico de leitura continua sendo `database/estrutura_completa.sql`
  (mantê-lo em sincronia ao criar migrations).
