// Fotos antes/depois (atalho das Configurações): as sessões de fotos de todos os
// clientes da clínica ativa, das mais recentes; tocar abre a sessão no perfil do cliente.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { fotosAntesDepoisRepo } from '@/repositories/fotosAntesDepois';
import AdminFotosPage from './AdminFotosPage';

const SESSOES = [
  {
    id: 's1', clinica_id: 'c1', cliente_id: 'k1', profissional_id: 'p1', agendamento_id: null, titulo: 'Tratamento facial',
    descricao: null, regiao: 'Rosto', data_sessao: '2026-12-10', criado_em: '2026-12-10T12:00:00Z', atualizado_em: null,
    cliente: { nome_completo: 'Maria Lima' }, profissional: null, agendamento: null,
    arquivos: [
      { id: 'a1', sessao_id: 's1', momento: 'antes', storage_path: 'c1/k1/s1/a.jpg', legenda: null, ordem: 0, criado_em: '' },
      { id: 'a2', sessao_id: 's1', momento: 'depois', storage_path: 'c1/k1/s1/b.jpg', legenda: null, ordem: 1, criado_em: '' },
    ],
  },
  {
    id: 's2', clinica_id: 'c1', cliente_id: 'k2', profissional_id: 'p1', agendamento_id: null, titulo: 'Abdômen',
    descricao: null, regiao: null, data_sessao: '2026-12-01', criado_em: '2026-12-01T12:00:00Z', atualizado_em: null,
    cliente: { nome_completo: 'Joana Reis' }, profissional: null, agendamento: null, arquivos: [],
  },
];

beforeEach(() => {
  sb.limpar();
  sb.responder((c) => (c.alvo === 'fotos_sessoes' ? { data: SESSOES } : c.alvo === 'storage:antes-depois' ? { data: [] } : undefined));
  useAuth.setState({ clinicaAtivaId: 'c1', userId: 'u1' } as never);
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminFotosPage />
    </QueryClientProvider>,
    { caminho: '/admin/fotos' },
  );
}

describe('fotos antes/depois da clínica', () => {
  it('lê só as sessões da clínica ativa, das mais recentes, com o nome do cliente', async () => {
    const lidas = await fotosAntesDepoisRepo.listByClinic('c1');
    const consulta = sb.de('fotos_sessoes')[0];
    expect(eq(consulta, 'clinica_id')).toBe('c1');
    expect(consulta.chamadas.find((x) => x.m === 'order')?.a).toEqual(['criado_em', { ascending: false }]);
    expect(lidas[0].clienteNome).toBe('Maria Lima');
  });

  it('mostra cada sessão com o cliente, o título e as fotos; tocar abre a sessão no perfil e volta para cá', async () => {
    const t = abrir();
    expect(await screen.findByText('Maria Lima')).toBeInTheDocument();
    expect(screen.getByText('Tratamento facial')).toBeInTheDocument();
    expect(screen.getByText(/1 antes · 1 depois/)).toBeInTheDocument();
    expect(screen.getByText('Joana Reis')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: /Maria Lima/ }));
    expect(t.onde()).toBe('/admin/clientes/k1/foto/s1');
    expect(t.estado()).toEqual({ voltar: '/admin/fotos' });
  });

  it('busca pelo nome do cliente', async () => {
    const t = abrir();
    await screen.findByText('Maria Lima');
    await t.user.type(screen.getByRole('searchbox', { name: 'Buscar por cliente' }), 'joana');
    await waitFor(() => expect(screen.queryByText('Maria Lima')).not.toBeInTheDocument());
    expect(screen.getByText('Joana Reis')).toBeInTheDocument();
  });

  it('sem sessões, explica que as fotos são registradas no perfil de cada cliente', async () => {
    sb.responder((c) => (c.alvo === 'fotos_sessoes' ? { data: [] } : undefined));
    abrir();
    expect(await screen.findByText('Nenhuma foto registrada ainda')).toBeInTheDocument();
    expect(screen.getByText(/no perfil de cada cliente/)).toBeInTheDocument();
  });

  it('o voltar leva para as Configurações', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(t.onde()).toBe('/admin/configuracoes');
  });
});
