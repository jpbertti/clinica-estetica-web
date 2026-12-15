// Financeiro, PR C (item 11.1.5): a profissional vê os próprios fechamentos de
// comissão (período, valor, quando e como foi pago) e abre o recibo.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import ProfissionalComissoesPage from './ProfissionalComissoesPage';

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'p1', clinicaAtivaId: 'c1', hasPermissao: () => false } as never);
  sb.responder((c) =>
    c.alvo === 'comissoes_fechamentos'
      ? {
          data: [
            { id: 'f1', clinica_id: 'c1', profissional_id: 'p1', periodo_inicio: '2026-11-01', periodo_fim: '2026-11-30',
              qtd_atendimentos: 12, valor_atendimentos: 540, qtd_produtos: 2, valor_produtos: 18, valor_total: 558,
              forma_pagamento: 'pix', pago_em: '2026-12-05T15:00:00Z', observacao: null, profissional: { nome_completo: 'Ana Souza' } },
          ],
        }
      : undefined,
  );
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ProfissionalComissoesPage />
    </QueryClientProvider>,
    { caminho: '/profissional/comissoes' },
  );
}

describe('minhas comissões', () => {
  it('lista os fechamentos da própria profissional', async () => {
    abrir();
    const lista = await screen.findByRole('list', { name: 'Fechamentos' });
    const item = within(lista).getAllByRole('listitem')[0];
    expect(item.textContent?.replace(/\s/g, ' ')).toContain('R$ 558,00');
    expect(item.textContent).toContain('01/11/2026');
    expect(item.textContent).toContain('Pix');
    expect(within(item).getByRole('button', { name: 'Recibo' })).toBeInTheDocument();
    const consulta = sb.de('comissoes_fechamentos')[0];
    expect(eq(consulta, 'clinica_id')).toBe('c1');
    expect(eq(consulta, 'profissional_id')).toBe('p1');
  });
});
