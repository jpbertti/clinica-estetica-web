/**
 * Guarda do maior elemento da tela (LCP; auditoria 12/12, 10.24).
 * O Chrome não conta como maior elemento o que é desenhado com opacity 0. A
 * entrada de página (.anim-page) e a entrada da capa da landing (lpn-entra, CSS)
 * começam em 0.01: para o olho é igual, mas o título entra na conta desde o
 * primeiro desenho. Se voltarem a 0, o LCP passa a ser o que chegar por
 * último (o galho, o aviso de cookies), e o número deixa de medir a página.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (p: string) => readFileSync(path.join(SRC, p), 'utf8');

describe('maior elemento (LCP)', () => {
  it('a entrada de página não começa em opacity 0', () => {
    const css = ler('index.css');
    expect(css).toMatch(/\.anim-page\s*\{\s*animation:\s*v-page\b/);
    const vPage = css.slice(css.indexOf('@keyframes v-page'));
    const de = vPage.match(/from\s*\{[^}]*opacity:\s*([\d.]+)/);
    expect(Number(de?.[1])).toBeGreaterThan(0);
  });

  it('a entrada da capa da landing não começa em opacity 0', () => {
    // A entrada é CSS (não espera o GSAP, que baixa depois do primeiro desenho; 10.26).
    const css = ler('pages/landing/landingNova.css');
    expect(css).toMatch(/\.lpn-hero \[data-entra\]\s*\{[^}]*animation:\s*lpn-entra\b/);
    const entra = css.slice(css.indexOf('@keyframes lpn-entra'));
    const de = entra.match(/from\s*\{[^}]*opacity:\s*([\d.]+)/);
    expect(Number(de?.[1])).toBeGreaterThan(0);
  });

  it('o título da capa está na entrada que conta', () => {
    expect(ler('pages/landing/LandingNovaPage.tsx')).toMatch(/<h1\s+id="capa-titulo"\s+data-entra/);
  });

  it('o galho da capa é decorativo: baixa por último e não disputa o LCP', () => {
    const capa = ler('pages/landing/LandingNovaPage.tsx');
    expect(capa).toMatch(/<ImagemDecorativa src=\{`\$\{IMG\}\/galho\.webp`\}/);
    expect(capa).not.toMatch(/<img[^>]*galho\.webp/);
  });
});
