#!/usr/bin/env bash
# Prova que supabase/database/estrutura_completa.sql monta do zero o mesmo banco das
# migrations. Roda só no banco local do CI (nunca em produção).
#   1. banco com as migrations  -> dump do schema public (A)
#   2. banco vazio + estrutura_completa.sql -> seed -> supabase/tests -> dump (B)
#   3. A e B precisam ser iguais.
set -euo pipefail

DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
OUT="${RUNNER_TEMP:-/tmp}/estrutura"
mkdir -p "$OUT"

dump() {
  # Schema public com GRANTs; sem dono (o dono muda conforme quem rodou).
  pg_dump "$DB_URL" --schema-only --schema=public --no-owner \
    | grep -v '^-- Dumped \(from\|by\)' \
    | grep -v '^\\\(un\)\?restrict ' > "$1"
}

echo "::group::1. Banco com as migrations"
supabase db start
dump "$OUT/migrations.sql"
supabase stop --no-backup
echo "::endgroup::"

echo "::group::2. Banco vazio + estrutura_completa.sql"
mv supabase/migrations "$OUT/migrations-originais"
mkdir supabase/migrations
trap 'rm -rf supabase/migrations; mv "$OUT/migrations-originais" supabase/migrations' EXIT
supabase db start
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f supabase/database/estrutura_completa.sql
dump "$OUT/estrutura.sql"
echo "::endgroup::"

echo "::group::3. Seed e testes sobre o estrutura_completa"
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f scripts/dev/seed_demo.sql
bash scripts/ci/testes-banco.sh
echo "::endgroup::"

echo "4. Schema igual ao das migrations?"
if diff -u "$OUT/migrations.sql" "$OUT/estrutura.sql" > "$OUT/diff.txt"; then
  echo "ok: estrutura_completa.sql monta o mesmo schema public das migrations"
else
  echo "::error::estrutura_completa.sql difere das migrations (veja o diff abaixo)"
  head -n 300 "$OUT/diff.txt"
  exit 1
fi
