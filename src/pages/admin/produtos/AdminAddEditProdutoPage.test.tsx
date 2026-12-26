// T-21: editar o produto com dados antigos na tela devolvia o estoque já
// vendido (de 7 para 10). A tela lê do banco ao abrir e grava só o que mudou.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, chamou, sb, type Consulta } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminAddEditProdutoPage from './AdminAddEditProdutoPage';

const linha = {
  id: 'p1', clinica_id: 'c1', nome: 'Sérum', preco_venda: 80, preco_custo: 30, estoque_atual: 7, estoque_minimo: 1, ativo: true,
};
const daLista = { id: 'p1', clinicaId: 'c1', nome: 'Sérum', precoVenda: 80, estoqueAtual: 10, estoqueMinimo: 1, ativo: true };
const gravacoes = () => sb.de('produtos').filter((c) => c.chamadas.some((x) => x.m === 'update' || x.m === 'upsert'));
let aoGravar: (c: Consulta) => unknown[];

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  aoGravar = () => [{ id: 'p1' }];
  sb.responder((c) => {
    if (c.alvo !== 'produtos') return undefined;
    return { data: c.chamadas.some((x) => x.m === 'update') ? aoGravar(c) : linha };
  });
});

const abrir = () =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminAddEditProdutoPage />
    </QueryClientProvider>,
    { caminho: '/admin/produtos/editar', state: { product: daLista } },
  );

describe('editar produto', () => {
  it('mostra o estoque de agora e grava só o nome que mudou', async () => {
    const t = abrir();
    expect(await screen.findByDisplayValue('7')).toBeInTheDocument();
    await t.user.type(screen.getByDisplayValue('Sérum'), ' facial');
    await t.user.click(screen.getByRole('button', { name: /Salvar/ }));
    await waitFor(() => expect(t.onde()).toBe('/admin/produtos'));
    expect(gravacoes()).toHaveLength(1);
    expect(JSON.parse(JSON.stringify(arg(gravacoes()[0], 'update')))).toEqual({ nome: 'Sérum facial' });
  });

  it('estoque mudou no meio da edição: avisa e não grava por cima', async () => {
    aoGravar = () => [];
    const t = abrir();
    const estoque = await screen.findByDisplayValue('7');
    await t.user.clear(estoque);
    await t.user.type(estoque, '12');
    await t.user.click(screen.getByRole('button', { name: /Salvar/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('O estoque mudou')));
    expect(chamou(gravacoes()[0], 'eq', 'estoque_atual', 7)).toBe(true);
    expect(t.onde()).toBeNull();
  });

  it('produto sem estoque gravado (nulo) aceita o primeiro estoque', async () => {
    sb.responder((c) =>
      c.alvo === 'produtos' ? { data: c.chamadas.some((x) => x.m === 'update') ? [{ id: 'p1' }] : { ...linha, estoque_atual: null } } : undefined);
    const t = abrir();
    const estoque = await screen.findByLabelText(/Estoque atual|Quantidade/i);
    await t.user.clear(estoque);
    await t.user.type(estoque, '5');
    await t.user.click(screen.getByRole('button', { name: /Salvar/ }));
    await waitFor(() => expect(t.onde()).toBe('/admin/produtos'));
    expect(chamou(gravacoes()[0], 'or', 'estoque_atual.eq.0,estoque_atual.is.null')).toBe(true);
  });
});
