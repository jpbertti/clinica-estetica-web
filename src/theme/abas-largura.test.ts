/**
 * Guarda das abas (ver DESIGN.md › Abas). Toda faixa de opções da tela é o
 * <Tabs>: ocupa 100% da largura do contêiner e divide o espaço por igual, tenha
 * ela 2, 3, 4 ou 5 abas. Nada de limitar a largura no `className` nem de montar
 * um seletor à mão com botões dentro de uma caixa com borda.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(path.join(SRC, dir)).flatMap((nome) => {
    const rel = `${dir}/${nome}`;
    if (statSync(path.join(SRC, rel)).isDirectory()) return arquivos(rel);
    return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [rel] : [];
  });
}

const TELAS = ['components', 'features', 'pages']
  .flatMap(arquivos)
  .filter((a) => a !== 'components/ui/Tabs.tsx' && !a.startsWith('pages/landing/'));

describe('abas na largura toda', () => {
  it('nenhum <Tabs> limita a largura no className', () => {
    const achados = TELAS.flatMap((a) => {
      const texto = readFileSync(path.join(SRC, a), 'utf8');
      return [...texto.matchAll(/<Tabs\b[\s\S]*?\/>/g)]
        .map((m) => /className="([^"]*)"/.exec(m[0])?.[1] ?? '')
        .filter((c) => /\b(?:[a-z]+:)?(?:max-w-|w-fit|w-auto|inline-flex)/.test(c))
        .map((c) => `${a}: ${c}`);
    });
    expect(achados).toEqual([]);
  });

  it('nenhum seletor de opções feito à mão (caixa com borda e botões lado a lado)', () => {
    const achados = TELAS.filter((a) =>
      /className="concentric[^"]*\b(?:inline-)?flex\b[^"]*\bborder\b/.test(readFileSync(path.join(SRC, a), 'utf8')),
    );
    expect(achados).toEqual([]);
  });
});
