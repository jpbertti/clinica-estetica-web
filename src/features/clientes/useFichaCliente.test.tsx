// Ficha da cliente: os atalhos "Nova ficha", "Assinar termo" e "Nova sessão de
// fotos" do modal do agendamento navegam para a própria página com
// ?tab=...&novo=1. A aba tem de seguir a URL, e não só a da primeira carga.
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories', () => {
  const vazio = () => Promise.resolve([]);
  return {
    clientsRepo: { getById: () => Promise.resolve({ id: 'c1', nomeCompleto: 'Ana Teste' }) },
    appointmentsRepo: { listAll: vazio },
    evaluationsRepo: { listByClient: vazio },
    packagesRepo: { listContractedByClient: vazio },
    productsRepo: { getPurchasesByClient: vazio },
    anamneseRepo: { listByClient: vazio },
    termosAssinadosRepo: { listByClient: vazio },
    fotosAntesDepoisRepo: { listByClient: vazio },
    caixaRepo: {},
  };
});

import { useFichaCliente } from './useFichaCliente';

type P = { aba: string | null; busca: string };

describe('useFichaCliente: a aba segue a URL', () => {
  it('abre na aba do ?tab e troca quando um atalho muda a URL', async () => {
    const { result, rerender } = renderHook<ReturnType<typeof useFichaCliente>, P>((p) =>
      useFichaCliente({ id: 'c1', clinicaId: 'cl1', abaDaUrl: p.aba, buscaDaUrl: p.busca }), {
      wrapper: MemoryRouter, initialProps: { aba: null, busca: '' },
    });
    expect(result.current.estado.tab).toBe('info');
    await waitFor(() => expect(result.current.estado.loading).toBe(false));

    for (const aba of ['prontuario', 'termos', 'fotos']) {
      rerender({ aba, busca: `tab=${aba}&novo=1&ag=ag1` });
      await waitFor(() => expect(result.current.estado.tab).toBe(aba));
    }
  });

  it('mesmo ?tab de novo, depois de trocar de aba à mão: volta para a aba do atalho', async () => {
    const { result, rerender } = renderHook<ReturnType<typeof useFichaCliente>, P>((p) =>
      useFichaCliente({ id: 'c1', clinicaId: 'cl1', abaDaUrl: p.aba, buscaDaUrl: p.busca }), {
      wrapper: MemoryRouter, initialProps: { aba: 'termos', busca: 'tab=termos&novo=1&ag=ag1' },
    });
    expect(result.current.estado.tab).toBe('termos');
    result.current.dispatch({ type: 'aba', tab: 'agendamentos' });
    await waitFor(() => expect(result.current.estado.tab).toBe('agendamentos'));
    rerender({ aba: 'termos', busca: 'tab=termos&novo=1&ag=ag2' });
    await waitFor(() => expect(result.current.estado.tab).toBe('termos'));
  });

  it('sem ?tab: a troca de aba à mão fica', async () => {
    const { result, rerender } = renderHook<ReturnType<typeof useFichaCliente>, P>((p) =>
      useFichaCliente({ id: 'c1', clinicaId: 'cl1', abaDaUrl: p.aba, buscaDaUrl: p.busca }), {
      wrapper: MemoryRouter, initialProps: { aba: null, busca: '' },
    });
    result.current.dispatch({ type: 'aba', tab: 'pacotes' });
    rerender({ aba: null, busca: '' });
    await waitFor(() => expect(result.current.estado.tab).toBe('pacotes'));
  });
});
