/**
 * Guarda das buscas (ver DESIGN.md › Busca). Todo campo de busca é o
 * <CampoBusca> (components/ui/CampoBusca.tsx), no estilo da busca de clínicas,
 * na largura toda. Nada de <Input leftIcon={<Search…} /> nem de largura limitada.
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

const TELAS = ['components', 'features', 'pages'].flatMap(arquivos);

describe('campos de busca', () => {
  it('nenhuma busca montada com <Input leftIcon={<Search…}>', () => {
    const achados = TELAS.flatMap((a) => {
      const texto = readFileSync(path.join(SRC, a), 'utf8');
      return [...texto.matchAll(/leftIcon=\{<Search\b/g)]
        .filter((m) => {
          const antes = texto.slice(0, m.index);
          return antes.lastIndexOf('<Input') > antes.lastIndexOf('<Button');
        })
        .map(() => a);
    });
    expect(achados).toEqual([]);
  });

  it('nenhum <CampoBusca> limita a largura', () => {
    const achados = TELAS.flatMap((a) =>
      [...readFileSync(path.join(SRC, a), 'utf8').matchAll(/<CampoBusca\b[^>]*?className="([^"]*)"/g)]
        .filter((m) => /\b(?:[a-z]+:)?(?:max-w-|w-\d|w-fit)/.test(m[1]))
        .map((m) => `${a}: ${m[1]}`),
    );
    expect(achados).toEqual([]);
  });
});
