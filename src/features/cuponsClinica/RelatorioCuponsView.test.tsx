// Relatório de cupons (12.8): destaque, mais agendados, por cupom e a lista
// de quem usou com a data do uso e a do atendimento.
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { UsoNoRelatorio } from '@/repositories/cuponsClinica';
import { RelatorioCuponsView } from './RelatorioCuponsView';
import { relatorioCupons } from './relatorio';

const uso = (o: Partial<UsoNoRelatorio>): UsoNoRelatorio => ({
  id: 'u',
  criadoEm: '2026-12-01T13:00:00',
  clienteNome: 'Ana Souza',
  clienteId: 'c1',
  codigo: 'BEMVINDA',
  agendamentoId: 'a1',
  pacoteContratadoId: null,
  dataHora: '2026-12-05T14:30:00',
  servicoNome: 'Limpeza de pele',
  status: 'confirmado',
  pago: false,
  valorOriginal: 200,
  desconto: 20,
  devolvidoEm: null,
  devolvidoMotivo: null,
  ...o,
});

describe('relatório de cupons', () => {
  it('destaque, ranking, por cupom e quem usou', () => {
    render(
      <RelatorioCuponsView
        relatorio={relatorioCupons([
          uso({ id: 'u1' }),
          uso({ id: 'u2', clienteId: 'c2', clienteNome: 'Bia Reis', criadoEm: '2026-12-03T13:00:00' }),
          uso({
            id: 'u3',
            codigo: 'PACOTE15',
            agendamentoId: null,
            pacoteContratadoId: 'p1',
            dataHora: '2026-12-08T10:00:00',
            servicoNome: 'Glow',
            criadoEm: '2026-12-08T10:00:00',
            valorOriginal: 1000,
            desconto: 150,
          }),
          uso({ id: 'u4', clienteId: 'c3', devolvidoEm: '2026-12-02T10:00:00', devolvidoMotivo: 'cancelado' }),
        ])}
      />,
    );
    expect(screen.getByText('Usos de cupom').nextElementSibling).toHaveTextContent('3');
    expect(screen.getByText('R$ 190,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 1.210,00')).toBeInTheDocument();

    const limpeza = screen.getByText('Limpeza de pele', { selector: '.font-display' }).closest('li')!;
    expect(within(limpeza).getByText('2 usos · R$ 40,00 de desconto')).toBeInTheDocument();
    expect(screen.getByText('BEMVINDA', { selector: '.font-display' }).closest('li')).toHaveTextContent('2 usos · 2 clientes · R$ 40,00 de desconto');
    expect(screen.getByText('PACOTE15', { selector: '.font-display' }).closest('li')).toHaveTextContent('1 uso · 1 cliente · R$ 150,00 de desconto');

    const quem = screen.getByText('Quem usou').closest('section')!;
    const linhas = within(quem).getAllByRole('listitem');
    expect(linhas.map((l) => within(l).getByText(/Souza|Reis/).textContent)).toEqual(['Ana Souza', 'Bia Reis', 'Ana Souza']);
    expect(linhas[0]).toHaveTextContent('PACOTE15 · Pacote Glow');
    expect(linhas[0]).toHaveTextContent('Usado em 8 de dez de 2026');
    expect(linhas[0]).not.toHaveTextContent('atendimento');
    expect(linhas[2]).toHaveTextContent('Usado em 1 de dez de 2026 · atendimento em 5 de dez de 2026 · 14:30');
    expect(linhas[2]).toHaveTextContent('−R$ 20,00');
    expect(within(quem).getByText(/1 uso devolvido/)).toBeInTheDocument();
  });

  it('sem uso no período: aviso vazio', () => {
    render(<RelatorioCuponsView relatorio={relatorioCupons([])} />);
    expect(screen.getByText('Nenhum cupom usado no período')).toBeInTheDocument();
  });
});
