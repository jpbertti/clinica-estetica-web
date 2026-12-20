/**
 * A landing anima em todo navegador (pedido do usuário, 20/12). Muitos Windows
 * vêm com "Efeitos de animação" desligado, o que liga o `prefers-reduced-motion`
 * sem a pessoa saber; a landing não olha essa preferência. O resto do app
 * continua respeitando (index.css), com a raiz da landing fora da regra.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '../..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');

const LANDING = [
  'pages/landing/LandingNovaPage.tsx',
  'pages/landing/landingNova.css',
  'components/landing/nova/EncaixeDemo.tsx',
];

describe('animações da landing', () => {
  it('a landing não desliga nada por "reduzir movimento"', () => {
    const achados = LANDING.filter((a) => /prefers-reduced-motion|useReduzido/.test(ler(a)));
    expect(achados).toEqual([]);
  });

  it('a regra global de "reduzir movimento" deixa de fora a raiz da landing', () => {
    const raiz = /<div className="(lpn)\b/.exec(ler('pages/landing/LandingNovaPage.tsx'))?.[1];
    expect(raiz).toBe('lpn');
    const css = ler('index.css');
    const bloco = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(bloco).toContain(`*:not(.${raiz}):not(.${raiz} *)`);
  });
});
