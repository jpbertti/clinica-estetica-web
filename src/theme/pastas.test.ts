/**
 * Item 7.9: `pages/` só tem telas (rotas). Formulários, filtros e seções
 * reaproveitados moram em `components/` (ou `features/`), não em arquivos
 * `_Nome.tsx` ao lado das telas.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const PAGES = path.resolve(__dirname, '..', 'pages');

const arquivos = (dir: string): string[] =>
  readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    return statSync(p).isDirectory() ? arquivos(p) : [p];
  });

describe('pages/ só com telas', () => {
  it('nenhum arquivo _*.tsx em pages/', () => {
    const achados = arquivos(PAGES)
      .filter((f) => path.basename(f).startsWith('_'))
      .map((f) => path.relative(PAGES, f).split(path.sep).join('/'));
    expect(achados, 'Leve para components/ (ou features/) e importe por @/components/...').toEqual([]);
  });
});
