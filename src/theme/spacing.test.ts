/**
 * Guarda da regra de espaçamento (ver DESIGN.md).
 * Falha se algum componente usar espaçamento fora da grade de 4px:
 * passos 2.5 / 3.5 / 7 / 9 / 11 / 14 do Tailwind ou valores avulsos em px/rem
 * (ex.: `py-[14px]`) em padding, margin, gap e space-*.
 *
 * Exceções: a landing (redesenho na etapa 5) e os layouts de impressão (A4).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const IGNORAR = [/[\\/]landing[\\/]/, /Print\.tsx$/];

const PROIBIDO =
  /(?<![\w-])-?(?:sm:|md:|lg:|xl:)?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-y|space-x)-(?:2\.5|3\.5|7|9|11|14|\[[\d.]+(?:px|rem)\])(?![\w.-])/g;

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

describe('regra de espaçamento', () => {
  it('não usa espaçamento fora da grade de 4px', () => {
    const erros: string[] = [];
    for (const f of arquivos(SRC)) {
      if (IGNORAR.some((r) => r.test(f))) continue;
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          for (const m of linha.matchAll(PROIBIDO)) {
            erros.push(`${path.relative(SRC, f)}:${i + 1}  ${m[0]}`);
          }
        });
    }
    expect(erros, `Espaçamento fora da regra (DESIGN.md):\n${erros.join('\n')}`).toEqual([]);
  });
});
