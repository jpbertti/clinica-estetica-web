// 6.14: Pagamentos, NFS-e, Taxas e Fidelidade.
// - Taxas: o campo de valor cabe "1,99" no celular (antes cortava em "1,9").
// - NFS-e: nota cancelada em vermelho, como em Meus agendamentos; valor em tinta.
// - Pagamentos: data do webhook sem os segundos.
// - Fidelidade: nome da recompensa em Playfair verde, "Recompensa N" em sobretítulo.
process.env.TZ = 'America/Sao_Paulo';

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({
  nfse: { getConfig: vi.fn(), listNotas: vi.fn(), saveConfig: vi.fn() },
  pag: { getConfig: vi.fn(), saveConfig: vi.fn(), salvarChaveAsaas: vi.fn(), removerChaveAsaas: vi.fn() },
  fid: { getConfig: vi.fn(), listRewards: vi.fn(), saveConfig: vi.fn(), removeReward: vi.fn(), upsertReward: vi.fn() },
}));
vi.mock('@/repositories', async (orig) => ({
  ...(await orig<typeof import('@/repositories')>()),
  nfseRepo: repos.nfse,
  pagamentosRepo: repos.pag,
}));
vi.mock('@/repositories/fidelidade', () => ({ fidelidadeRepo: repos.fid }));
vi.mock('@/repositories/services', () => ({ servicesRepo: { listActive: async () => [] } }));
vi.mock('@/repositories/products', () => ({ productsRepo: { list: async () => [] } }));

import { useAuth } from '@/stores/auth';
import { LinhaValor } from '@/components/common/LinhaValor';
import AdminNfsePage from './AdminNfsePage';
import AdminPagamentosPage from './AdminPagamentosPage';
import AdminFidelidadePage from './AdminFidelidadePage';

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ clinicaAtivaId: 'c1' } as never);
});

describe('configurações financeiras', () => {
  it('taxas: campo de valor largo o bastante para "1,99" no celular', () => {
    render(<LinhaValor titulo="Cartão de débito" sufixo="%" value={1.99} onChange={() => {}} />);
    const campo = screen.getByLabelText('Cartão de débito');
    expect(campo.parentElement).toHaveClass('w-28');
    expect(campo).toHaveClass('pl-3');
  });

  it('nfse: cancelada em vermelho e valor em tinta', async () => {
    repos.nfse.getConfig.mockResolvedValue({ ativo: true, provedor: 'asaas', ambiente: 'homologacao', aliquotaIss: 2, reterIss: false });
    repos.nfse.listNotas.mockResolvedValue([
      { id: 'n1', clinicaId: 'c1', valor: 90, status: 'cancelada', criadoEm: '2026-12-01T17:00:00Z', clienteNome: 'Paula Souza' },
    ]);
    abrirTela(<AdminNfsePage />);
    expect(await screen.findByText('Cancelada')).toHaveClass('text-status-error');
    expect(screen.getByText(/90,00/)).toHaveClass('num', 'text-ink');
  });

  it('pagamentos: data do webhook sem os segundos', async () => {
    repos.pag.getConfig.mockResolvedValue({
      clinicaId: 'c1', ativo: true, provedor: 'asaas', ambiente: 'sandbox', chaveApiFinal: 'a9f2',
      webhookRegistradoEm: '2026-12-02T17:30:13Z', aceitaPix: true, aceitaCartao: true, permiteSinal: false, percentualSinal: 50,
    });
    abrirTela(<AdminPagamentosPage />);
    const linha = await screen.findByText(/Webhook/);
    expect(linha.textContent).toContain('02/12/2026, 14:30');
    expect(linha.textContent).not.toContain('14:30:13');
  });

  it('fidelidade: nome da recompensa em Playfair verde e "Recompensa 1" em sobretítulo', async () => {
    repos.fid.getConfig.mockResolvedValue({ clinicaId: 'c1', ativo: true, pontosPorReal: 1, pontosPorAtendimento: 10, incluiProdutos: false, incluiPacotes: false });
    repos.fid.listRewards.mockResolvedValue([
      { id: 'r1', titulo: 'Limpeza de pele grátis', descricao: null, pontosCusto: 500, tipo: 'desconto_percentual', valor: 10, servicoId: null, produtoId: null, ativo: false, ordem: 0 },
    ]);
    abrirTela(<AdminFidelidadePage />);
    expect(await screen.findByText('Recompensa 1')).toHaveClass('eyebrow-sm');
    expect(screen.getByRole('heading', { name: 'Limpeza de pele grátis' })).toHaveClass('font-display', 'font-bold', 'text-primary');
    expect(screen.getByText('Oculta')).toHaveClass('badge');
  });
});
