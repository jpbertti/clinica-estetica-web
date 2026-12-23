// Lista de insumos (11.4): abas Ativos e Inativos, selos (falta no lugar de
// baixo, lote vencido e vencendo), saldo com a unidade, busca e abrir.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { linkInsumosDaNotificacao } from '@/components/common/UserNotificationsModal';
import type { NotificationModel } from '@/types/models';
import AdminInsumosPage from './AdminInsumosPage';

const linha = (p: Record<string, unknown>) => ({
  id: 'i1',
  nome: 'Toxina botulínica',
  unidade: 'U',
  embalagem: 'frasco',
  conteudo_embalagem: 100,
  estoque_minimo: 50,
  ativo: true,
  saldo: 200,
  custo_atual: 12,
  proxima_validade: null,
  lotes_vencendo: 0,
  lotes_vencidos: 0,
  baixo: false,
  ...p,
});

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true, isAdmin: () => true } as never);
  sb.responder({
    'rpc:insumos_da_clinica': {
      data: [
        linha({}),
        linha({ id: 'i2', nome: 'Ácido hialurônico', unidade: 'seringa', saldo: -1, baixo: true, lotes_vencendo: 1 }),
        linha({ id: 'i3', nome: 'Luva', unidade: 'unidade', saldo: 30, baixo: true, custo_atual: 0.4, lotes_vencidos: 1 }),
        linha({ id: 'i4', nome: 'Anestésico antigo', ativo: false }),
      ],
    },
  });
});

function abrir(caminho = '/admin/insumos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminInsumosPage />
    </QueryClientProvider>,
    { caminho },
  );
}

const cartao = (nome: string) => screen.getByText(nome).closest('article') as HTMLElement;

describe('lista de insumos', () => {
  it('abas contam ativos e inativos; selos e saldo com a unidade', async () => {
    const t = abrir();
    expect(await screen.findByRole('tab', { name: 'Ativos (3)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Inativos (1)' })).toBeInTheDocument();

    expect(within(cartao('Toxina botulínica')).getByText('200 U')).toBeInTheDocument();
    expect(within(cartao('Toxina botulínica')).queryByText('Estoque baixo')).toBeNull();

    const acido = cartao('Ácido hialurônico');
    expect(within(acido).getByText('Em falta')).toBeInTheDocument();
    expect(within(acido).queryByText('Estoque baixo')).toBeNull();
    expect(within(acido).getByText('Lote vencendo')).toBeInTheDocument();
    expect(within(acido).getByText('-1 seringa')).toBeInTheDocument();

    const luva = cartao('Luva');
    expect(within(luva).getByText('Estoque baixo')).toBeInTheDocument();
    expect(within(luva).getByText('Lote vencido')).toBeInTheDocument();
    expect(within(luva).getByText(/R\$\s0,40/)).toBeInTheDocument();

    await t.user.click(screen.getByRole('tab', { name: 'Inativos (1)' }));
    expect(await screen.findByText('Anestésico antigo')).toBeInTheDocument();
    expect(screen.queryByText('Luva')).toBeNull();
  });

  it('busca pelo nome e abre o insumo', async () => {
    const t = abrir();
    await screen.findByText('Luva');
    await t.user.type(screen.getByRole('searchbox', { name: 'Buscar pelo nome' }), 'xyz');
    expect(await screen.findByText('Nenhum insumo com este nome')).toBeInTheDocument();
    await t.user.clear(screen.getByRole('searchbox', { name: 'Buscar pelo nome' }));
    await t.user.click(screen.getByRole('button', { name: 'Abrir o insumo Luva' }));
    expect(t.onde()).toBe('/admin/insumos/i3');
  });

  it('na área do profissional, Novo insumo fica em /profissional', async () => {
    const t = abrir('/profissional/insumos');
    await screen.findByText('Luva');
    await t.user.click(screen.getByRole('button', { name: 'Novo insumo' }));
    expect(t.onde()).toBe('/profissional/insumos/novo');
  });
});

describe('aviso do estoque', () => {
  const n = { tipo: 'insumos_alerta', metadata: {} } as unknown as NotificationModel;
  it('"Ver insumos" leva à lista na área de quem recebeu', () => {
    expect(linkInsumosDaNotificacao(n, '/admin')).toBe('/admin/insumos');
    expect(linkInsumosDaNotificacao(n, '/profissional/inicio')).toBe('/profissional/insumos');
    expect(linkInsumosDaNotificacao(n, '/meus-agendamentos')).toBeNull();
    expect(linkInsumosDaNotificacao({ ...n, tipo: 'retorno' } as NotificationModel, '/admin')).toBeNull();
  });
});
