#!/usr/bin/env bash
# Cópia de segurança diária (auditoria de dezembro, P-06): banco e arquivos do
# Storage vão, criptografados, para um S3 fora do Supabase.
#
# Da produção só lê. No cofre:
#   banco/<data>.tar.gz           dump completo, guardado por 30 dias
#   arquivos/<bucket>/...         espelho do Storage de hoje
#   removidos/<data>/<bucket>/... o que foi apagado ou trocado, por 30 dias
# Os 30 dias valem também para a LGPD: foto apagada a pedido da cliente some
# da cópia nesse prazo.
#
# Precisa de: rclone, Supabase CLI, Docker, PROJECT_REF, SUPABASE_ACCESS_TOKEN,
# SUPABASE_DB_PASSWORD e as variáveis de backup-config.sh.
# FORCAR=1 aceita uma queda grande no número de arquivos (veja abaixo).
set -euo pipefail
: "${PROJECT_REF:?}" "${SUPABASE_DB_PASSWORD:?}"

# shellcheck source=scripts/ci/backup-config.sh
source "$(dirname "${BASH_SOURCE[0]}")/backup-config.sh"

GUARDAR=30
DIA=$(date -u +%Y-%m-%d)
RESUMO="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

falhar() { echo "::error::$1"; exit 1; }
# Pasta que ainda não existe no cofre conta como vazia; qualquer outro erro para tudo.
contar() {
  local saida codigo=0
  saida=$(rclone lsf -R --files-only "$1" 2>"$TMP/erro") || codigo=$?
  if [ "$codigo" -eq 3 ]; then echo 0; return; fi
  [ "$codigo" -eq 0 ] || { cat "$TMP/erro" >&2; return 1; }
  printf '%s' "$saida" | grep -c '' || true
}

echo "== Banco: dump da produção (só leitura)"
mkdir "$TMP/banco"
INTERNAS=storage.buckets_vectors,storage.vector_indexes,storage.buckets_analytics
(
  cd "$TMP/banco"
  supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" --role-only -f roles.sql
  supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" -f schema.sql
  supabase db dump --remote="$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD" --data-only --use-copy -x "$INTERNAS" -f data.sql
)
for f in roles.sql schema.sql data.sql; do
  [ -s "$TMP/banco/$f" ] || falhar "$f veio vazio"
done
tar -czf "$TMP/banco.tar.gz" -C "$TMP/banco" .
rclone copyto "$TMP/banco.tar.gz" "cofre:banco/$DIA.tar.gz"
# Lê de volta e abre: só vale a cópia que dá para usar.
rclone copyto "cofre:banco/$DIA.tar.gz" "$TMP/volta.tar.gz"
cmp -s "$TMP/banco.tar.gz" "$TMP/volta.tar.gz" || falhar "O dump lido do cofre é diferente do enviado"

echo "== Arquivos do Storage"
rclone lsf --dirs-only origem: > "$TMP/buckets"
[ -s "$TMP/buckets" ] || falhar "Nenhum bucket na origem: confira a chave S3 do Supabase"
{
  echo "### Cópia de segurança ($DIA)"
  echo
  echo "Banco: $(du -h "$TMP/banco.tar.gz" | cut -f1)"
  echo
  echo "| Bucket | Arquivos |"
  echo "| --- | --- |"
} >> "$RESUMO"

while IFS= read -r bucket <&3; do
  bucket="${bucket%/}"
  antes=$(contar "cofre:arquivos/$bucket")
  agora=$(contar "origem:$bucket")
  # Sumiu mais da metade de uma vez: pode ser acidente, e não limpeza. Para
  # antes de espelhar, para alguém olhar.
  if [ "$antes" -ge 20 ] && [ $((agora * 2)) -lt "$antes" ] && [ "${FORCAR:-0}" != 1 ]; then
    falhar "$bucket caiu de $antes para $agora arquivos. Se foi de propósito, rode com FORCAR=1"
  fi
  # Foto enviada no meio da cópia faz a conferência falhar: tenta de novo.
  conferido=0
  for _ in 1 2 3; do
    rclone sync "origem:$bucket" "cofre:arquivos/$bucket" \
      --backup-dir "cofre:removidos/$DIA/$bucket" --use-server-modtime --update --transfers 8
    if rclone check "origem:$bucket" "cofre:arquivos/$bucket" --size-only; then conferido=1; break; fi
  done
  [ "$conferido" = 1 ] || falhar "$bucket: a cópia não bate com a origem"
  echo "| $bucket | $agora |" >> "$RESUMO"
done 3< "$TMP/buckets"

echo "== Limpeza do que passou de 30 dias"
# A idade vem da pasta com a data, e não do arquivo: a foto apagada hoje pode
# ter sido copiada há um ano.
limite=$(date -u -d "-$GUARDAR days" +%Y-%m-%d)
apagar_antigos() {
  local item data
  rclone lsf "cofre:$1" > "$TMP/itens" 2>"$TMP/erro" || { [ $? -eq 3 ] && return 0; cat "$TMP/erro" >&2; return 1; }
  while IFS= read -r item <&4; do
    data="${item:0:10}"
    [[ "$data" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$data" < "$limite" ]] || continue
    if [[ "$item" == */ ]]; then rclone purge "cofre:$1/${item%/}"; else rclone deletefile "cofre:$1/$item"; fi
  done 4< "$TMP/itens"
}
apagar_antigos banco
apagar_antigos removidos
echo "Cópia de segurança concluída."
