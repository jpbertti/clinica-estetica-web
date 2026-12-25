// Auditoria 12/2026, P-16: estoque e venda de produtos.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminProdutosPage from './AdminProdutosPage';

const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const produtos = [
  { id: 'a', nome: 'Sérum', preco_venda: 100, preco_promocional: 80, data_inicio_promocao: dia(-1), data_fim_promocao: dia(5), estoque_atual: 3, estoque_minimo: 1, ativo: true, data_vencimento: dia(10) },
  { id: 'b', nome: 'Protetor solar', preco_venda: 50, estoque_atual: 0, estoque_minimo: 1, ativo: true },
  { id: 'c', nome: 'Creme antigo', preco_venda: 30, estoque_atual: 2, estoque_minimo: 0, ativo: false },
];
let caixa: Record<string, unknown> | null;
const venda = () => sb.de('vendas_produtos').find((c) => c.chamadas.some((x) => x.m === 'insert'));
const cartao = (nome: string) => screen.getByText(nome).closest('li, article, [data-item]') as HTMLElement;

function abrir(caminho = '/admin/produtos') {
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminProdutosPage />
    </QueryClientProvider>,
    { caminho },
  );
}
const vender = (nome: string) => within(cartao(nome)).getByRole('button', { name: 'Vender' });

beforeEach(() => {
  sb.limpar();
  vi.clearAllMocks();
  caixa = { id: 'cx1', saldo_inicial: 0, status: 'aberto', aberto_em: dia(0), usuario_id: 'u1' };
  useAuth.setState({ clinicaAtivaId: 'cl1', userId: 'u1', userTipo: 'admin' });
  sb.responder((c) => {
    if (c.alvo === 'produtos') return { data: produtos };
    if (c.alvo === 'caixas') return { data: caixa };
    return { data: [] };
  });
});

describe('produtos', () => {
  it('soma o estoque e filtra o que está perto de vencer', async () => {
    const { user } = abrir();
    expect(await screen.findByText('Sérum')).toBeInTheDocument();
    // 3 x 100 + 2 x 30: o valor do estoque é pelo preço de venda.
    expect(screen.getByText(/360,00/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Próximos do vencimento' }));
    expect(screen.getByText('1 produto')).toBeInTheDocument();
    expect(screen.queryByText('Protetor solar')).toBeNull();
  });

  it('sem estoque ou inativo não dá para vender', async () => {
    abrir();
    await screen.findByText('Sérum');
    expect(vender('Sérum')).toBeEnabled();
    expect(vender('Protetor solar')).toBeDisabled();
    expect(vender('Creme antigo')).toBeDisabled();
  });

  it('a venda usa o preço da promoção, o caixa aberto e não passa do estoque', async () => {
    const { user } = abrir();
    await screen.findByText('Sérum');
    await user.click(vender('Sérum'));
    const janela = await screen.findByRole('dialog');
    const mais = within(janela).getByRole('button', { name: 'Aumentar a quantidade' });
    for (let i = 0; i < 5; i++) await user.click(mais);
    expect(within(janela).getByLabelText('Quantidade')).toHaveValue(3);
    expect(janela).toHaveTextContent(/240,00/);
    await user.selectOptions(within(janela).getByLabelText('Forma de pagamento'), 'cartao_credito');
    await user.selectOptions(within(janela).getByLabelText('Parcelas'), '3');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar venda' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Venda registrada.'));
    expect(arg(venda(), 'insert')).toMatchObject({
      clinica_id: 'cl1', produto_id: 'a', quantidade: 3, valor_unitario: 80, valor_total: 240,
      caixa_id: 'cx1', forma_pagamento: 'cartao_credito', parcelas: 3,
    });
  });

  it('caixa que fechou no meio da venda: não grava', async () => {
    const { user } = abrir();
    await screen.findByText('Sérum');
    await user.click(vender('Sérum'));
    const janela = await screen.findByRole('dialog');
    caixa = null;
    await user.click(within(janela).getByRole('button', { name: 'Confirmar venda' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(venda()).toBeUndefined();
  });

  it.each([
    ['/admin/produtos', '/admin/caixa'],
    ['/profissional/produtos', '/profissional/caixa'],
  ])('caixa fechado em %s leva para %s', async (caminho, destino) => {
    caixa = null;
    const { user, onde } = abrir(caminho);
    await screen.findByText('Sérum');
    await user.click(vender('Sérum'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Abrir caixa' }));
    expect(onde()).toBe(destino);
  });

  it('a profissional vende, mas não cadastra nem remove', async () => {
    abrir('/profissional/produtos');
    await screen.findByText('Sérum');
    expect(screen.getAllByRole('button', { name: 'Registrar venda' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Remover' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Novo/ })).toBeNull();
  });
});
