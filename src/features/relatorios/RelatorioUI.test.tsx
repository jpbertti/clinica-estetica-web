// 6.10: relatório detalhado (admin e profissional usam as mesmas peças).
// Nomes dentro dos cartões (serviço, profissional, forma de pagamento, taxa) em Playfair verde;
// valores seguem em tinta, com números tabulares.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Breakdown, ListaVendas, Taxa } from './RelatorioUI';

const PLAYFAIR = ['font-display', 'font-bold', 'text-primary'];

describe('peças do relatório', () => {
  it('lista por categoria: nome em Playfair verde, valor em tinta', () => {
    render(<Breakdown data={{ 'Ana Souza': 1200, 'Carla Mendes': 800 }} format="currency" />);
    expect(screen.getByText('Ana Souza')).toHaveClass(...PLAYFAIR);
    expect(screen.getByText(/1\.200,00/)).toHaveClass('num', 'text-ink');
    expect(screen.getByText(/1\.200,00/)).not.toHaveClass('font-display');
  });

  it('lista de vendas: nome em Playfair verde, detalhe em cinza', () => {
    render(<ListaVendas itens={[{ id: 's1', nome: 'Limpeza de pele', valor: 300, detalhe: '3 atendimentos' }]} />);
    expect(screen.getByText('Limpeza de pele')).toHaveClass(...PLAYFAIR);
    expect(screen.getByText('3 atendimentos')).toHaveClass('text-ink-muted');
  });

  it('taxa: nome em Playfair verde', () => {
    render(
      <ul>
        <Taxa nome="Cancelamentos" detalhe="2 de 20" pct={10} cor="bg-status-error" />
      </ul>,
    );
    expect(screen.getByText('Cancelamentos')).toHaveClass(...PLAYFAIR);
  });
});
