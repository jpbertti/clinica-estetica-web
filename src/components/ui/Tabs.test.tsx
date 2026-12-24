import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs } from './Tabs';

const ITENS = [
  { id: 'a', label: 'Primeira' },
  { id: 'b', label: 'Segunda' },
  { id: 'c', label: 'Terceira' },
];

// O jsdom não mede nada: simula a faixa mais larga que a tela (ou não).
function larguras(conteudo: number, visivel: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(conteudo);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(visivel);
}

afterEach(() => vi.restoreAllMocks());

describe('Tabs', () => {
  it('cada aba é pelo menos da largura do conteúdo: ícone e palavra inteiros, a pílula cobre tudo', () => {
    render(<Tabs items={ITENS} value={ITENS[0].id} onChange={() => {}} />);
    for (const aba of screen.getAllByRole('tab')) expect(aba.className).toMatch(/\bmin-w-max\b/);
  });

  it('sem setas nem contador quando todas as abas cabem', () => {
    larguras(300, 300);
    render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Aba anterior' })).toBeNull();
    expect(screen.queryByText('1 de 3')).toBeNull();
  });

  it('com setas e o contador quando a faixa passa da largura', () => {
    larguras(900, 300);
    render(<Tabs items={ITENS} value="b" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Aba anterior' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próxima aba' })).toBeInTheDocument();
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
  });

  it('as setas vão para a aba anterior e para a próxima', async () => {
    larguras(900, 300);
    const onChange = vi.fn();
    render(<Tabs items={ITENS} value="b" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Próxima aba' }));
    expect(onChange).toHaveBeenLastCalledWith('c');
    await userEvent.click(screen.getByRole('button', { name: 'Aba anterior' }));
    expect(onChange).toHaveBeenLastCalledWith('a');
  });

  it('na primeira aba some a seta de voltar e na última a de avançar', () => {
    larguras(900, 300);
    const { rerender } = render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Aba anterior', hidden: true })).toHaveClass('invisible');
    expect(screen.getByRole('button', { name: 'Próxima aba' })).not.toHaveClass('invisible');
    rerender(<Tabs items={ITENS} value="c" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Próxima aba', hidden: true })).toHaveClass('invisible');
    expect(screen.getByText('3 de 3')).toBeInTheDocument();
  });

  it('sem medida (antes de desenhar), a aba ativa leva a cor e não há pílula', () => {
    larguras(300, 300);
    render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Primeira' })).toHaveClass('bg-primary');
    expect(document.querySelector('[data-pilula]')).toBeNull();
  });

  it('a pílula desliza até a aba escolhida, em vez de a cor trocar de aba', () => {
    larguras(300, 300);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent === 'Terceira' ? 208 : this.textContent === 'Segunda' ? 104 : 0;
    });
    const { rerender } = render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    const pilula = document.querySelector<HTMLElement>('[data-pilula]')!;
    expect(screen.getByRole('tablist')).toHaveAttribute('data-deslizante');
    expect(pilula.style.transform).toMatch(/^translate\(0px/);
    rerender(<Tabs items={ITENS} value="c" onChange={() => {}} />);
    expect(pilula.style.transform).toMatch(/^translate\(208px/);
  });

  it('as abas dividem a largura por igual, qualquer que seja o texto', () => {
    larguras(300, 300);
    render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    for (const aba of screen.getAllByRole('tab')) expect(aba).toHaveClass('flex-1', 'basis-0');
  });
});
