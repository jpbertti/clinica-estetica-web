// 6.7: fluxo de pacote.
// - A promoção cadastrada de 01/12 a 31/12 aparece com essas datas no Brasil
//   (data pura lida como UTC voltava um dia: 30/11 a 30/12).
// - Nas sessões, o profissional do pacote não se repete em cada linha; outro profissional aparece.
process.env.TZ = 'America/Sao_Paulo';

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repos = vi.hoisted(() => ({
  getContractById: vi.fn(),
  listByPackageContract: vi.fn(),
}));
vi.mock('@/repositories/packages', () => ({ packagesRepo: { getContractById: repos.getContractById } }));
vi.mock('@/repositories/appointments', () => ({ appointmentsRepo: { listByPackageContract: repos.listByPackageContract } }));

import PacoteDetalhesPage from './PacoteDetalhesPage';
import PacoteSessaoSelecaoPage from './PacoteSessaoSelecaoPage';

const PACOTE = {
  id: 'pk1', clinicaId: 'c1', titulo: 'Pacote Renovação', valorTotal: 890, precoPromocional: 749,
  dataInicioPromocao: '2026-12-01', dataFimPromocao: '2026-12-31', quantidadeSessoes: 2,
  servicos: [{ servicoId: 's1', quantidade: 2, nome: 'Limpeza de pele' }],
};
const ANA = { id: 'p1', nomeCompleto: 'Ana Souza' };
const PACOTE3 = { ...PACOTE, quantidadeSessoes: 3, servicos: [{ servicoId: 's1', quantidade: 3, nome: 'Limpeza de pele' }] };

describe('fluxo de pacote', () => {
  it('período da promoção com as datas cadastradas', () => {
    abrirTela(<PacoteDetalhesPage />, { state: { pacote: PACOTE } });
    expect(screen.getByText(/01\/12\/2026.*31\/12\/2026/)).toBeInTheDocument();
  });

  it('sessões: profissional do pacote não se repete, outro aparece; selo do status', async () => {
    const futuro = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
    repos.getContractById.mockResolvedValue({ id: 'ct1', status: 'ativo', sessoesRealizadas: 0 });
    repos.listByPackageContract.mockResolvedValue([
      { id: 'a1', sessaoNumero: 1, servicoId: 's1', dataHora: futuro(3), status: 'confirmado', profissionalNome: 'Ana Souza' },
      { id: 'a2', sessaoNumero: 2, servicoId: 's1', dataHora: futuro(10), status: 'pendente', profissionalNome: 'Carla Mendes' },
    ]);
    abrirTela(<PacoteSessaoSelecaoPage />, { state: { pacote: PACOTE, profissional: ANA, contratoId: 'ct1' } });
    expect(await screen.findByText('Confirmado')).toBeInTheDocument();
    expect(screen.getByText('Aguardando')).toBeInTheDocument();
    expect(screen.getByText(/· Carla Mendes/)).toBeInTheDocument();
    // "Ana Souza" só no topo (profissional do pacote), não nas linhas.
    expect(screen.getAllByText(/Ana Souza/)).toHaveLength(1);
  });

  it('sessão 2: a agenda abre só a partir do dia seguinte ao da sessão 1', async () => {
    const quando = new Date(Date.now() + 3 * 86_400_000);
    quando.setHours(16, 0, 0, 0);
    repos.getContractById.mockResolvedValue({ id: 'ct1', status: 'ativo', sessoesRealizadas: 0 });
    repos.listByPackageContract.mockResolvedValue([
      { id: 'a1', sessaoNumero: 1, servicoId: 's1', dataHora: quando.toISOString(), status: 'confirmado', profissionalNome: 'Ana Souza' },
    ]);
    const t = abrirTela(<PacoteSessaoSelecaoPage />, { state: { pacote: PACOTE, profissional: ANA, contratoId: 'ct1' } });
    await t.user.click(await screen.findByRole('button', { name: /Sessão 2/ }));
    const dia = new Date(quando.getFullYear(), quando.getMonth(), quando.getDate() + 1);
    const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;
    expect(t.estado()).toMatchObject({ sessaoNumero: 2, aPartirDe: iso, sessaoAnteriorEm: expect.any(String) });
  });

  it('pacote sem pagamento completo: a sessão 2 espera a 1 ser marcada', async () => {
    repos.getContractById.mockResolvedValue({ id: 'ct1', status: 'ativo', sessoesRealizadas: 0, pago: false });
    repos.listByPackageContract.mockResolvedValue([]);
    abrirTela(<PacoteSessaoSelecaoPage />, { state: { pacote: PACOTE3, profissional: ANA, contratoId: 'ct1' } });
    expect(await screen.findAllByText('Aguardando sessão anterior')).toHaveLength(2);
    expect(screen.getAllByText('Disponível para agendamento')).toHaveLength(1);
  });

  it.each([
    ['pago na clínica', { pago: true }],
    ['pago online', { pagoOnline: true }],
  ])('pacote %s: todas as sessões liberadas para marcar', async (_nome, pagamento) => {
    repos.getContractById.mockResolvedValue({ id: 'ct1', status: 'ativo', sessoesRealizadas: 0, ...pagamento });
    repos.listByPackageContract.mockResolvedValue([]);
    const t = abrirTela(<PacoteSessaoSelecaoPage />, { state: { pacote: PACOTE3, profissional: ANA, contratoId: 'ct1' } });
    expect(await screen.findAllByText('Disponível para agendamento')).toHaveLength(3);
    expect(screen.queryByText('Aguardando sessão anterior')).toBeNull();
    await t.user.click(screen.getByRole('button', { name: /Sessão 3/ }));
    expect(t.estado()).toMatchObject({ sessaoNumero: 3 });
  });
});

