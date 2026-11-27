#!/usr/bin/env bash
# ============================================================================
# Roda os testes do banco (supabase/tests/*.sql) contra um Postgres local.
#
# Cada arquivo roda numa transação e termina com um erro proposital
# "RESULTADO: N teste(s), M falha(s)", que desfaz os dados de teste.
# O arquivo passa quando a mensagem traz "0 falha(s)".
#
# Uso (com o banco local de pé e o seed demo carregado):
#   DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres scripts/ci/testes-banco.sh
# ============================================================================
set -uo pipefail

DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
falhou=0

for f in supabase/tests/*.sql; do
  saida="$(psql "$DB_URL" -X -q -f "$f" 2>&1)"
  resultado="$(printf '%s\n' "$saida" | grep -m1 'RESULTADO:' || true)"
  if [[ -z "$resultado" ]]; then
    echo "::error file=$f::Não terminou com RESULTADO (erro antes do fim do teste)"
    echo "Primeiro erro:"
    printf '%s\n' "$saida" | grep -m1 -A3 'ERROR' || true
    echo "Final da saída:"
    printf '%s\n' "$saida" | tail -n 20
    falhou=1
  elif [[ "$resultado" =~ RESULTADO:\ ([0-9]+)\ teste\(s\),\ 0\ falha\(s\) ]]; then
    echo "ok   $f  (${BASH_REMATCH[1]} testes)"
  else
    echo "::error file=$f::$resultado"
    printf '%s\n' "$saida" | sed -n '/RESULTADO:/,$p' | head -n 40
    falhou=1
  fi
done

exit "$falhou"
