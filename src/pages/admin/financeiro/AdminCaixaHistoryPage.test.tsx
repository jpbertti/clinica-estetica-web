// Auditoria 12/2026, P-02: reabrir caixa é só do admin e pede o motivo; o
// detalhe mostra quem mexeu. As regras são do banco (supabase/tests/caixa_fechado.sql).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const repo = vi.hoisted(() => ({ history: vi.fn(), reopen: vi.fn(), getDetailedStats: vi.fn(), mudancas: vi.fn() }));
vi.mock('@/repositories/caixa', () => ({ caixaRepo: repo, calcSaldoEsperado: () => 600 }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import AdminCaixaHistoryPage from './AdminCaixaHistoryPage';
import { useAuth } from '@/stores/auth';

const caixa = {
  id: 'cx', saldoInicial: 100, saldoFinalReal: 600, abertoPor: 'u', abertoPorNome: 'Ana',
  abertoEm: '2026-12-20T12:00:00Z', fechadoEm: '2026-12-20T22:00:00Z', status: 'fechado', observacoes: null,
};
const vazio = {
  totalEntradas: 500, totalSaidas: 0, totalApenasSaidas: 0, totalSangrias: 0, entradasDinheiro: 500, saidasDinheiro: 0,
  numMovimentacoes: 1, porMeioPagamento: {}, saidasDetalhes: [], sangriasDetalhes: [], entradasOutras: [], entradasAgendamentos: [],
};

async function abrir(tipo: 'admin' | 'profissional') {
  useAuth.setState({ clinicaAtivaId: 'c1', userTipo: tipo });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminCaixaHistoryPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole('button', { name: /20\/12\/2026/ }));
}

beforeEach(() => {
  Object.values(repo).forEach((f) => f.mockReset());
  repo.history.mockResolvedValue([caixa]);
  repo.reopen.mockResolvedValue(undefined);
  repo.getDetailedStats.mockResolvedValue(vazio);
  repo.mudancas.mockResolvedValue([]);
});

describe('histórico de caixas', () => {
  it('admin reabre só depois de contar o motivo', async () => {
    await abrir('admin');
    await userEvent.click(screen.getByRole('button', { name: 'Reabrir caixa' }));
    const confirmar = screen.getAllByRole('button', { name: 'Reabrir caixa' }).at(-1)!;
    expect(confirmar).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo'), 'Troco errado');
    await userEvent.click(confirmar);
    await waitFor(() => expect(repo.reopen).toHaveBeenCalledWith('cx', 'Troco errado'));
  });

  it('quem tem só a permissão de caixa consulta, mas não vê o botão de reabrir', async () => {
    await abrir('profissional');
    expect(screen.getByRole('button', { name: 'Ver detalhes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reabrir caixa' })).toBeNull();
  });

  it('o detalhe mostra quem reabriu, o motivo e o valor que mudou', async () => {
    repo.mudancas.mockResolvedValue([
      { id: 1, acao: 'reabrir', lancamento: false, motivo: 'Troco errado', quando: '2026-12-21T12:00:00Z', quem: 'Ana', valorAntes: null, valorDepois: null },
      { id: 2, acao: 'alterar', lancamento: true, motivo: null, quando: '2026-12-21T12:05:00Z', quem: 'Bia', valorAntes: 500, valorDepois: 450 },
    ]);
    await abrir('admin');
    await userEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }));
    expect(await screen.findByText('Caixa reaberto')).toBeInTheDocument();
    expect(screen.getByText('Troco errado')).toBeInTheDocument();
    expect(screen.getByText(/de R\$\s500,00 para R\$\s450,00/)).toBeInTheDocument();
  });
});
