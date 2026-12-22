/**
 * Coração de favoritar que enche de líquido. Anima sempre, mesmo com "reduzir
 * movimento" (pedido do usuário, 22/12: muitos celulares vêm com a opção ligada
 * e o coração só aparecia cheio, sem encher).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CoracaoLiquido } from './CoracaoLiquido';

const css = readFileSync(path.resolve(__dirname, '../../index.css'), 'utf8');

const nivel = (el: HTMLElement) => el.querySelector<SVGGElement>('.coracao-liquido-nivel')!.style.transform;

describe('coração de favoritar', () => {
  it('cheio, o líquido fica no topo; vazio, abaixo da ponta', () => {
    const { container, rerender } = render(<CoracaoLiquido cheio={false} />);
    expect(nivel(container)).toBe('translateY(22px)');
    rerender(<CoracaoLiquido cheio />);
    expect(nivel(container)).toBe('translateY(0px)');
  });

  it('o desenho leva a classe que fica de fora do "reduzir movimento"', () => {
    const { container } = render(<CoracaoLiquido cheio />);
    expect(container.querySelector('svg')).toHaveClass('coracao-liquido');
  });

  it('o "reduzir movimento" não corta a animação do coração', () => {
    const blocos = css.split('@media (prefers-reduced-motion: reduce)').slice(1);
    for (const b of blocos) expect(b.slice(0, b.indexOf('\n}'))).not.toMatch(/\.coracao-liquido-(nivel|onda)\s*\{/);
    const global = blocos.find((b) => b.includes('animation-duration: 0.01ms'))!;
    expect(global).toContain(':not(.coracao-liquido *)');
  });

  it('o cartão da lista de clínicas usa o coração que enche', () => {
    const tela = readFileSync(path.resolve(__dirname, '../../pages/cliente/ClinicasListPage.tsx'), 'utf8');
    expect(tela).toContain('<CoracaoLiquido cheio={favorita}');
  });
});
