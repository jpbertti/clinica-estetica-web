/**
 * Guarda da landing (6.19). As outras guardas de tema deixam a landing de fora;
 * esta cobre o que vale para ela também:
 * - Altura de tela em `dvh`/`svh`, nunca `vh` nem `h-screen`/`min-h-screen`:
 *   no celular, `vh` conta a barra do navegador e corta o fim da seção.
 * - Tamanho de fonte só da escala (text-xs … text-5xl), nada de `text-[15px]`
 *   nem `text-[1.4rem]`.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const PASTAS = [path.join(SRC, 'pages', 'landing'), path.join(SRC, 'components', 'landing')];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'altura em vh (use dvh ou svh)', re: /\d(\.\d+)?vh\b|\b(min-|max-)?h-screen\b/g },
  { nome: 'tamanho de fonte fora da escala', re: /\btext-\[\d+(\.\d+)?(px|rem)\]/g },
];

describe('landing', () => {
  const lista = PASTAS.flatMap(arquivos);

  it('encontra os arquivos da landing', () => {
    expect(lista.length).toBeGreaterThan(0);
  });

  for (const { nome, re } of REGRAS) {
    it(`sem ${nome}`, () => {
      const achados: string[] = [];
      for (const f of lista) {
        readFileSync(f, 'utf8').split('\n').forEach((linha, i) => {
          for (const m of linha.matchAll(re)) achados.push(`${path.relative(SRC, f)}:${i + 1}  ${m[0]}`);
        });
      }
      expect(achados).toEqual([]);
    });
  }
});
