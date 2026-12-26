// Relatório "Margem por procedimento" (11.4): destaque do período, margem
// negativa em vermelho e o aviso do período cortado.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RelatorioMargemView } from './RelatorioMargemView';
import { relatorioMargem } from './margem';

const rel = relatorioMargem([
  { servicoId: 's1', servicoNome: 'Toxina', atendimentos: 4, receita: 3600, recebido: 3600, custoInsumos: 2400, comissao: 360 },
  { servicoId: 's3', servicoNome: 'Sessão do pacote', atendimentos: 1, receita: 0, recebido: 0, custoInsumos: 50, comissao: 0 },
]);

describe('relatório de margem', () => {
  it('mostra a margem de cada serviço; a negativa fica em vermelho', () => {
    render(<RelatorioMargemView relatorio={rel} cortado={false} />);
    expect(screen.getByText('Margem do período')).toBeInTheDocument();
    expect(screen.getByText('Toxina')).toBeInTheDocument();
    expect(screen.getByText('4 atendimentos', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/Insumos por atendimento: R\$\s600,00/)).toBeInTheDocument();
    expect(screen.getByText(/-R\$\s50,00/)).toHaveClass('text-status-error');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('T-35: avisa quanto da receita ainda está a receber', () => {
    const parcial = relatorioMargem([
      { servicoId: 's1', servicoNome: 'Toxina', atendimentos: 4, receita: 3600, recebido: 2700, custoInsumos: 0, comissao: 0 },
    ]);
    render(<RelatorioMargemView relatorio={parcial} cortado={false} />);
    expect(screen.getByRole('note')).toHaveTextContent(/2\.700,00 já entrou e R\$\s900,00 ainda está a receber/);
    expect(screen.getByText(/a receber: R\$\s900,00/)).toBeInTheDocument();
  });

  it('sem atendimento, o vazio; período longo, o aviso', () => {
    const { unmount } = render(<RelatorioMargemView relatorio={relatorioMargem([])} cortado={false} />);
    expect(screen.getByText('Nenhum atendimento concluído no período')).toBeInTheDocument();
    unmount();
    render(<RelatorioMargemView relatorio={rel} cortado />);
    expect(screen.getByRole('note')).toHaveTextContent('últimos 366 dias');
  });
});
