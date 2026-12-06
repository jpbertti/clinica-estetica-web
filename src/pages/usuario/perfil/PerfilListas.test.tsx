// 6.8: listas do perfil da cliente.
// - Produtos comprados: forma de pagamento em caixa normal ("Cartão de crédito") e o detalhe da compra.
// - Meus pacotes: selo de status nas cores de Meus agendamentos e o cancelar só antes da 1ª sessão.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({ getMyPurchases: vi.fn(), listContractedByClient: vi.fn() }));
vi.mock('@/repositories/products', () => ({ productsRepo: { getMyPurchases: repos.getMyPurchases } }));
vi.mock('@/repositories/packages', () => ({ packagesRepo: { listContractedByClient: repos.listContractedByClient } }));

import { useAuth } from '@/stores/auth';
import MeusProdutosPage from './MeusProdutosPage';
import MeusPacotesPage from './MeusPacotesPage';

const comQuery = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ userId: 'u1' } as never);
});

describe('perfil da cliente', () => {
  it('produtos: forma de pagamento em caixa normal e detalhe da compra', async () => {
    repos.getMyPurchases.mockResolvedValue([
      { id: 'abc12345xyz', criado_em: '2026-12-03T15:00:00Z', quantidade: 2, valor_total: 178, forma_pagamento: 'cartao_credito', produtos: { id: 'p1', nome: 'Protetor solar FPS 50' } },
    ]);
    const t = abrirTela(comQuery(<MeusProdutosPage />));
    expect(await screen.findByText(/Cartão de crédito/)).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: /Protetor solar FPS 50/ }));
    expect(await screen.findByText(/#ABC12345/)).toBeInTheDocument();
    expect(screen.getAllByText('Protetor solar FPS 50').length).toBeGreaterThan(1);
  });

  it('pacotes: em uso em verde, concluído em azul; cancelar só sem sessão feita', async () => {
    repos.listContractedByClient.mockResolvedValue([
      { id: 'k1', status: 'ativo', sessoesRealizadas: 0, sessoesTotais: 4, template: { titulo: 'Drenagem' } },
      { id: 'k2', status: 'concluido', sessoesRealizadas: 3, sessoesTotais: 3, pago: true, template: { titulo: 'Sobrancelhas' } },
    ]);
    abrirTela(comQuery(<MeusPacotesPage />));
    expect(await screen.findByText('Em uso')).toHaveClass('text-status-success');
    expect(screen.getByText('Concluído')).toHaveClass('text-status-info');
    expect(screen.getAllByRole('button', { name: 'Cancelar pacote' })).toHaveLength(1);
  });
});
