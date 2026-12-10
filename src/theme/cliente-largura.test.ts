/**
 * Guarda da largura das telas do cliente (ver DESIGN.md › Largura das telas do cliente).
 * Todas usam a largura da lista de clínicas (max-w-6xl); nenhuma volta à coluna estreita.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function telas(dir: string): string[] {
  return readdirSync(path.join(SRC, dir)).flatMap((nome) => {
    const rel = path.join(dir, nome);
    if (statSync(path.join(SRC, rel)).isDirectory()) return telas(rel);
    return nome.endsWith('.tsx') && !nome.endsWith('.test.tsx') ? [rel] : [];
  });
}

const ARQUIVOS = [...telas('pages/usuario'), ...telas('pages/cliente')];

// Contêiner de página: "mx-auto ... w-full ... max-w-X" na mesma className.
const CONTEINER = /className="[^"]*\bmx-auto\b[^"]*\bw-full\b[^"]*"/g;

describe('telas do cliente: mesma largura da lista de clínicas', () => {
  it('acha as telas', () => {
    expect(ARQUIVOS.length).toBeGreaterThan(20);
  });

  it.each(ARQUIVOS)('%s não usa coluna estreita', (arquivo) => {
    const s = readFileSync(path.join(SRC, arquivo), 'utf-8');
    const estreitos = (s.match(CONTEINER) ?? []).filter((c) => {
      const largura = c.match(/(?:^|\s|")max-w-(\S+?)(?=[\s"])/)?.[1];
      if (!largura) return false;
      // Só no celular pode ser mais estreito, desde que abra no tablet/computador.
      if (/\bmd:max-w-(6xl|none)\b/.test(c)) return false;
      return largura !== '6xl';
    });
    expect(estreitos, `${arquivo}: use max-w-6xl no contêiner da página`).toEqual([]);
  });
});
