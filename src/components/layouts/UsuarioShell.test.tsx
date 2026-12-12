// Shell da cliente: abrir a página de uma clínica grava a visita (ela passa a
// entrar nas promoções da cliente). Visitante sem conta não grava nada.
import { render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { clinicasRepo } from '@/repositories/clinicas';
import { UsuarioShell } from './UsuarioShell';

function abrir(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route element={<UsuarioShell />}>
            <Route path="/c/:slug/servicos" element={<p>serviços</p>} />
            <Route path="/agenda" element={<p>agenda</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(clinicasRepo, 'registrarVisita').mockResolvedValue();
  // A clínica do slug já está resolvida; não busca no banco.
  useClinicSelection.setState({
    id: 'c1', slug: 'bella', status: 'ok', slugPedido: 'bella', setFromSlug: vi.fn(),
  } as never);
});

describe('visita à clínica', () => {
  it('cliente que abre a página da clínica grava a visita', async () => {
    useAuth.setState({ userId: 'u1', isAuthenticated: true, userTipo: 'cliente' } as never);
    abrir('/c/bella/servicos');
    await waitFor(() => expect(clinicasRepo.registrarVisita).toHaveBeenCalledWith('u1', 'c1'));
  });

  it('visitante sem conta não grava', async () => {
    useAuth.setState({ userId: null, isAuthenticated: false } as never);
    abrir('/c/bella/servicos');
    await new Promise((r) => setTimeout(r, 0));
    expect(clinicasRepo.registrarVisita).not.toHaveBeenCalled();
  });

  it('tela sem clínica na URL (agenda) não conta como visita', async () => {
    useAuth.setState({ userId: 'u1', isAuthenticated: true, userTipo: 'cliente' } as never);
    abrir('/agenda');
    await new Promise((r) => setTimeout(r, 0));
    expect(clinicasRepo.registrarVisita).not.toHaveBeenCalled();
  });
});
