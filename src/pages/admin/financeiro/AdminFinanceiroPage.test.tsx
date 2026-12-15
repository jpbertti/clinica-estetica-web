// Financeiro, PR A (item 11.1.1): contas a pagar do mês. O resumo soma o mês,
// as atrasadas vêm primeiro, e pagar pede a forma e a data (ou sai do caixa
// aberto, quando é em dinheiro).
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminFinanceiroPage from './AdminFinanceiroPage';

type Linha = Record<string, unknown>;
const hoje = hojeLocal();
const linha = (p: Linha): Linha => ({
  id: 'd',
  clinica_id: 'c1',
  titulo: 'Aluguel',
  categoria: 'aluguel',
  valor: 100,
  data_vencimento: hoje,
  status_pagamento: 'pendente',
  data_pagamento: null,
  forma_pagamento: null,
  fornecedor: null,
  descricao: null,
  serie_id: null,
  comprovante_path: null,
  caixa_id: null,
  despesa: true,
  ...p,
});

let despesas: Linha[];
let caixaAberto: Linha | null;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  caixaAberto = null;
  despesas = [
    linha({ id: 'atrasada', titulo: 'Conta de luz', categoria: 'outros', valor: 180, data_vencimento: somarDias(hoje, -40) }),
    linha({ id: 'aluguel', titulo: 'Aluguel', valor: 2500, fornecedor: 'Imobiliária Exemplo' }),
  ];
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'contas') return { data: despesas };
    if (c.alvo === 'caixas') return { data: caixaAberto };
    if (c.alvo.startsWith('rpc:')) return {};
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

describe('contas a pagar', () => {
  it('mostra o resumo do mês e as atrasadas no topo', async () => {
    abrir();
    const atrasadas = await screen.findByRole('region', { name: 'Atrasadas' });
    expect(within(atrasadas).getByText('Conta de luz')).toBeInTheDocument();
    expect(reais(screen.getByTestId('resumo-atrasado').textContent)).toContain('R$ 180,00');
    expect(reais(screen.getByTestId('resumo-total').textContent)).toContain('R$ 2.500,00');
    expect(screen.getByText(/Aluguel · Imobiliária Exemplo/)).toBeInTheDocument();
  });

  it('paga por fora do caixa, com a forma e a data', async () => {
    const t = abrir();
    const aluguel = (await screen.findByText('Aluguel', { selector: 'p' })).closest('li')!;
    await t.user.click(within(aluguel).getByRole('button', { name: 'Pagar' }));
    const modal = await screen.findByRole('dialog');
    await t.user.selectOptions(within(modal).getByLabelText('Forma de pagamento'), 'pix');
    expect(within(modal).queryByRole('switch')).not.toBeInTheDocument();
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(sb.de('rpc:pagar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:pagar_despesa')[0], 'rpc')).toEqual({
      p_id: 'aluguel',
      p_data: hoje,
      p_forma: 'pix',
      p_do_caixa: false,
    });
  });

  it('em dinheiro, com o caixa aberto, pode sair do caixa', async () => {
    caixaAberto = { id: 'cx1', status: 'aberto', saldo_inicial: 0, aberto_em: new Date().toISOString() };
    const t = abrir();
    const aluguel = (await screen.findByText('Aluguel', { selector: 'p' })).closest('li')!;
    await t.user.click(within(aluguel).getByRole('button', { name: 'Pagar' }));
    const modal = await screen.findByRole('dialog');
    await t.user.selectOptions(within(modal).getByLabelText('Forma de pagamento'), 'dinheiro');
    await t.user.click(within(modal).getByRole('switch', { name: /Sai do caixa aberto/ }));
    expect(within(modal).queryByLabelText('Data do pagamento')).not.toBeInTheDocument();
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(sb.de('rpc:pagar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:pagar_despesa')[0], 'rpc')).toMatchObject({ p_forma: 'dinheiro', p_do_caixa: true });
  });

  it('sem despesas, convida a lançar a primeira', async () => {
    despesas = [];
    abrir();
    expect(await screen.findByText('Nenhuma despesa neste mês')).toBeInTheDocument();
  });
});
