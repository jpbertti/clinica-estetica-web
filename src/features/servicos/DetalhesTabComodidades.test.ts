// Detalhes da clínica (24/12): comodidades numa linha só, de ponta a ponta — a
// primeira começa junto do título "Comodidades" e a última termina na borda do
// cartão de horários; sem fundo atrás do ícone e cada palavra inteira. Abaixo de
// 360px, 2 por linha.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const fonte = readFileSync(path.join(__dirname, 'DetalhesTab.tsx'), 'utf8');
const linha = fonte.match(/data-testid="comodidades"\s+className="([^"]+)"/)?.[1] ?? '';

describe('comodidades da clínica', () => {
  it('uma linha de ponta a ponta', () => {
    expect(linha).toContain('flex justify-between');
    expect(linha).not.toContain('flex-wrap');
    expect(fonte).toContain("i === 0 ? 'items-start text-left' : i === total - 1 ? 'items-end text-right' : 'items-center text-center'");
  });

  it('abaixo de 360px, 2 por linha', () => {
    expect(linha).toContain('max-[359px]:grid max-[359px]:grid-cols-2');
  });

  it('sem o círculo branco atrás do ícone e sem quebrar palavra', () => {
    const bloco = fonte.slice(fonte.indexOf('data-testid="comodidades"'), fonte.indexOf('{/* Horários de atendimento */}'));
    expect(bloco).not.toMatch(/rounded-full bg-bg-card|h-14 w-14/);
    expect(bloco).not.toMatch(/break-words|\\u00AD|comHifen/);
  });

  it('no celular cada rótulo tem a largura da palavra mais longa, e a palavra não quebra', () => {
    expect(fonte).toContain('w-min text-xs font-semibold leading-tight text-primary sm:w-auto');
    expect(fonte).toContain('{palavrasInteiras(t(meta.labelKey))}');
    expect(fonte).toContain('<span className="whitespace-nowrap">{p}</span>');
  });
});
