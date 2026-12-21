// Minhas orientações (14.4): a cliente vê a lista, abre uma orientação, lê o
// texto e os produtos para casa, e abrir marca como lida. Nada é editável.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { configuracoesRepo } from '@/repositories/configuracoes';
import MinhasOrientacoesPage from './MinhasOrientacoesPage';
import MinhaOrientacaoPage from './MinhaOrientacaoPage';

const ID = '11111111-2222-3333-4444-555555555555';

const linha = (over: Record<string, unknown> = {}) => ({
  id: ID,
  clinica_id: 'c1',
  cliente_id: 'cli1',
  agendamento_id: 'ag1',
  profissional_id: 'p1',
  modelo_id: 'm1',
  clinica_nome: 'Bella Estética',
  servico_nome: 'Limpeza de pele',
  profissional_nome: 'Ana',
  data_atendimento: '2026-12-10T12:00:00Z',
  titulo: 'Cuidados após a limpeza de pele',
  texto: 'Olá, Maria! Estes são os cuidados:\n- Evite sol por 48 horas\n- Não use ácidos',
  produtos: [{ nome: 'Protetor solar FPS 50', uso: 'Toda manhã' }],
  origem: 'automatico',
  email: true,
  lida_em: null,
  criado_em: '2026-12-10T13:00:00Z',
  ...over,
});

function abrir(pagina: ReactElement, caminho: string, rota?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(<QueryClientProvider client={qc}>{pagina}</QueryClientProvider>, { caminho, rota });
}

beforeEach(() => {
  vi.restoreAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'cli1', userNome: 'Maria Souza' } as never);
  vi.spyOn(configuracoesRepo, 'infoPublica').mockResolvedValue({ whatsapp: '11999990000', telefone_fixo: null } as never);
});

describe('lista', () => {
  it('mostra as orientações da cliente, com a marca de nova, e abre a escolhida', async () => {
    sb.responder({ orientacoes_enviadas: { data: [linha(), linha({ id: 'o2', titulo: 'Cuidados após a toxina', lida_em: '2026-12-01T10:00:00Z' })] } });
    const t = abrir(<MinhasOrientacoesPage />, '/minhas-orientacoes');
    expect(await screen.findByText('Cuidados após a limpeza de pele')).toBeInTheDocument();
    expect(screen.getByText(/^Nova · Bella Estética/)).toBeInTheDocument();
    expect(screen.getByText('Cuidados após a toxina')).toBeInTheDocument();
    await t.user.click(screen.getByText('Cuidados após a limpeza de pele'));
    expect(t.onde()).toBe(`/minhas-orientacoes/${ID}`);
  });

  it('sem orientação ainda', async () => {
    sb.responder({ orientacoes_enviadas: { data: [] } });
    abrir(<MinhasOrientacoesPage />, '/minhas-orientacoes');
    expect(await screen.findByText('Nenhuma orientação ainda')).toBeInTheDocument();
  });
});

describe('uma orientação', () => {
  it('lê o texto em lista e os produtos para casa, e marca como lida', async () => {
    sb.responder({ orientacoes_enviadas: { data: linha() }, 'rpc:marcar_orientacao_lida': {} });
    abrir(<MinhaOrientacaoPage />, `/minhas-orientacoes/${ID}`, '/minhas-orientacoes/:id');
    expect(await screen.findByRole('heading', { name: 'Cuidados após a limpeza de pele' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      expect.arrayContaining(['Evite sol por 48 horas', 'Não use ácidos']),
    );
    expect(screen.getByRole('region', { name: 'Para usar em casa' })).toHaveTextContent('Protetor solar FPS 50Toda manhã');
    expect(screen.getByRole('button', { name: 'Falar com a clínica' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await waitFor(() => expect(sb.de('rpc:marcar_orientacao_lida')).toHaveLength(1));
    expect(arg(sb.de('rpc:marcar_orientacao_lida')[0], 'rpc')).toEqual({ p_id: ID });
  });

  it('já lida não marca de novo', async () => {
    sb.responder({ orientacoes_enviadas: { data: linha({ lida_em: '2026-12-11T10:00:00Z' }) } });
    abrir(<MinhaOrientacaoPage />, `/minhas-orientacoes/${ID}`, '/minhas-orientacoes/:id');
    expect(await screen.findByRole('heading', { name: 'Cuidados após a limpeza de pele' })).toBeInTheDocument();
    expect(sb.de('rpc:marcar_orientacao_lida')).toHaveLength(0);
  });

  it('não encontrada (de outra cliente ou removida)', async () => {
    sb.responder({ orientacoes_enviadas: { data: null } });
    abrir(<MinhaOrientacaoPage />, `/minhas-orientacoes/${ID}`, '/minhas-orientacoes/:id');
    expect(await screen.findByText('Orientação não encontrada')).toBeInTheDocument();
  });
});
