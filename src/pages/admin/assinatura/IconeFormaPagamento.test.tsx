import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IconeFormaPagamento } from './IconeFormaPagamento';

const nome = (forma: string | null) => {
  const { container } = render(<IconeFormaPagamento forma={forma} />);
  return container.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema') ?? container.querySelector('svg')?.getAttribute('class');
};

describe('IconeFormaPagamento', () => {
  it('mostra a forma escolhida: Pix e cartão ilustrados, boleto de traço (ainda sem desenho)', () => {
    expect(nome('pix')).toBe('pix');
    expect(nome('cartao')).toBe('cartao');
    expect(nome('boleto')).toMatch(/lucide-file-text/);
  });

  it('sem forma escolhida, o cartão', () => {
    expect(nome(null)).toBe('cartao');
  });
});
