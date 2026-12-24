#!/usr/bin/env bash
# Padroniza ícones ilustrados para public/icons/icones-sistema (DESIGN.md › Ícones ilustrados).
#
# Uso: scripts/icones/padronizar-icone.sh <arquivo.png> [mais.png ...]
#   O nome final vem do arquivo: minúsculas, "_" e espaço viram "-", sem acento
#   ("retorno_cliente.png" -> retorno-cliente.avif).
#
# O que faz, igual para todos (é o que deixa todos do mesmo tamanho):
#   1. corta a borda transparente (pixels com alfa abaixo de 12 contam como vazio);
#   2. centraliza num quadrado com 2% de folga de cada lado;
#   3. reduz para 256x256 e grava AVIF (libaom), o formato mais leve: a cor num quadro (crf 30) e a
#      transparência num segundo quadro de alfa (crf 10), que é como o AVIF guarda o fundo transparente.
#      Alfa abaixo de 4 vira 0 e acima de 251 vira 255, para não sobrar um véu em volta do desenho.
#      (Pedido do usuário em 23/12/2026: todos os ícones em AVIF. Antes era WebP.)
# Precisa do ffmpeg (winget install Gyan.FFmpeg). Se não estiver no PATH, aponte FFMPEG.
set -euo pipefail

FFMPEG="${FFMPEG:-}"
if [ -z "$FFMPEG" ]; then
  if command -v ffmpeg >/dev/null 2>&1; then FFMPEG=ffmpeg
  else FFMPEG=$(ls -d "${LOCALAPPDATA:-}"/Microsoft/WinGet/Packages/Gyan.FFmpeg*/*/bin/ffmpeg.exe 2>/dev/null | head -1)
  fi
fi
[ -n "$FFMPEG" ] || { echo "ffmpeg não encontrado (defina FFMPEG)"; exit 1; }

DESTINO="$(cd "$(dirname "$0")/../.." && pwd)/public/icons/icones-sistema"
[ $# -gt 0 ] || { echo "uso: $0 <arquivo.png> [...]"; exit 1; }

for src in "$@"; do
  base=$(basename "$src"); base=${base%.*}
  nome=$(echo "$base" | iconv -f utf-8 -t ascii//TRANSLIT 2>/dev/null || echo "$base")
  nome=$(echo "$nome" | tr 'A-Z' 'a-z' | sed -E 's/[ _]+/-/g; s/[()]//g; s/[^a-z0-9-]//g; s/-+/-/g; s/^-|-$//g')
  caixa=$("$FFMPEG" -nostdin -hide_banner -i "$src" -vf "format=rgba,alphaextract,bbox=min_val=12" -f null - 2>&1 \
    | grep -o "x1:[0-9]* x2:[0-9]* y1:[0-9]* y2:[0-9]*" | tail -1)
  [ -n "$caixa" ] || { echo "não achei o desenho em $src (imagem sem transparência?)"; exit 1; }
  x1=$(echo "$caixa" | sed 's/.*x1:\([0-9]*\).*/\1/'); x2=$(echo "$caixa" | sed 's/.*x2:\([0-9]*\).*/\1/')
  y1=$(echo "$caixa" | sed 's/.*y1:\([0-9]*\).*/\1/'); y2=$(echo "$caixa" | sed 's/.*y2:\([0-9]*\).*/\1/')
  w=$((x2 - x1 + 1)); h=$((y2 - y1 + 1)); lado=$(( (w > h ? w : h) * 104 / 100 ))
  "$FFMPEG" -nostdin -hide_banner -loglevel error -y -i "$src" \
    -filter_complex "[0]crop=$w:$h:$x1:$y1,format=rgba,pad=$lado:$lado:(ow-iw)/2:(oh-ih)/2:color=black@0,scale=256:256,format=yuva444p,split[cor][a];[a]alphaextract,format=gray,lut=c0='if(lt(val\,4)\,0\,if(gt(val\,251)\,255\,val))',format=gray[alfa]" \
    -map "[cor]" -map "[alfa]" -c:v libaom-av1 -still-picture 1 -crf:v:0 30 -crf:v:1 10 -cpu-used 1 \
    -colorspace bt709 -color_range pc "$DESTINO/$nome.avif"
  rm -f "$DESTINO/$nome.webp"
  echo "ok  $DESTINO/$nome.avif"
done
node "$(dirname "$0")/versoes.mjs"
