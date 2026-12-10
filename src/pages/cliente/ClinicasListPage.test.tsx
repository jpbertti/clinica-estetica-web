// Lista de clínicas: busca (nome, serviço, cidade), filtros e favoritas.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repo = vi.hoisted(() => ({
  listAtivas: vi.fn(),
  vitrine: vi.fn(),
  favoritas: vi.fn(),
  favoritar: vi.fn(),
}));
vi.mock('@/repositories/clinicas', () => ({ clinicasRepo: repo }));
vi.mock('@/components/common/PedidosVinculoCard', () => ({ PedidosVinculoCard: () => null }));

import { useAuth } from '@/stores/auth';
import ClinicasListPage from './ClinicasListPage';

// O jsdom do Vitest não traz localStorage: um em memória basta.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
    clear: () => guardado.clear(),
  },
});

const clinica = (id: string, nome: string, cidade: string) => ({
  id, slug: id, nomeComercial: nome, cidade, uf: 'SP', endereco: null, descricao: null, capaUrl: null, logoUrl: null,
});

function abrir(state?: unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <ClinicasListPage />
    </QueryClientProvider>,
    { caminho: '/clinicas', state },
  );
}

const nomes = () => screen.getAllByRole('article').map((a) => within(a).getAllByRole('button')[1].textContent);

beforeEach(() => {
  vi.clearAllMocks();
  guardado.clear();
  repo.listAtivas.mockResolvedValue([
    clinica('a', 'Studio Áurea', 'Belo Horizonte'),
    clinica('b', 'Clínica Bella', 'São Paulo'),
    clinica('c', 'Renova', 'Rio de Janeiro'),
  ]);
  repo.vitrine.mockResolvedValue({
    a: { nota: 5, avaliacoes: 1, servicos: '' },
    b: { nota: 4.8, avaliacoes: 40, servicos: 'Limpeza de pele | Drenagem' },
  });
  repo.favoritas.mockResolvedValue(['c']);
  repo.favoritar.mockResolvedValue(undefined);
  useAuth.setState({ isAuthenticated: false, userId: null, userNome: null } as never);
});

describe('lista de clínicas', () => {
  it('conta com o número em negrito, no plural e no singular', async () => {
    const t = abrir();
    const total = await screen.findByText('3 clínicas');
    expect(total.tagName).toBe('STRONG');
    expect(total.parentElement).toHaveTextContent('3 clínicas encontradas');
    await t.user.type(screen.getByRole('searchbox'), 'renova');
    expect(await screen.findByText('1 clínica')).toBeInTheDocument();
    expect(screen.getByText('1 clínica').parentElement).toHaveTextContent('1 clínica encontrada');
  });

  it('mostra a nota ou "Sem avaliações"', async () => {
    abrir();
    expect(await screen.findByText('4,8')).toBeInTheDocument();
    expect(screen.getByText('(40 avaliações)')).toBeInTheDocument();
    expect(screen.getByText('(1 avaliação)')).toBeInTheDocument();
    expect(screen.getAllByText('Sem avaliações')).toHaveLength(1);
  });

  it('notas que não carregaram: não diz "Sem avaliações" (a clínica pode ter)', async () => {
    repo.vitrine.mockRejectedValue(new Error('function clinicas_vitrine does not exist'));
    abrir();
    expect(await screen.findByText('3 clínicas')).toBeInTheDocument();
    await waitFor(() => expect(repo.vitrine).toHaveBeenCalled());
    expect(screen.queryByText('Sem avaliações')).not.toBeInTheDocument();
    expect(screen.queryByText('(40 avaliações)')).not.toBeInTheDocument();
  });

  it('mais próximas: usa a localização rápida (sem GPS) e ordena pela distância', async () => {
    // Endereços já conhecidos no navegador: sem ir à rede.
    localStorage.setItem('lembre:geo:v2', JSON.stringify({
      'Belo Horizonte, SP, Brasil': { lat: -19.92, lng: -43.94 },
      'São Paulo, SP, Brasil': { lat: -23.55, lng: -46.63 },
      'Rio de Janeiro, SP, Brasil': { lat: -22.91, lng: -43.17 },
    }));
    const opcoes: PositionOptions[] = [];
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: PositionCallback, _e: PositionErrorCallback, o: PositionOptions) => {
          opcoes.push(o);
          ok({ coords: { latitude: -23.56, longitude: -46.65 } } as GeolocationPosition);
        },
      },
    });
    const t = abrir();
    await screen.findByText('3 clínicas');
    await t.user.click(screen.getByRole('button', { name: /Mais próximas/ }));
    await waitFor(() => expect(nomes()).toEqual(['Clínica Bella', 'Renova', 'Studio Áurea']));
    expect(opcoes[0].enableHighAccuracy).toBe(false);
  });

  it('busca pelo serviço, sem acento', async () => {
    const t = abrir();
    await screen.findByText('3 clínicas');
    await t.user.type(screen.getByRole('searchbox'), 'drenagem');
    await waitFor(() => expect(nomes()).toEqual(['Clínica Bella']));
    await t.user.clear(screen.getByRole('searchbox'));
    await t.user.type(screen.getByRole('searchbox'), 'aurea');
    await waitFor(() => expect(nomes()).toEqual(['Studio Áurea']));
  });

  it('mais bem avaliadas: 4,8 com 40 avaliações antes de 5,0 com uma; sem nota no fim', async () => {
    const t = abrir();
    await screen.findByText('3 clínicas');
    await t.user.click(screen.getByRole('button', { name: 'Mais bem avaliadas' }));
    expect(nomes()).toEqual(['Clínica Bella', 'Studio Áurea', 'Renova']);
    expect(screen.getByRole('button', { name: 'Mais bem avaliadas' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('sem "Perto de mim": quem faz isso é o filtro Mais próximas', async () => {
    abrir();
    await screen.findByText('3 clínicas');
    expect(screen.queryByRole('button', { name: /perto de mim/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mais próximas' })).toBeInTheDocument();
  });
});

describe('favoritas', () => {
  it('sem login: o filtro leva ao login com o aviso e volta para as favoritas', async () => {
    const t = abrir();
    await screen.findByText('3 clínicas');
    await t.user.click(screen.getByRole('button', { name: 'Favoritas' }));
    await waitFor(() => expect(t.onde()).toBe('/login'));
    expect(t.estado()).toEqual({
      from: '/clinicas',
      fromState: { filtro: 'favoritas' },
      aviso: 'Para acessar esse conteúdo, faça login.',
    });
  });

  it('sem login: o coração também pede login', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Favoritar: Renova' }));
    await waitFor(() => expect(t.onde()).toBe('/login'));
    expect(repo.favoritar).not.toHaveBeenCalled();
  });

  it('logado: filtra as favoritas e o coração marca e desmarca', async () => {
    useAuth.setState({ isAuthenticated: true, userId: 'u1', userNome: 'João Silva' } as never);
    const t = abrir();
    expect(await screen.findByText('Olá, João')).toBeInTheDocument();
    await screen.findByRole('button', { name: 'Tirar das favoritas: Renova' });
    await t.user.click(screen.getByRole('button', { name: 'Favoritas' }));
    expect(nomes()).toEqual(['Renova']);

    await t.user.click(screen.getByRole('button', { name: 'Todas as clínicas' }));
    await t.user.click(screen.getByRole('button', { name: 'Favoritar: Clínica Bella' }));
    expect(repo.favoritar).toHaveBeenCalledWith('b', true);
    expect(screen.getByRole('button', { name: 'Tirar das favoritas: Clínica Bella' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('logado sem favoritas: explica como favoritar', async () => {
    useAuth.setState({ isAuthenticated: true, userId: 'u1', userNome: 'Ana' } as never);
    repo.favoritas.mockResolvedValue([]);
    abrir({ filtro: 'favoritas' });
    expect(await screen.findByText('Nenhuma clínica favorita ainda')).toBeInTheDocument();
  });

  it('erro ao favoritar: desfaz a marcação', async () => {
    useAuth.setState({ isAuthenticated: true, userId: 'u1', userNome: 'Ana' } as never);
    repo.favoritar.mockRejectedValue(new Error('falhou'));
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Favoritar: Studio Áurea' }));
    expect(await screen.findByRole('button', { name: 'Favoritar: Studio Áurea' })).toHaveAttribute('aria-pressed', 'false');
  });
});
