// Novo e editar insumo (11.4): validação, os campos para o banco e a unidade
// travada depois do primeiro movimento.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { chamou, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminInsumoFormPage from './AdminInsumoFormPage';

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true, isAdmin: () => true } as never);
});

function abrir(caminho: string, rota: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminInsumoFormPage />
    </QueryClientProvider>,
    { caminho, rota },
  );
}

describe('novo insumo', () => {
  it('sem nome não salva; com os campos, cria e abre o insumo', async () => {
    sb.responder({ 'rpc:salvar_insumo': { data: 'i9' } });
    const t = abrir('/admin/insumos/novo', '/admin/insumos/novo');
    await t.user.click(screen.getByRole('button', { name: 'Criar insumo' }));
    expect(await screen.findByText('Digite o nome do insumo.')).toBeInTheDocument();
    expect(sb.de('rpc:salvar_insumo')).toHaveLength(0);

    await t.user.type(screen.getByLabelText('Nome'), 'Toxina botulínica');
    await t.user.selectOptions(screen.getByLabelText('Unidade de uso'), 'U');
    await t.user.type(screen.getByLabelText(/^Embalagem/), 'frasco');
    await t.user.clear(screen.getByLabelText('Quanto vem em cada embalagem (U)'));
    await t.user.type(screen.getByLabelText('Quanto vem em cada embalagem (U)'), '100');
    await t.user.type(screen.getByLabelText(/^Estoque mínimo/), '50');
    await t.user.click(screen.getByRole('button', { name: 'Criar insumo' }));

    await waitFor(() => expect(t.onde()).toBe('/admin/insumos/i9'));
    expect(
      chamou(sb.de('rpc:salvar_insumo')[0], 'rpc', {
        p_clinica: 'c1', p_id: null, p_nome: 'Toxina botulínica', p_unidade: 'U', p_embalagem: 'frasco',
        p_conteudo: 100, p_minimo: 50, p_ativo: true,
      }),
    ).toBe(true);
    expect(toast.success).toHaveBeenCalledWith('Insumo criado');
  });
});

describe('editar insumo', () => {
  it('com movimento no estoque, a unidade fica travada', async () => {
    sb.responder({
      insumos: {
        data: { id: 'i1', clinica_id: 'c1', nome: 'Luva', unidade: 'unidade', embalagem: 'caixa', conteudo_embalagem: 100, estoque_minimo: 0, ativo: true },
      },
      insumo_movimentos: { data: [{ id: 'm1', tipo: 'entrada', quantidade: 100, custo_unitario: 0.4, lote_id: 'l1', criado_em: '2026-12-01T12:00:00Z' }] },
    });
    abrir('/admin/insumos/i1/editar', '/admin/insumos/:id/editar');
    expect(await screen.findByDisplayValue('Luva')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Unidade de uso')).toBeDisabled());
    expect(screen.getByText(/a unidade não muda mais/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Insumo ativo/ })).toBeInTheDocument();
  });
});
