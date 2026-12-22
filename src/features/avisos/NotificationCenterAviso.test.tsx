// Avisos por push, PR B: o toque num aviso sem link chega como ?aviso=<id>;
// o sino abre direto nele (marca como lida) e tira o ?aviso da barra.
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const ID = '33333333-3333-4333-8333-333333333333';
const repo = vi.hoisted(() => ({
  getUnreadCount: vi.fn(async () => 1),
  listForUser: vi.fn(async () => [
    { id: '33333333-3333-4333-8333-333333333333', userId: 'u1', titulo: 'Pagamento confirmado', mensagem: 'Pix recebido.', tipo: 'pagamento', isLida: false, dataCriacao: '2026-12-22T12:00:00Z', metadata: {} },
  ]),
  markRead: vi.fn(async () => undefined),
  markAllRead: vi.fn(async () => undefined),
}));
vi.mock('@/repositories/notifications', () => ({ notificationsRepo: repo }));
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/stores/auth', () => ({
  useAuth: (sel?: (s: Record<string, unknown>) => unknown) => {
    const s = { userId: 'u1', clinicaAtivaId: null };
    return sel ? sel(s) : s;
  },
}));

import { NotificationCenter } from '@/components/common/NotificationCenter';

function Busca() {
  return <div data-testid="busca">{useLocation().search}</div>;
}

describe('sino aberto pelo toque no push', () => {
  it('abre o aviso pedido, marca como lido e limpa o ?aviso', async () => {
    render(
      <MemoryRouter initialEntries={[`/profissional/agenda?aviso=${ID}&outra=1`]}>
        <NotificationCenter />
        <Busca />
      </MemoryRouter>,
    );
    await waitFor(() => expect(repo.markRead).toHaveBeenCalledWith(ID));
    expect((await screen.findAllByText('Pagamento confirmado')).length).toBeGreaterThan(0);
    expect(screen.getByTestId('busca').textContent).toBe('?outra=1');
  });
});
