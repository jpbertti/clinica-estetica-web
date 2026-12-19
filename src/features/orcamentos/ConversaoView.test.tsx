// Relatório de conversão (11.2, PR C3): a taxa em destaque, como terminaram
// e a conversão de cada profissional.
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConversaoView } from './ConversaoView';
import { resumoConversao } from './conversao';

describe('relatório de conversão de orçamentos', () => {
  it('taxa, enviados, aprovados, valor aprovado e a linha de cada profissional', () => {
    render(
      <ConversaoView
        resumo={resumoConversao([
          { status: 'aprovado', total: 800, profissionalId: 'p1', profissionalNome: 'Júlia Lima' },
          { status: 'recusado', total: 200, profissionalId: 'p1', profissionalNome: 'Júlia Lima' },
          { status: 'vencido', total: 100, profissionalId: 'p2', profissionalNome: 'Bia Reis' },
          { status: 'enviado', total: 100, profissionalId: 'p2', profissionalNome: 'Bia Reis' },
          { status: 'cancelado', total: 50, profissionalId: 'p2', profissionalNome: 'Bia Reis' },
        ])}
      />,
    );
    expect(screen.getByText('Taxa de conversão').nextElementSibling).toHaveTextContent('25%');
    expect(screen.getByText('R$ 800,00')).toBeInTheDocument();
    expect(screen.getByText('Valor enviado: R$ 1.200,00. 1 orçamento cancelado pela clínica fica fora da conta.')).toBeInTheDocument();
    const julia = screen.getByText('Júlia Lima').closest('li')!;
    expect(within(julia).getByText('1 de 2 aprovados · R$ 800,00')).toBeInTheDocument();
    expect(within(julia).getByText('50%')).toBeInTheDocument();
    expect(within(screen.getByText('Bia Reis').closest('li')!).getByText('0%')).toBeInTheDocument();
  });

  it('sem orçamento enviado no período: aviso vazio', () => {
    render(<ConversaoView resumo={resumoConversao([])} />);
    expect(screen.getByText('Nenhum orçamento enviado no período')).toBeInTheDocument();
  });
});
