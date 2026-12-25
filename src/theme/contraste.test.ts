/**
 * Guarda do contraste dos textos (P-17 da auditoria): todo texto pequeno precisa de pelo menos
 * 4,5:1 (WCAG 2.1 AA) contra os fundos em que aparece. O teste calcula a partir das cores do
 * `index.css`, que são as que a tela usa.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  COLOR_BG, COLOR_BG_CARD, COLOR_ERROR, COLOR_INFO, COLOR_INK, COLOR_INK_MUTED, COLOR_PRIMARY, COLOR_PRIMARY_50,
  COLOR_SOFT_GREEN, COLOR_WARNING,
} from './tokens';

const raiz = path.resolve(__dirname, '../..');
const css = readFileSync(path.join(raiz, 'src/index.css'), 'utf-8');
const tailwind = readFileSync(path.join(raiz, 'tailwind.config.ts'), 'utf-8');

type Rgb = [number, number, number];

const deHex = (hex: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;

/** OKLCH para RGB linear. */
function deOklch(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((x) => Math.min(1, Math.max(0, x))) as Rgb;
}

const luz = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function contraste(x: Rgb, y: Rgb) {
  const [claro, escuro] = [luz(x), luz(y)].sort((m, n) => n - m);
  return (claro + 0.05) / (escuro + 0.05);
}

const variavel = (nome: string) => Number(new RegExp(`--${nome}:\\s*([\\d.]+)`).exec(css)?.[1]);

describe('contraste dos textos', () => {
  const muted = /--color-ink-muted: oklch\(([\d.]+)% calc\(var\(--green-c\) \* ([\d.]+)\) var\(--green-h\)\)/.exec(css);

  it('o cinza de apoio é o mesmo no CSS e no Tailwind', () => {
    expect(muted).not.toBeNull();
    expect(tailwind).toContain(`muted: 'oklch(${muted![1]}% calc(var(--green-c) * ${muted![2]}) var(--green-h) / <alpha-value>)'`);
  });

  it.each([
    ['creme da página', COLOR_BG],
    ['cartão branco', COLOR_BG_CARD],
    ['verde suave', COLOR_SOFT_GREEN],
    ['verde 50', COLOR_PRIMARY_50],
  ])('o cinza de apoio tem 4,5:1 no %s', (_nome, fundo) => {
    const cor = deOklch(Number(muted![1]) / 100, variavel('green-c') * Number(muted![2]), variavel('green-h'));
    expect(contraste(cor, deHex(fundo))).toBeGreaterThanOrEqual(4.5);
    expect(contraste(deHex(COLOR_INK_MUTED), deHex(fundo))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['texto', COLOR_INK], ['verde', COLOR_PRIMARY], ['erro', COLOR_ERROR], ['aviso', COLOR_WARNING], ['informação', COLOR_INFO],
  ])('%s tem 4,5:1 no creme e no branco', (_nome, cor) => {
    expect(contraste(deHex(cor), deHex(COLOR_BG))).toBeGreaterThanOrEqual(4.5);
    expect(contraste(deHex(cor), deHex(COLOR_BG_CARD))).toBeGreaterThanOrEqual(4.5);
  });
});
