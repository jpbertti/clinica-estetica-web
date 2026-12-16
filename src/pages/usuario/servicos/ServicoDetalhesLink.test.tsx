// Detalhes do serviço abertos por link (aviso de retorno, e-mail): sem o state
// da navegação, o serviço vem do ?id=. Serviço inativo ou inexistente cai no
// "não encontrado".
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const getById = vi.hoisted(() => vi.fn());
vi.mock('@/repositories/services', () => ({ servicesRepo: { getById } }));

import { useClinicSelection } from '@/stores/clinicSelection';
import ServicoDetalhesPage from './ServicoDetalhesPage';

const SERVICO = { id: 's1', nome: 'Limpeza de pele', descricao: 'Limpeza profunda.', preco: 150, duracaoMinutos: 60, ativo: true };

beforeEach(() => {
  vi.clearAllMocks();
  useClinicSelection.setState({ id: 'c1', slug: 'bella' } as never);
});

function abrir(caminho: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ServicoDetalhesPage />
    </QueryClientProvider>,
    { caminho, rota: '/c/:slug/servico-detalhes' },
  );
}

describe('serviço aberto por link', () => {
  it('carrega o serviço do ?id=', async () => {
    getById.mockResolvedValue(SERVICO);
    abrir('/c/bella/servico-detalhes?id=s1');
    expect(await screen.findByText('Limpeza de pele')).toBeInTheDocument();
    expect(getById).toHaveBeenCalledWith('s1');
  });

  it('serviço inativo: não encontrado', async () => {
    getById.mockResolvedValue({ ...SERVICO, ativo: false });
    abrir('/c/bella/servico-detalhes?id=s1');
    expect(await screen.findByRole('button', { name: /serviços/i })).toBeInTheDocument();
    expect(screen.queryByText('Limpeza de pele')).not.toBeInTheDocument();
  });

  it('sem id nem state: não encontrado, sem buscar', () => {
    abrir('/c/bella/servico-detalhes');
    expect(getById).not.toHaveBeenCalled();
  });
});
