// Busca por lote (item 11.3): recall de quem recebeu um lote.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import AdminBuscaLotePage from './AdminBuscaLotePage';

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
});

const abrir = () => abrirTela(<AdminBuscaLotePage />, { caminho: '/admin/clientes/lote' });

describe('buscar por lote', () => {
  it('pede pelo menos 3 letras antes de buscar', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Lote'), 'c3');
    await t.user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(screen.getByText('Digite pelo menos 3 letras ou números do lote.')).toBeInTheDocument();
    expect(sb.de('rpc:buscar_lote')).toHaveLength(0);
  });

  it('lista quem recebeu, com produto, lote, validade e dose, e abre a ficha', async () => {
    sb.responder({
      'rpc:buscar_lote': {
        data: [
          { evolucao_id: 'ev1', cliente_id: 'cli1', cliente_nome: 'Mariana Souza', data_atendimento: '2026-12-10T12:00:00Z', profissional_nome: 'Ana Souza', produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' },
          { evolucao_id: 'ev2', cliente_id: 'cli2', cliente_nome: 'Beatriz Lima', data_atendimento: '2026-12-05T12:00:00Z', profissional_nome: 'Ana Souza', produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 1.5, unidade: 'ml' },
        ],
      },
    });
    const t = abrir();
    await t.user.type(screen.getByLabelText('Lote'), ' c345 ');
    await t.user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Mariana Souza')).toBeInTheDocument();
    expect(arg(sb.de('rpc:buscar_lote')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_lote: 'c345' });
    expect(screen.getByText('2 aplicações, em 2 clientes.')).toBeInTheDocument();
    expect(screen.getByText(/Lote C3456A · Validade 31\/08\/2027 · 24 U/)).toBeInTheDocument();
    expect(screen.getByText(/1,5 ml/)).toBeInTheDocument();
    await t.user.click(screen.getByText('Mariana Souza'));
    await waitFor(() => expect(t.onde()).toBe('/admin/clientes/cli1'));
  });

  it('nenhuma aplicação', async () => {
    sb.responder({ 'rpc:buscar_lote': { data: [] } });
    const t = abrir();
    await t.user.type(screen.getByLabelText('Lote'), 'ZZZ9');
    await t.user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Nenhuma aplicação com o lote ZZZ9')).toBeInTheDocument();
  });
});
