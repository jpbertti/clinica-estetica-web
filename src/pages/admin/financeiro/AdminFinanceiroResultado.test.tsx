// Financeiro, PR B3 (item 11.1.4): aba "Resultado". Pede o mês atual, mostra
// receitas, deduções, custos e despesas com o resultado em destaque e a
// comparação com o mês anterior, e exporta em CSV e PDF.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const csv = vi.hoisted(() => ({ downloadCsv: vi.fn() }));
vi.mock('@/utils/exportCsv', async (original) => ({ ...((await original()) as object), downloadCsv: csv.downloadCsv }));

import { useAuth } from '@/stores/auth';
import { hojeLocal } from '@/features/financeiro/despesas';
import AdminFinanceiroPage from './AdminFinanceiroPage';

const mes = hojeLocal().slice(0, 7);
const LINHAS = [
  ['receita_servicos', 5000, 4000], ['receita_pacotes', 1000, 0], ['receita_produtos', 500, 500], ['receita_outras', 0, 0],
  ['estornos', 200, 0], ['custo_produtos', 150, 100], ['comissoes', 800, 600],
  ['despesa_aluguel', 2500, 2500], ['despesa_insumos', 350, 0], ['despesa_pessoal', 0, 0], ['despesa_impostos', 0, 0],
  ['despesa_marketing', 0, 0], ['despesa_outros', 0, 0], ['saidas_caixa', 0, 0],
].map(([chave, m, a]) => ({ chave, mes: m, anterior: a }));

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:financeiro_resultado') return { data: LINHAS };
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

describe('resultado do mês', () => {
  it('pede o mês atual e mostra o resultado com a comparação', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Resultado' }));
    const resultado = await screen.findByTestId('resultado-final');
    // 6500 - 200 - 150 - 800 - 2850 = 2500; anterior: 4500 - 100 - 600 - 2500 = 1300
    expect(reais(resultado.textContent)).toContain('R$ 2.500,00');
    expect(reais(resultado.textContent)).toContain('+92%');
    expect(arg(sb.de('rpc:financeiro_resultado')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_mes: `${mes}-01` });
  });

  it('receitas por origem e despesas por categoria', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Resultado' }));
    const receitas = await screen.findByRole('list', { name: 'Receitas' });
    expect(within(receitas).getByText('Serviços')).toBeInTheDocument();
    expect(within(receitas).getByText('Pacotes')).toBeInTheDocument();
    const despesas = screen.getByRole('list', { name: 'Despesas' });
    expect(within(despesas).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Aluguel'),
      expect.stringContaining('Insumos'),
    ]);
  });

  it('T-33: taxas de cartão e Pix só aparecem quando houve', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Resultado' }));
    await screen.findByTestId('resultado-final');
    expect(screen.queryByText('Taxas de cartão e Pix')).toBeNull();
    t.unmount();
    sb.responder((c) => (c.alvo === 'rpc:financeiro_resultado'
      ? { data: [...LINHAS, { chave: 'taxas_pagamento', mes: 100, anterior: 0 }] }
      : { data: c.alvo === 'contas' ? [] : null }));
    const u = abrir();
    await u.user.click(screen.getByRole('tab', { name: 'Resultado' }));
    expect(reais((await screen.findByTestId('resultado-final')).textContent)).toContain('R$ 2.400,00');
    const deducoes = screen.getByRole('list', { name: 'Deduções e custos' });
    expect(within(deducoes).getByText('Taxas de cartão e Pix')).toBeInTheDocument();
  });

  it('exporta em CSV com o mês e o anterior', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Resultado' }));
    await screen.findByTestId('resultado-final');
    await t.user.click(screen.getByRole('button', { name: 'Exportar em CSV' }));
    expect(csv.downloadCsv).toHaveBeenCalledOnce();
    const [nome, cabecalho, linhas] = csv.downloadCsv.mock.calls[0];
    expect(nome).toBe(`resultado-${mes}`);
    expect(cabecalho).toHaveLength(3);
    expect(linhas).toContainEqual(['Resultado', '2500,00', '1300,00']);
  });
});
