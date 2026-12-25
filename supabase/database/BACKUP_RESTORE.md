# Backup & Restore — Runbook

Procedimento de **backup** do banco (Supabase/Postgres) e, principalmente, de
**teste de restauração** — porque backup que nunca foi restaurado não é backup.

> Regra de ouro: **nunca** restaure por cima de produção. O teste de restore é
> sempre feito num banco **descartável** (local ou um projeto Supabase de staging).

---

## 0. Situação em 07/12/2026 (projeto lembre, `hbvhrnapsfgvbiiiecgd`)

- **PITR: desligado** (`supabase backups list` responde `pitr_enabled: false`).
  A lista de backups do Supabase também está **vazia**, sinal de plano gratuito.
  Ligar o PITR exige o plano Pro e o add-on de PITR (pago). Até lá, a única
  cópia restaurável é o dump próprio.
- **Teste de restauração automático:** `.github/workflows/restauracao.yml` roda
  toda segunda (06:00 de Brasília) e quando disparado à mão (Actions → *Teste de
  restauração* → *Run workflow*). O script `scripts/ci/teste-restauracao.sh`:
  1. faz o dump da produção com `supabase db dump` (papéis, schema e dados), só leitura;
  2. sobe um Supabase descartável com Postgres 17 (o mesmo da produção) dentro do runner;
  3. restaura com `psql --single-transaction` e `session_replication_role = replica`;
  4. confere, tabela por tabela, as linhas do dump contra as restauradas, e falha se alguma diferir.

  O resumo da execução mostra tabelas, linhas, clínicas e o tempo. O dump é
  apagado no fim e **não** vira artefato, porque tem dados de clientes.
  Ficam de fora só as tabelas internas do Storage de vetores e analytics
  (`storage.buckets_vectors`, `storage.vector_indexes`, `storage.buckets_analytics`),
  que o app não usa e que o usuário `postgres` não grava num projeto novo.
- **Cópia de segurança diária (P-06, dez/2026):** `.github/workflows/backup.yml`
  guarda o banco **e os arquivos** (fotos, comprovantes, logos) fora do Supabase.
  Só começa a valer depois da configuração do item 0.1.

### 0.1 Ligar a cópia diária (uma vez só)

1. Crie um bucket **privado** num S3 fora do Supabase (Cloudflare R2 ou Backblaze B2)
   e uma chave de acesso que só enxergue esse bucket (ler, gravar e apagar).
2. No Supabase, em Storage → S3 Configuration, crie um par de chaves e anote a região.
   Essa chave abre todos os arquivos: use só no GitHub.
3. No GitHub, em Settings → Secrets and variables → Actions, crie os secrets:

   | Secret | O que é |
   |---|---|
   | `SUPABASE_S3_REGION`, `SUPABASE_S3_KEY_ID`, `SUPABASE_S3_SECRET` | do passo 2 |
   | `BACKUP_S3_ENDPOINT` | endereço do destino, com `https://` |
   | `BACKUP_S3_BUCKET`, `BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET` | do passo 1 |
   | `BACKUP_SENHA` | senha longa que criptografa a cópia |

   **Guarde a `BACKUP_SENHA` também fora do GitHub.** Sem ela ninguém abre a cópia.
4. Actions → *Cópia de segurança* → *Run workflow*. O resumo mostra quantos arquivos foram.

O que fica no destino, tudo criptografado (conteúdo e nomes):
`banco/<data>.tar.gz` por 30 dias, `arquivos/` com o espelho de hoje e
`removidos/<data>/` com o que foi apagado ou trocado, também por 30 dias. Uma foto
apagada a pedido da cliente some da cópia nesse prazo.
Se mais da metade dos arquivos de um bucket sumir de um dia para o outro, a cópia
para e avisa, sem mexer no que está guardado.

### 0.2 Restaurar da cópia

Com o `rclone` instalado e as mesmas variáveis no terminal:

```bash
source scripts/ci/backup-config.sh
rclone lsf cofre:banco                                  # dumps disponíveis
rclone copy cofre:banco/2026-12-25.tar.gz .             # baixa um dump (roles, schema e data .sql)
rclone copy "cofre:arquivos/antes-depois/<clinica>/<cliente>" ./fotos   # só as fotos de uma cliente
rclone copy cofre:arquivos/antes-depois ./antes-depois  # o bucket inteiro
```

Fotos voltam para o Supabase com `rclone copy <pasta> origem:antes-depois/...`. Isso
grava na produção: confira a pasta antes. O banco volta na ordem `roles.sql`,
`schema.sql`, `data.sql`, sempre num projeto novo (item 4).

## 1. O que já existe (Supabase)

O Supabase mantém backups automáticos do projeto (diários; a retenção depende do
plano). Isso é o "ponto de partida", **não** substitui um backup próprio +
teste de restore sob seu controle.

Pré‑requisitos para os scripts abaixo:
- **Supabase CLI** instalada (`npm i -g supabase`) e logada (`supabase login`).
- **Postgres client tools** (`pg_dump`, `pg_restore`, `psql`) no PATH — vêm com o
  Postgres ou com o `libpq`.
- A **connection string** do banco (Supabase → Project Settings → Database →
  Connection string / URI).

Defina a variável de ambiente com a URI (não commitar):

```powershell
# PowerShell (Windows)
$env:SUPABASE_DB_URL = "postgresql://postgres:SENHA@db.<ref>.supabase.co:5432/postgres"
```

---

## 2. Backup (dump)

Gera um dump comprimido com data no nome, em `./backups/`.

```powershell
# na raiz do projeto
./scripts/db-backup.ps1
```

O script roda, por baixo:

```bash
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges -f backups/backup_<timestamp>.dump
```

- `--format=custom` permite restauração seletiva e paralela com `pg_restore`.
- `--no-owner --no-privileges` evita conflitos de roles ao restaurar em outro banco.
- Guarde os arquivos `.dump` num local **fora** do Supabase (ex.: storage de objetos,
  Google Drive, S3). Mantenha pelo menos os **últimos 7 diários + 4 semanais**.

### Agendamento (sugestão)
- **Diário** automático: cron/agendador chamando o `db-backup.ps1` (ou um GitHub
  Action com secret `SUPABASE_DB_URL`).
- Manter cópia **off-site** (provedor diferente do banco).

---

## 3. Teste de restauração (o passo que valida o backup)

Restaura o último dump num **banco descartável** e roda validações. Duas opções:

### Opção A — Postgres local via Docker (recomendado, isolado)

```powershell
./scripts/db-restore-test.ps1 -DumpFile backups/backup_<timestamp>.dump
```

O script:
1. Sobe um Postgres temporário em Docker (`postgres:17`, o mesmo da produção, porta 5433).
2. Roda `pg_restore` do dump nesse banco.
3. Executa **queries de validação** (contagem de tabelas e de algumas tabelas‑chave).
4. Derruba e remove o container ao final.

### Opção B — Supabase local

```bash
supabase start                 # sobe stack local
# restaura no banco local (porta padrão 54322)
pg_restore --no-owner --no-privileges -d "postgresql://postgres:postgres@127.0.0.1:54322/postgres" backups/backup_<timestamp>.dump
supabase stop
```

### Checklist do teste de restore (marcar a cada execução)
- [ ] `pg_restore` terminou **sem erros** (avisos de role/owner são aceitáveis).
- [ ] Nº de tabelas em `public` é o esperado (ver query abaixo).
- [ ] Tabelas‑chave têm linhas: `clinicas`, `perfis`, `agendamentos`, `servicos`.
- [ ] RLS continua **habilitada** nas tabelas sensíveis.
- [ ] Funções/RPCs existem (ex.: `get_pagamento_config_publico`, `registrar_consentimento`).
- [ ] Data/hora do dump anotada + quem testou + resultado (OK/Falhou).

Queries de validação:

```sql
-- nº de tabelas em public
select count(*) from information_schema.tables where table_schema = 'public';

-- linhas em tabelas-chave
select 'clinicas' t, count(*) from public.clinicas
union all select 'perfis', count(*) from public.perfis
union all select 'agendamentos', count(*) from public.agendamentos
union all select 'servicos', count(*) from public.servicos;

-- RLS habilitada?
select relname, relrowsecurity from pg_class
where relname in ('agendamentos','perfis','pagamentos_config','consentimentos');
```

---

## 4. Restauração REAL (recuperação de desastre)

Só em caso de perda de dados. Recomendado abrir ticket no Supabase para
**Point‑in‑Time Recovery** quando disponível. Restauração manual a partir do dump:

1. **Pare a aplicação** (evita escrita durante o restore) ou coloque em manutenção.
2. Restaure num **projeto novo/limpo** e só então aponte a aplicação para ele
   (mais seguro que sobrescrever o atual):
   ```bash
   pg_restore --no-owner --no-privileges -d "$NEW_DB_URL" backups/backup_<timestamp>.dump
   ```
3. Rode as validações do item 3.
4. Atualize a env da aplicação (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`) e
   os secrets das Edge Functions para o novo projeto.

---

## 5. Registro dos testes (preencher)

| Data do teste | Dump usado | Resultado | Responsável | Observações |
|---|---|---|---|---|
| 07/12/2026 | `supabase db dump` da produção (GitHub Actions) | ✅ 93 tabelas, 721 linhas conferidas; restauração em 1 s | CI (`restauracao.yml`) | Primeira execução. Daqui em diante, o histórico fica nas execuções do workflow |
