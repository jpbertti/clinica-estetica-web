/**
 * Guarda do carregamento com a marca (ver DESIGN.md › Movimento › Carregando).
 * - Troca de tela (fallback do Suspense) e abertura do app usam <VelloraLoader>, não o spinner.
 * - O componente usa a estrela e respeita o atraso de 300ms na troca de tela.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf-8');

describe('carregamento com a marca', () => {
  it('troca de tela usa o VelloraLoader', () => {
    const rotas = ler('routes/index.tsx');
    expect(rotas).toMatch(/function PageLoader\(\)\s*\{\s*return <VelloraLoader \/>;/);
    expect(rotas).not.toMatch(/<Spinner\b/);
  });

  it('abertura do app usa o VelloraLoader em tela cheia', () => {
    const main = ler('main.tsx');
    expect(main).toMatch(/<VelloraLoader variant="app" \/>/);
    expect(main).not.toMatch(/<Spinner\b/);
  });

  it('a troca de tela só aparece depois de 300ms (loading-delay)', () => {
    const comp = ler('components/common/VelloraLoader.tsx');
    expect(comp).toMatch(/loading-delay/);
    expect(comp).toMatch(/className="vl-star"/);
  });
});
