// Tela fixa dos pedidos das clínicas (menu do perfil da cliente).
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import PedidosClinicasPage from './PedidosClinicasPage';

const PEDIDO = { id: 'p1', clinica_id: 'c1', clinica_nome: 'Bella Estética', clinica_logo: null, criado_em: '2026-12-05T10:00:00Z' };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <PedidosClinicasPage />
    </QueryClientProvider>,
    { caminho: '/pedidos-clinicas' },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
});

describe('pedidos das clínicas', () => {
  it('sem pedidos: avisa que aparecem aqui', async () => {
    sb.responder({ 'rpc:meus_pedidos_vinculo': { data: [] } });
    abrir();
    expect(await screen.findByText('Nenhum pedido no momento')).toBeInTheDocument();
  });

  it('com pedido: aceita pela tela', async () => {
    let pendentes = [PEDIDO];
    sb.responder((c) => {
      if (c.alvo === 'rpc:meus_pedidos_vinculo') return { data: pendentes };
      if (c.alvo === 'rpc:responder_vinculo_clinica') {
        pendentes = [];
        return {};
      }
      return undefined;
    });
    const t = abrir();
    expect(await screen.findByText(/Bella Estética quer adicionar você/)).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Pronto. Agora você é cliente de Bella Estética.'));
    expect(sb.de('rpc:responder_vinculo_clinica')[0].chamadas[0].a[0]).toEqual({ p_pedido: 'p1', p_aceitar: true });
    expect(await screen.findByText('Nenhum pedido no momento')).toBeInTheDocument();
  });

  it('explica que recusar só deixa pedir de novo em 30 dias', async () => {
    sb.responder({ 'rpc:meus_pedidos_vinculo': { data: [PEDIDO] } });
    abrir();
    expect(await screen.findByText(/depois de 30 dias/)).toBeInTheDocument();
  });
});
