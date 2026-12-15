// Financeiro, PR B1 (item 11.1.2): aba "A receber". Lista o que as clientes
// devem (atendido sem pagamento, resto do sinal, pacote em aberto), com o total
// e o botão Receber, que abre a ficha da cliente (onde o caixa recebe).
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminFinanceiroPage from './AdminFinanceiroPage';

const LINHAS = [
  { origem: 'agendamento', id: 'ag1', cliente_id: 'cl1', cliente_nome: 'Mariana Souza', descricao: 'Limpeza de pele',
    data: '2026-12-01T10:10:00Z', valor_total: 150, valor_pago: 0, saldo: 150, situacao: 'atendido_sem_pagamento' },
  { origem: 'agendamento', id: 'ag2', cliente_id: 'cl2', cliente_nome: 'Juliana Prado', descricao: 'Massagem',
    data: '2032-04-06T13:00:00Z', valor_total: 200, valor_pago: 60, saldo: 140, situacao: 'sinal_pago' },
  { origem: 'pacote', id: 'k1', cliente_id: 'cl1', cliente_nome: 'Mariana Souza', descricao: 'Pacote Renovação',
    data: '2026-12-10T12:00:00Z', valor_total: 650, valor_pago: 0, saldo: 650, situacao: 'pacote_em_aberto' },
];

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:financeiro_a_receber') return { data: LINHAS };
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

describe('a receber', () => {
  it('aba própria, com o total e cada saldo com o motivo', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'A receber' }));
    expect(arg(await vi.waitFor(() => sb.de('rpc:financeiro_a_receber')[0]), 'rpc')).toEqual({ p_clinica: 'c1' });
    expect(reais((await screen.findByTestId('a-receber-total')).textContent)).toContain('R$ 940,00');
    const lista = screen.getByRole('list', { name: 'A receber' });
    const itens = within(lista).getAllByRole('listitem');
    expect(itens).toHaveLength(3);
    expect(within(itens[0]).getByText('Atendido sem pagamento')).toBeInTheDocument();
    expect(reais(itens[1].textContent)).toContain('R$ 140,00');
    expect(within(itens[1]).getByText(/Sinal pago: R\$ 60,00/)).toBeInTheDocument();
    expect(within(itens[2]).getByText('Pacote em aberto')).toBeInTheDocument();
  });

  it('Receber abre a ficha da cliente', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'A receber' }));
    const lista = await screen.findByRole('list', { name: 'A receber' });
    await t.user.click(within(within(lista).getAllByRole('listitem')[2]).getByRole('button', { name: 'Receber' }));
    expect(t.onde()).toBe('/admin/clientes/cl1');
  });

  it('nada em aberto: mensagem de tudo em dia', async () => {
    sb.responder((c) => (c.alvo === 'rpc:financeiro_a_receber' ? { data: [] } : c.alvo === 'contas' ? { data: [] } : undefined));
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'A receber' }));
    expect(await screen.findByText('Nada a receber')).toBeInTheDocument();
  });
});
