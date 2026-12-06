// 6.12: Atividades, detalhe da atividade e cartões das listas do admin.
// - Título da atividade, quem fez, o tipo e o nome do campo alterado em Playfair verde.
// - Rótulos de dado ("Como era", "Como ficou", "Preço", "Duração") em sobretítulo.
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repo = vi.hoisted(() => ({ getActivityById: vi.fn(), markActivityRead: vi.fn() }));
vi.mock('@/repositories/dashboard', async (orig) => ({
  ...(await orig<typeof import('@/repositories/dashboard')>()),
  dashboardRepo: repo,
}));

import { ActivityRow } from '@/components/common/ActivityRow';
import { ItemDado } from '@/components/common/ItemCard';
import AdminAtividadeDetalhesPage from './AdminAtividadeDetalhesPage';

const ATIVIDADE = {
  id: 'x2', tipo: 'configuracao', titulo: 'Serviço alterado', descricao: 'Preço de Limpeza de pele',
  criadoEm: '2026-12-05T15:00:00Z', isLida: true, actorName: 'Joana Admin',
  metadata: { ator_papel: 'admin', changes: [{ field: 'preco', old: 'R$ 150,00', new: 'R$ 180,00' }] },
};

describe('atividades e listas do admin', () => {
  it('linha de atividade: título em Playfair verde', () => {
    render(<ActivityRow a={ATIVIDADE} quando="12:00" onClick={() => {}} />);
    expect(screen.getByText('Serviço alterado')).toHaveClass('font-display', 'font-bold', 'text-primary');
  });

  it('dado do cartão: rótulo em sobretítulo, valor em tinta', () => {
    render(<ItemDado rotulo="Preço" valor="R$ 180,00" />);
    expect(screen.getByText('Preço')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('R$ 180,00')).toHaveClass('num', 'text-ink');
  });

  it('detalhe: quem fez, tipo e campo alterado em Playfair, "Como era" e "Como ficou" em sobretítulo', async () => {
    repo.getActivityById.mockResolvedValue(ATIVIDADE);
    abrirTela(
      <QueryClientProvider client={new QueryClient()}>
        <AdminAtividadeDetalhesPage />
      </QueryClientProvider>,
      { caminho: '/admin/atividades/x2', rota: '/admin/atividades/:id' },
    );
    expect(await screen.findByText('Preço')).toHaveClass('font-display', 'text-primary');
    expect(screen.getByText('Como era')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('Como ficou')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('Joana Admin')).toHaveClass('font-display', 'text-primary');
    expect(screen.getByText('Configuração')).toHaveClass('font-display', 'text-primary');
  });
});
