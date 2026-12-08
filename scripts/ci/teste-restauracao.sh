#!/usr/bin/env bash
# Teste de restauração (8.3): faz o dump do banco de produção, restaura num
# Supabase local descartável e confere, tabela por tabela, se o número de
# linhas restauradas bate com o do dump. Backup que nunca foi restaurado não
# é backup.
#
# Nunca escreve na produção: só lê (db dump). O dump fica numa pasta
# temporária do runner e é apagado no fim; nada vira artefato, porque tem
# dados de clientes.
#
# Precisa de: PROJECT_REF, SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD,
# Supabase CLI, Docker e psql.
set -euo pipefail
: "${PROJECT_REF:?}" "${SUPABASE_DB_PASSWORD:?}"

TMP=$(mktemp -d)
ALVO="$TMP/alvo"
PORTA=54422
URL="postgresql://postgres:postgres@127.0.0.1:$PORTA/postgres"
RESUMO="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

limpar() {
  supabase stop --workdir "$ALVO" --no-backup >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpar EXIT

echo "== Dump da produção (só leitura)"
cd "$TMP"
supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" --role-only -f roles.sql
supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" -f schema.sql
# Tabelas internas do Storage para vetores e analytics: o usuário postgres não
# grava nelas num projeto novo, e o app não as usa.
INTERNAS=storage.buckets_vectors,storage.vector_indexes,storage.buckets_analytics
supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" --data-only --use-copy -x "$INTERNAS" -f data.sql
for f in roles.sql schema.sql data.sql; do
  test -s "$f" || { echo "::error::$f veio vazio"; exit 1; }
done

echo "== Banco descartável (Postgres 17, como a produção)"
mkdir -p "$ALVO/supabase"
cat > "$ALVO/supabase/config.toml" <<EOF
project_id = "teste-restauracao"
[db]
port = $PORTA
major_version = 17
EOF
supabase db start --workdir "$ALVO"

echo "== Restauração"
inicio=$(date +%s)
psql "$URL" -X -q -v ON_ERROR_STOP=1 --single-transaction \
  -f roles.sql \
  -f schema.sql \
  -c 'SET session_replication_role = replica' \
  -f data.sql >/dev/null
duracao=$(( $(date +%s) - inicio ))

echo "== Conferência: linhas no dump x linhas restauradas"
# Conta as linhas de cada bloco COPY do dump: "COPY tabela (...) FROM stdin;" até "\.".
awk '
  /^COPY / { tabela = $2; n = 0; dentro = 1; next }
  dentro && /^\\\.$/ { print tabela "\t" n; dentro = 0; next }
  dentro { n++ }
' data.sql > esperado.tsv

tabelas=0; linhas=0; diferentes=""
while IFS=$'\t' read -r tabela esperado; do
  real=$(psql "$URL" -X -A -t -c "SELECT count(*) FROM $tabela")
  tabelas=$((tabelas + 1)); linhas=$((linhas + esperado))
  if [ "$real" != "$esperado" ]; then
    diferentes="$diferentes\n| \`$tabela\` | $esperado | $real |"
  fi
done < esperado.tsv

clinicas=$(psql "$URL" -X -A -t -c "SELECT count(*) FROM public.clinicas")
publicas=$(psql "$URL" -X -A -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
funcoes=$(psql "$URL" -X -A -t -c "SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace")

{
  echo "### Teste de restauração ($(date -u +%Y-%m-%d))"
  echo
  echo "| Item | Valor |"
  echo "| --- | --- |"
  echo "| Tabelas conferidas | $tabelas |"
  echo "| Linhas restauradas | $linhas |"
  echo "| Tabelas em public | $publicas |"
  echo "| Funções em public | $funcoes |"
  echo "| Clínicas | $clinicas |"
  echo "| Tempo da restauração | ${duracao}s |"
} >> "$RESUMO"

if [ -n "$diferentes" ]; then
  { echo; echo "**Contagens diferentes:**"; echo; echo "| Tabela | No dump | Restauradas |"; echo "| --- | --- | --- |"; echo -e "$diferentes"; } >> "$RESUMO"
  echo "::error::Contagem diferente em alguma tabela (veja o resumo)."; exit 1
fi
if [ "$tabelas" -eq 0 ] || [ "$clinicas" -eq 0 ]; then
  echo "::error::Restauração sem dados (tabelas: $tabelas, clínicas: $clinicas)."; exit 1
fi
echo "Restauração conferida: $tabelas tabelas, $linhas linhas, ${duracao}s."
