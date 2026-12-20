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

  it('as abas dividem a largura por igual, qualquer que seja o texto', () => {
    larguras(300, 300);
    render(<Tabs items={ITENS} value="a" onChange={() => {}} />);
    for (const aba of screen.getAllByRole('tab')) expect(aba).toHaveClass('flex-1', 'basis-0');
  });
});
