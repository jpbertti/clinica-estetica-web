/**
 * Guarda da regra de cores (ver DESIGN.md › Cores e tipografia).
 * Nenhuma cor escrita direto na tela: só classes da paleta (`text-primary`, `bg-status-warning-light`…)
 * ou, onde classe não serve (gráfico, canvas, estilo condicional), as constantes de `src/theme/tokens.ts`.
 *
 * Exceções: a própria pasta theme/, a landing (etapa 5), folhas de impressão, as bandeiras do
 * seletor de idioma, a prévia do WhatsApp nos lembretes e as folhas de estilo da assinatura
 * (que montam as variáveis a partir dos tokens).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [
  /[\\/]theme[\\/]/,
  /[\\/]landing[\\/]/,
  /Print\.tsx$/,
  /\.test\.tsx?$/,
  /LanguageSwitcher\.tsx$/,
  /AdminLembretesPage\.tsx$/,
  /assinaturaStyles\.ts$/,
  /escolherPlanoStyles\.ts$/,
];

const PALETA_TAILWIND =
  /\b(text|bg|border|ring|fill|stroke|divide|outline|from|via|to)-(red|green|blue|yellow|orange|amber|gray|slate|zinc|emerald|rose|pink|purple|indigo|sky|teal|lime|neutral|stone|violet|cyan|fuchsia)-\d{2,3}\b/;

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'cor hex escrita na tela (use a paleta)', re: /['"`(\s:[]#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/ },
  { nome: 'rgb/rgba escrito na tela (use a paleta)', re: /\brgba?\(\s*\d/ },
  { nome: 'cor local (importe de @/theme/tokens)', re: /^const COLOR_[A-Z0-9_]+\s*=/ },
  { nome: 'cor crua do Tailwind (use a paleta)', re: PALETA_TAILWIND },
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('regra de cores', () => {
  it('só usa as cores da paleta', () => {
    const erros: string[] = [];
    for (const f of arquivos(SRC)) {
      if (IGNORAR.some((r) => r.test(f))) continue;
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          for (const { nome, re } of REGRAS) {
            if (re.test(linha)) erros.push(`${path.relative(SRC, f)}:${i + 1}  ${nome}`);
          }
        });
    }
    expect(erros, `Fora da regra (DESIGN.md):\n${erros.join('\n')}`).toEqual([]);
  });
});
