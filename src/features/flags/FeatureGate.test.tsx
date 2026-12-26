// Plano que não carregou aparecia como recurso bloqueado para quem paga por ele.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

const getPlanByClinica = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories/subscriptions', () => ({ subscriptionsRepo: { getPlanByClinica } }));

import { useAuth } from '@/stores/auth';
import { FeatureGate } from './FeatureGate';

const abrir = () =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FeatureGate feature="pacotes_produtos">Pacotes</FeatureGate>
    </QueryClientProvider>,
  );

beforeEach(() => {
  useAuth.setState({ clinicaAtivaId: 'c1' } as never);
});

describe('FeatureGate', () => {
  it('leitura do plano falhou: oferece tentar de novo, e não o bloqueio', async () => {
    getPlanByClinica.mockRejectedValueOnce(new Error('boom'));
    getPlanByClinica.mockResolvedValueOnce({ nome: 'Pro', recursosCodigos: ['pacotes_produtos'] });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pacotes')).toBeInTheDocument();
  });

  it('plano sem o recurso continua bloqueado', async () => {
    getPlanByClinica.mockResolvedValueOnce({ nome: 'Starter', recursosCodigos: [] });
    abrir();
    expect(await screen.findByText(/plano/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });
});
