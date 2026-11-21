/**
 * Guarda dos ajustes finos (ver DESIGN.md › Ajustes finos).
 * - Altura dinâmica: `dvh` no lugar de `vh` / `h-screen` (a barra do navegador do celular não corta a tela).
 * - Degradê sempre em OKLCH: `linear-gradient(… in oklch, …)` (as classes bg-gradient-to-* já vêm assim).
 * - Escuro com profundidade: verde chapado em degradê feito à mão vira `.surface-dark`.
 * - Ícone no peso do texto: nada de `strokeWidth` no ícone; use `[--icon-stroke:N]` só se precisar.
 * - Raio concêntrico: contêiner arredondado com folga pequena (p-0.5/p-1) usa `.concentric`.
 * - Pontas com máscara: faixa que rola para o lado usa `.fade-x`.
 *
 * Exceções: a landing (etapa 5), folhas de impressão e a prévia do WhatsApp nos lembretes.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/[\\/]landing[\\/]/, /Print\.tsx$/, /\.test\.tsx?$/, /AdminLembretesPage\.tsx$/];

const REGRAS: { nome: string; re: RegExp; exceto?: RegExp }[] = [
  { nome: 'altura com vh (use dvh: min-h-dvh, max-h-[90dvh])', re: /\b(min-h|max-h|h)-screen\b|\d+vh\b/ },
  {
    // Ficam livres: máscara (só opacidade), padrão repetido (QR) e cor sólida `gradient(#fff 0 0)`.
    // Degradê quebrado em linhas (`gradient(` no fim da linha) escapa da guarda: confira à mão.
    nome: 'degradê fora do OKLCH (escreva "in oklch")',
    re: /(?<!repeating-)(linear|radial|conic)-gradient\((?!\s*$)(?![^)]*\bin oklch\b)(?!#fff 0 0\))/,
    exceto: /mask(-image)?\s*:/,
  },
  { nome: 'verde em degradê feito à mão (use .surface-dark)', re: /gradient\([^)]*\$\{COLOR_PRIMARY/ },
  { nome: 'strokeWidth no ícone (o traço segue o peso do texto)', re: /\bstrokeWidth=/, exceto: /<(Line|Area|Bar|Pie|Radar|Cell)\b/ },
  {
    nome: 'contêiner arredondado com folga pequena sem .concentric',
    re: /className="[^"]*\brounded-(lg|xl|2xl)\b[^"]*\bp-(0\.5|1)\b[^"]*"/,
    exceto: /\bconcentric\b|\bicon-btn\b|\brounded-full\b/,
  },
  { nome: 'faixa que rola sem ponta (use fade-x)', re: /\bno-scrollbar\b[^"']*\boverflow-x-auto\b|\boverflow-x-auto\b[^"']*\bno-scrollbar\b/, exceto: /\bfade-x\b/ },
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.(tsx?|css)$/.test(p) ? [p] : [];
  });
}

describe('ajustes finos', () => {
  it('dvh, degradê em OKLCH, ícone no peso do texto, raio concêntrico e pontas', () => {
    const erros: string[] = [];
    for (const f of arquivos(SRC)) {
      if (IGNORAR.some((r) => r.test(f))) continue;
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          for (const { nome, re, exceto } of REGRAS) {
            if (re.test(linha) && !(exceto && exceto.test(linha))) {
              erros.push(`${path.relative(SRC, f)}:${i + 1}  ${nome}`);
            }
          }
        });
    }
    expect(erros, `Fora da regra (DESIGN.md › Ajustes finos):\n${erros.join('\n')}`).toEqual([]);
  });
});
