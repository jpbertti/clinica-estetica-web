// Ficha da cliente: o próximo retorno e a chave "Avisos de retorno". Sem a
// permissão 'clientes', o bloco não aparece.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { RetornosCliente } from './RetornosCliente';

let pode: boolean;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  pode = true;
  useAuth.setState({ clinicaAtivaId: 'c1', hasPermissao: () => pode } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:retornos_da_cliente')
      return {
        data: [
          {
            agendamento_id: 'ag1',
            servico_id: 's1',
            servico_nome: 'Limpeza de pele',
            feito_em: '2026-10-01T13:00:00Z',
            data_retorno: '2026-12-20',
            situacao: 'vence_logo',
            agendado_em: null,
          },
        ],
      };
    if (c.alvo === 'clinica_clientes') return { data: { recebe_retorno: true } };
    if (c.alvo.startsWith('rpc:')) return {};
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <RetornosCliente clinicaId="c1" clienteId="cli1" />
    </QueryClientProvider>,
  );
}

describe('retornos na ficha da cliente', () => {
  it('mostra o próximo retorno e desliga os avisos', async () => {
    const t = abrir();
    expect(await screen.findByText('Limpeza de pele')).toBeInTheDocument();
    expect(screen.getByText('Retorno em 20/12/2026')).toBeInTheDocument();
    const chave = screen.getByRole('switch', { name: /Avisos de retorno/ });
    await waitFor(() => expect(chave).toHaveAttribute('aria-checked', 'true'));
    await t.user.click(chave);
    await waitFor(() => expect(sb.de('rpc:definir_recebe_retorno')).toHaveLength(1));
    expect(arg(sb.de('rpc:definir_recebe_retorno')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_cliente: 'cli1', p_recebe: false });
  });

  it('sem a permissão clientes, não aparece', () => {
    pode = false;
    abrir();
    expect(screen.queryByText('Próximo retorno')).not.toBeInTheDocument();
    expect(sb.de('rpc:retornos_da_cliente')).toHaveLength(0);
  });
});
