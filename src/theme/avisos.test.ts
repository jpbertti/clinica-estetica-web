/**
 * Guarda das regras de avisos (ver DESIGN.md › Avisos e confirmações).
 * - Nada de caixa do navegador: `window.confirm`, `confirm(`, `alert(`, `prompt(` → use <ConfirmDialog> ou confirmar().
 * - Aviso rápido é sempre `toast` (react-hot-toast, desenhado em AppToaster); sem faixa caseira `fixed bottom-…`.
 * - O `<Toaster>` da biblioteca só aparece no AppToaster.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/\.test\.tsx?$/, /[\\/]feedback[\\/]AppToaster\.tsx$/];

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'caixa do navegador (use <ConfirmDialog> ou confirmar())', re: /(^|[^\w.])(window\.)?(confirm|alert|prompt)\(/ },
  { nome: 'aviso caseiro (use toast.success/error)', re: /className="fixed bottom-\S+ left-1\/2[^"]*rounded[^"]*text-white/ },
  { nome: '<Toaster> fora do AppToaster', re: /<Toaster\b/ },
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('regras de avisos', () => {
  it('usa só o aviso rápido e a confirmação do app', () => {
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
