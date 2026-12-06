// 6.9: ficha, foto e termo da cliente.
// - Cartão do topo: rótulos em sobretítulo (eyebrow-sm); serviço, profissional e região em Playfair verde.
// - Termo: rótulo da assinatura em sobretítulo; a lista "Meus termos" leva ao termo.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({ termoGet: vi.fn(), termoList: vi.fn(), fotoGet: vi.fn() }));
vi.mock('@/repositories/termosAssinados', () => ({
  termosAssinadosRepo: { getById: repos.termoGet, listByClient: repos.termoList },
}));
vi.mock('@/repositories/fotosAntesDepois', () => ({ fotosAntesDepoisRepo: { getById: repos.fotoGet } }));

import { useAuth } from '@/stores/auth';
import ClienteTermoPage from './ClienteTermoPage';
import ClienteFotoPage from './ClienteFotoPage';
import MeusTermosPage from '../perfil/MeusTermosPage';

const TERMO = {
  id: 't1', titulo: 'Termo de consentimento', servicoNome: 'Limpeza de pele', profissionalNome: 'Ana Souza',
  assinadoEm: '2026-12-03T15:00:00Z', conteudoSnapshot: 'Declaro que fui informada.',
  assinaturaImagem: 'data:image/png;base64,AA', assinanteNome: 'Maria Lima',
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ userId: 'u1' } as never);
});

describe('documentos da cliente', () => {
  it('termo: serviço e profissional em Playfair verde, rótulos em sobretítulo', async () => {
    repos.termoGet.mockResolvedValue(TERMO);
    abrirTela(<ClienteTermoPage />);
    const servico = await screen.findByText('Limpeza de pele');
    expect(servico).toHaveClass('font-display', 'text-primary');
    expect(screen.getByText('Profissional')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('Ana Souza')).toHaveClass('font-display', 'text-primary');
    expect(screen.getByText('Assinatura', { selector: 'p' })).toHaveClass('eyebrow-sm');
  });

  it('foto: região e data da sessão (data pura, sem voltar um dia)', async () => {
    process.env.TZ = 'America/Sao_Paulo';
    repos.fotoGet.mockResolvedValue({
      id: 's1', titulo: 'Antes e depois', servicoNome: 'Peeling', regiao: 'Rosto',
      dataSessao: '2026-12-01', criadoEm: '2026-12-01T12:00:00Z', arquivos: [],
    });
    abrirTela(<ClienteFotoPage />);
    expect(await screen.findByText('Peeling')).toHaveClass('font-display');
    expect(screen.getByText('Região')).toHaveClass('eyebrow-sm');
    expect(screen.getByText('Rosto')).toHaveClass('font-display', 'text-primary');
    expect(screen.getByText(/1 de dez de 2026/)).not.toHaveClass('font-display');
    expect(screen.getByText(/^1 de dez de 2026$/)).toBeInTheDocument();
  });

  it('meus termos: cada termo leva à sua página', async () => {
    repos.termoList.mockResolvedValue([TERMO]);
    const t = abrirTela(
      <QueryClientProvider client={new QueryClient()}>
        <MeusTermosPage />
      </QueryClientProvider>,
    );
    await t.user.click(await screen.findByRole('button', { name: /Termo de consentimento/ }));
    expect(t.onde()).toBe('/meu-termo/t1');
  });
});
