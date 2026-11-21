/**
 * Guarda da navegação única (ver DESIGN.md › Navegação).
 * - Todo shell (`components/layouts/*Shell.tsx`) monta a tela com o <AppShell>.
 * - Barra fixa no pé da tela só a `TabBar` (e o aviso de cookies, que não é navegação).
 * - Os modais de aviso só abrem pelo sino único (<NotificationCenter>).
 * - Barra de baixo com no máximo 5 posições.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const LAYOUTS = path.join(SRC, 'components', 'layouts');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx$/.test(p) && !/\.test\.tsx$/.test(p) ? [p] : [];
  });
}

const rel = (f: string) => path.relative(SRC, f);

describe('navegação única', () => {
  const todos = arquivos(SRC).filter((f) => !/[\\/]landing[\\/]/.test(f));

  it('todo shell usa o AppShell', () => {
    const shells = readdirSync(LAYOUTS).filter((n) => /Shell\.tsx$/.test(n));
    expect(shells.length).toBeGreaterThan(0);
    const fora = shells.filter((n) => !/<AppShell\b/.test(readFileSync(path.join(LAYOUTS, n), 'utf-8')));
    expect(fora, `Shell sem <AppShell> (DESIGN.md › Navegação): ${fora.join(', ')}`).toEqual([]);
  });

  it('barra fixa no pé da tela só a TabBar', () => {
    const livres = [/[\\/]layouts[\\/]nav[\\/]TabBar\.tsx$/, /CookieConsentBanner\.tsx$/, /StickyActionBar\.tsx$/];
    const erros: string[] = [];
    for (const f of todos) {
      if (livres.some((r) => r.test(f))) continue;
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          if (/<nav\b[^>]*\bfixed\b/.test(linha) || /className="[^"]*\bfixed\b[^"]*\b(inset-x-0|left-0 right-0)\b[^"]*\bbottom-0\b/.test(linha)) {
            erros.push(`${rel(f)}:${i + 1}`);
          }
        });
    }
    expect(erros, `Barra de navegação feita à mão (use o AppShell):\n${erros.join('\n')}`).toEqual([]);
  });

  it('nada da tela gruda em cima do topo do app', () => {
    // O topo do AppShell tem 64px (h-16): o que gruda na tela usa `sticky top-16` (ou mais, com folga).
    const erros: string[] = [];
    for (const f of todos.filter((x) => /[\\/]pages[\\/]/.test(x))) {
      readFileSync(f, 'utf-8')
        .split('\n')
        .forEach((linha, i) => {
          if (/\bsticky\b[^"'`]*\btop-(0|\d{1,2}|\[\d+px\])(?![\w.-])/.test(linha) && !/\btop-(16|20|24)\b/.test(linha)) {
            erros.push(`${rel(f)}:${i + 1}`);
          }
        });
    }
    expect(erros, `Cabeçalho grudado por cima do topo do app (use sticky top-16):\n${erros.join('\n')}`).toEqual([]);
  });

  it('avisos só pelo sino único', () => {
    const livres = /NotificationCenter\.tsx$|UserNotificationsModal\.tsx$|AtividadesScreen\.tsx$/;
    const erros = todos
      .filter((f) => !livres.test(f))
      .filter((f) => /<(UserNotificationsModal|AtividadesScreen)\b/.test(readFileSync(f, 'utf-8')))
      .map(rel);
    expect(erros, `Abra os avisos pelo <NotificationCenter>:\n${erros.join('\n')}`).toEqual([]);
  });

  it('barra de baixo com no máximo 5 posições', () => {
    const erros: string[] = [];
    for (const n of readdirSync(LAYOUTS).filter((x) => /Shell\.tsx$/.test(x))) {
      const s = readFileSync(path.join(LAYOUTS, n), 'utf-8');
      const abas = s.match(/abas=\{\[([^\]]*)\]\}/);
      const qtd = abas ? abas[1].split(',').filter((x) => x.trim()).length : 0;
      const temMais = /\bmais=\{/.test(s);
      if (qtd + (temMais ? 1 : 0) > 5) erros.push(`${n}: ${qtd} abas${temMais ? ' + Mais' : ''}`);
    }
    expect(erros, `Barra de baixo com mais de 5 posições:\n${erros.join('\n')}`).toEqual([]);
  });
});
