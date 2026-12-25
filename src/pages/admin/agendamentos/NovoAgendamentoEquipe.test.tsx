// T-01, T-02 e T-03: a equipe marca horário para a cliente (admin e profissional).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';

const r = vi.hoisted(() => ({
  clientes: { list: vi.fn(), solicitarVinculo: vi.fn() },
  servicos: { listActive: vi.fn() },
  pacotes: { listTemplates: vi.fn(), contratoAtivo: vi.fn() },
  profs: { getLinkedServiceIds: vi.fn(async () => []), getLinkedPackageIds: vi.fn(async () => []) },
  ags: { listByPackageContract: vi.fn() },
}));
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('@/repositories/clients', () => ({ clientsRepo: r.clientes }));
vi.mock('@/repositories/services', () => ({ servicesRepo: r.servicos }));
vi.mock('@/repositories/packages', () => ({ packagesRepo: r.pacotes }));
vi.mock('@/repositories/professionals', () => ({ professionalsRepo: r.profs }));
vi.mock('@/repositories/appointments', () => ({ appointmentsRepo: r.ags }));

import { useAuth } from '@/stores/auth';
import ProfissionalNovoAgendamentoPage from '@/pages/profissional/agenda/ProfissionalNovoAgendamentoPage';
import AdminNovoAgendamentoPage from './AdminNovoAgendamentoPage';

const servico = { id: 's1', nome: 'Massagem', preco: 100, duracaoMinutos: 60 };
const pacote = { id: 'pk1', titulo: 'Pacote Glow', valorTotal: 500, quantidadeSessoes: 2, servicos: [{ servicoId: 's1', quantidade: 2, nome: 'Massagem' }] };
const camila = { id: 'cam', nomeCompleto: 'Camila Duarte', email: '', tipo: 'cliente', vinculado: true };

function abrir(quem: 'admin' | 'profissional', state?: unknown) {
  useAuth.setState({
    userId: 'u1', userNome: 'Ana', userTipo: quem, clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'bella' }],
  } as never);
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {quem === 'admin' ? <AdminNovoAgendamentoPage /> : <ProfissionalNovoAgendamentoPage />}
    </QueryClientProvider>,
    { state },
  );
}
const botao = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  r.clientes.list.mockResolvedValue([camila]);
  r.servicos.listActive.mockResolvedValue([servico]);
  r.pacotes.listTemplates.mockResolvedValue([pacote]);
  r.pacotes.contratoAtivo.mockResolvedValue(null);
});

describe.each(['admin', 'profissional'] as const)('novo agendamento: %s', (quem) => {
  it('serviço e cliente escolhidos: abre os horários da clínica', async () => {
    const t = abrir(quem);
    await t.user.click(await screen.findByRole('radio', { name: /Massagem/ }));
    await t.user.click(botao('Escolher cliente'));
    await t.user.click(await screen.findByRole('radio', { name: /Camila/ }));
    await t.user.click(botao('Escolher horário'));
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendamento'));
    expect(t.estado()).toMatchObject({ clientId: 'cam', clientName: 'Camila Duarte', service: { id: 's1' } });
    // A profissional agenda para ela; o admin escolhe quem atende.
    expect(t.estado().profissional?.id).toBe(quem === 'profissional' ? 'u1' : undefined);
  });

  it('cliente veio sem serviço (aniversário): fica no serviço, com ela à vista, e segue até o horário', async () => {
    const t = abrir(quem, { waitlist: { clienteId: 'bia', clienteNome: 'Bia Lima', servicoId: null } });
    expect(await screen.findByText('Bia Lima')).toBeInTheDocument();
    expect(screen.getByText('Passo 1 de 2')).toBeInTheDocument();
    await t.user.click(await screen.findByRole('radio', { name: /Massagem/ }));
    await t.user.click(botao('Escolher horário'));
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendamento'));
    expect(t.estado()).toMatchObject({ clientId: 'bia', service: { id: 's1' } });
  });

  it('cliente veio com serviço: vai para o passo dela, já marcada mesmo fora da lista', async () => {
    abrir(quem, { waitlist: { clienteId: 'bia', clienteNome: 'Bia Lima', servicoId: 's1' } });
    expect(await screen.findByText('Passo 2 de 2')).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /Bia Lima/ })).toBeChecked();
  });
});

describe('novo agendamento de pacote pela equipe', () => {
  const escolherPacote = async () => {
    const t = abrir('admin', { waitlist: { clienteId: 'cam', clienteNome: 'Camila Duarte', servicoId: null } });
    await t.user.click(await screen.findByRole('radio', { name: /Pacote Glow/ }));
    await t.user.click(botao('Escolher horário'));
    return t;
  };
  const contrato = { id: 'k1', profissional: { id: 'p9', nomeCompleto: 'Bruna' } };

  it('a cliente já tem o pacote: segue da próxima sessão, com a profissional do contrato', async () => {
    r.pacotes.contratoAtivo.mockResolvedValue(contrato);
    r.ags.listByPackageContract.mockResolvedValue([{ servicoId: 's1', sessaoNumero: 1, status: 'confirmado', dataHora: '2027-01-10T10:00:00' }]);
    const t = await escolherPacote();
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendamento'));
    expect(t.estado()).toMatchObject({
      contratoId: 'k1', sessaoNumero: 2, serviceId: 's1', aPartirDe: '2027-01-11', profissional: { id: 'p9' },
    });
  });

  it('todas as sessões já marcadas: avisa e não sai da tela', async () => {
    r.pacotes.contratoAtivo.mockResolvedValue(contrato);
    r.ags.listByPackageContract.mockResolvedValue([1, 2].map((n) => ({ servicoId: 's1', sessaoNumero: n, status: 'confirmado', dataHora: `2027-01-1${n}T10:00:00` })));
    const t = await escolherPacote();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Todas as sessões deste pacote já têm horário marcado.'));
    expect(t.onde()).toBeNull();
  });

  it('pacote novo para ela: segue sem contrato (criado na confirmação)', async () => {
    const t = await escolherPacote();
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendamento'));
    expect(t.estado().contratoId).toBeUndefined();
  });
});
