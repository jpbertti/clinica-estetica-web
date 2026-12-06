# Backup & Restore — Runbook

Procedimento de **backup** do banco (Supabase/Postgres) e, principalmente, de
**teste de restauração** — porque backup que nunca foi restaurado não é backup.

> Regra de ouro: **nunca** restaure por cima de produção. O teste de restore é
> sempre feito num banco **descartável** (local ou um projeto Supabase de staging).

---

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
1. Sobe um Postgres temporário em Docker (`postgres:16`, porta 5433).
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
| | | | | |
