// Meus pacotes (Etapa 6, item 3, PR B): o selo de pagamento sai do que o
// servidor gravou (pago_online), e o pacote escolhido para pagar online e
// ainda em aberto tem "Pagar agora".
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({ listContractedByClient: vi.fn() }));
vi.mock('@/repositories/packages', () => ({ packagesRepo: repos }));

import { useAuth } from '@/stores/auth';
import MeusPacotesPage from './MeusPacotesPage';

const base = {
  clienteId: 'u1', clinicaId: 'c1', clinicaSlug: 'bella', pacoteTemplateId: 'pk1', dataContratacao: '2026-12-10T12:00:00Z',
  status: 'ativo', sessoesSaldo: 3, sessoesTotais: 3, sessoesRealizadas: 0, valorPago: 600,
};
const pacote = (id: string, titulo: string, extra: Record<string, unknown>) => ({
  ...base, id, template: { id: 'pk1', titulo, valorTotal: 600, quantidadeSessoes: 3, servicos: [] }, ...extra,
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <MeusPacotesPage />
    </QueryClientProvider>,
    { caminho: '/meus-pacotes' },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ userId: 'u1' } as never);
});

describe('meus pacotes: selo do pagamento', () => {
  it('pago online, pago na clínica, aguardando o online e a pagar na clínica', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k1', 'Glow online', { pago: true, pagoOnline: true, pagamentoEscolha: 'online' }),
      pacote('k2', 'Glow caixa', { pago: true, pagoOnline: false, pagamentoEscolha: 'clinica' }),
      pacote('k3', 'Glow aberto', { pago: false, pagoOnline: false, pagamentoEscolha: 'online' }),
      pacote('k4', 'Glow balcão', { pago: false, pagoOnline: false, pagamentoEscolha: 'clinica' }),
    ]);
    abrir();
    expect(await screen.findByText('Pago (online)')).toBeInTheDocument();
    expect(screen.getByText('Pago na clínica')).toBeInTheDocument();
    expect(screen.getByText('Aguardando pagamento online')).toBeInTheDocument();
    expect(screen.getByText('Pagar na clínica')).toBeInTheDocument();
    // Só o pacote em aberto com escolha online pode ser pago agora.
    expect(screen.getAllByRole('button', { name: 'Pagar agora' })).toHaveLength(1);
  });

  it('"Pagar agora" com o cartão e "Cancelar pacote" com o cancelar ilustrados (24/12)', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k3', 'Glow aberto', { pago: false, pagoOnline: false, pagamentoEscolha: 'online' }),
    ]);
    abrir();
    const icone = (b: HTMLElement) => b.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema');
    expect(icone(await screen.findByRole('button', { name: 'Pagar agora' }))).toBe('cartao');
    expect(icone(screen.getByRole('button', { name: 'Cancelar pacote' }))).toBe('cancelar');
  });

  it('"Pagar agora" leva ao pagamento do contrato, e volta para Meus pacotes', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k3', 'Glow aberto', { pago: false, pagoOnline: false, pagamentoEscolha: 'online' }),
    ]);
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Pagar agora' }));
    expect(t.onde()).toBe('/c/bella/checkout');
    expect(t.estado()).toMatchObject({
      contratoId: 'k3',
      clinicaId: 'c1',
      bookingData: { serviceName: 'Glow aberto', priceValue: 600 },
      successTo: '/meus-pacotes',
    });
  });

  it('sinal do orçamento pago online: "Pago (parcial - N%)" e sem pagar o contrato de novo', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k6', 'Plano de tratamento', { pago: false, pagoOnline: false, pagamentoEscolha: 'online', valorPago: 1000, valorPagoOnline: 300 }),
    ]);
    abrir();
    expect(await screen.findByText('Pago (parcial - 30%)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pagar agora' })).not.toBeInTheDocument();
  });

  it('sinal online e o restante recebido na clínica: "Pago (online + clínica)"', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k7', 'Plano de tratamento', { pago: true, pagoOnline: false, pagamentoEscolha: 'online', valorPago: 1000, valorPagoOnline: 300 }),
    ]);
    abrir();
    expect(await screen.findByText('Pago (online + clínica)')).toBeInTheDocument();
  });

  it('pago sem o registro do servidor não vira "Pago (online)"', async () => {
    repos.listContractedByClient.mockResolvedValue([
      pacote('k5', 'Glow', { pago: true, pagamentoEscolha: 'online' }),
    ]);
    abrir();
    expect(await screen.findByText('Pago na clínica')).toBeInTheDocument();
    expect(screen.queryByText('Pago (online)')).not.toBeInTheDocument();
  });
});
