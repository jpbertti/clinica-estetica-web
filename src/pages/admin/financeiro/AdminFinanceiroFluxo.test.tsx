// Financeiro, PR B2 (item 11.1.3): aba "Fluxo de caixa". Números do período,
// gráfico (entradas para cima, saídas para baixo, previsto hachurado) e a
// tabela com os mesmos números.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

// O jsdom não tem ResizeObserver (o gráfico mede a largura com ele).
vi.hoisted(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal } from '@/features/financeiro/despesas';
import AdminFinanceiroPage from './AdminFinanceiroPage';

const hoje = hojeLocal();
const mes = hoje.slice(0, 7);
const ultimo = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
const DIAS = Array.from({ length: ultimo }, (_, i) => ({
  dia: `${mes}-${String(i + 1).padStart(2, '0')}`,
  entradas: i === 0 ? 1000 : 0,
  saidas: i === 1 ? 300 : 0,
  entradas_previstas: i === ultimo - 1 ? 500 : 0,
  saidas_previstas: i === ultimo - 1 ? 200 : 0,
}));

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:financeiro_fluxo') return { data: DIAS };
    if (c.alvo === 'contas') return { data: [] };
    if (c.alvo === 'caixas') return { data: null };
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminFinanceiroPage />
    </QueryClientProvider>,
    { caminho: '/admin/financeiro' },
  );
}

const reais = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');

describe('fluxo de caixa', () => {
  it('pede o mês atual e mostra o que entrou, saiu e o previsto', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Fluxo de caixa' }));
    expect(reais((await screen.findByTestId('fluxo-entradas')).textContent)).toContain('R$ 1.000,00');
    expect(reais(screen.getByTestId('fluxo-saidas').textContent)).toContain('R$ 300,00');
    expect(reais(screen.getByTestId('fluxo-saldo').textContent)).toContain('R$ 700,00');
    expect(reais(screen.getByTestId('fluxo-previsto').textContent)).toContain('R$ 300,00');
    expect(arg(sb.de('rpc:financeiro_fluxo')[0], 'rpc')).toEqual({
      p_clinica: 'c1',
      p_de: `${mes}-01`,
      p_ate: `${mes}-${String(ultimo).padStart(2, '0')}`,
    });
  });

  it('gráfico com nome e legenda, e a tabela com os mesmos números', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Fluxo de caixa' }));
    expect(await screen.findByRole('img', { name: /Fluxo de caixa/ })).toBeInTheDocument();
    for (const nome of ['Entradas', 'Saídas', 'Previsto']) {
      expect(within(screen.getByTestId('fluxo-legenda')).getByText(nome)).toBeInTheDocument();
    }
    // Por dia, a tabela traz só os dias com movimento: cabeçalho + 3 dias.
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('row')).toHaveLength(4);
  });

  it('agrupar por semana: uma linha por semana do mês, com o intervalo de dias', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Fluxo de caixa' }));
    await screen.findByRole('table');
    await t.user.click(screen.getByRole('radio', { name: 'Semana' }));
    expect(screen.getByRole('radio', { name: 'Semana' })).toHaveAttribute('aria-checked', 'true');
    const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(linhas.length).toBeGreaterThanOrEqual(4);
    expect(linhas[0].textContent).toMatch(/\d{2}\/\d{2} – \d{2}\/\d{2}/);
  });
});
