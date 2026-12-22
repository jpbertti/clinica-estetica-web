// Fase 3, item 3.4: tela de reserva. Mostra só os horários livres (expediente,
// atendimentos marcados, almoço e bloqueios), exige login para escolher e leva
// o que foi escolhido para a confirmação.
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const repo = vi.hoisted(() => ({
  listByService: vi.fn(),
  getClinicHours: vi.fn(),
  getWorkingHours: vi.fn(),
  getMonthlyBlocks: vi.fn(),
  getOccupiedTimes: vi.fn(),
  getProfessionalBlocksAndLunch: vi.fn(),
}));
vi.mock('@/repositories/professionals', async (original) => {
  const real = (await original()) as { professionalsRepo: Record<string, unknown> };
  return { professionalsRepo: { ...real.professionalsRepo, ...repo } };
});

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import AgendamentoPage from './AgendamentoPage';

// Segunda-feira, 2 de novembro de 2026, 7h (antes de a clínica abrir).
const HOJE = new Date(2026, 10, 2, 7, 0);
const SERVICO = { id: 's1', nome: 'Limpeza de pele', preco: 150, duracaoMinutos: 50 };
const ANA = { id: 'p1', nomeCompleto: 'Ana Lima', email: '', tipo: 'profissional', cargo: 'Esteticista' };
const SEMANA = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { dia_semana: d, hora_inicio: '09:00', hora_fim: '18:00', fechado: d === 0 }]));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOJE);
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'cl1', isAuthenticated: true } as never);
  useClinicSelection.setState({ id: 'c1', slug: 'bella' });
  repo.listByService.mockResolvedValue([ANA]);
  repo.getClinicHours.mockResolvedValue(SEMANA);
  repo.getWorkingHours.mockResolvedValue([{ dia_semana: 1, hora_inicio: '09:00', hora_fim: '12:00' }]);
  repo.getMonthlyBlocks.mockResolvedValue([]);
  // Um atendimento às 10h (50 min) já marcado.
  repo.getOccupiedTimes.mockResolvedValue([{ dateTime: new Date(2026, 10, 2, 10, 0), duration: 50 }]);
  repo.getProfessionalBlocksAndLunch.mockResolvedValue({
    blocks: [],
    work: { hora_inicio: '09:00', hora_fim: '12:00', fechado: false },
    lunch: null,
  });
});
afterEach(() => vi.useRealTimers());

const abrir = () => abrirTela(<AgendamentoPage />, { state: { service: SERVICO } });
const horarios = () =>
  screen
    .queryAllByRole('button')
    .map((b) => b.textContent?.trim() ?? '')
    .filter((x) => /^\d\d:\d\d$/.test(x));

describe('reserva: horários', () => {
  it('antes de escolher a profissional não há horários', async () => {
    abrir();
    expect(await screen.findByText('Selecione um profissional')).toBeInTheDocument();
    expect(horarios()).toEqual([]);
  });

  it('só os horários em que o serviço cabe inteiro, sem bater no atendimento das 10h', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    // 09:00 cabe (até 09:50). 09:30, 10:00 e 10:30 batem no das 10h–10:50.
    // 11:00 cabe (até 11:50). 11:30 passaria do fim do expediente (12h).
    await waitFor(() => expect(horarios()).toEqual(['09:00', '11:00']));
    expect(repo.getOccupiedTimes).toHaveBeenCalledWith(expect.objectContaining({ profId: 'p1', clientId: 'cl1' }));
  });

  it('almoço e bloqueio de horário tiram os horários do meio', async () => {
    repo.getOccupiedTimes.mockResolvedValue([]);
    repo.getProfessionalBlocksAndLunch.mockResolvedValue({
      blocks: [{ hora_inicio: '09:00', hora_fim: '09:30' }],
      work: { hora_inicio: '09:00', hora_fim: '12:00' },
      lunch: { hora_inicio: '11:00', hora_fim: '12:00' },
    });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    await waitFor(() => expect(horarios()).toEqual(['09:30', '10:00']));
  });

  it('dia de folga da profissional: nenhum horário', async () => {
    repo.getProfessionalBlocksAndLunch.mockResolvedValue({ blocks: [], work: { fechado: true }, lunch: null });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    expect(await screen.findByText('Nenhum horário disponível')).toBeInTheDocument();
    expect(horarios()).toEqual([]);
  });

  it('erro ao ler a agenda: mostra sem horários (em vez de horários errados)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.getProfessionalBlocksAndLunch.mockRejectedValue(new Error('timeout'));
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    expect(await screen.findByText('Nenhum horário disponível')).toBeInTheDocument();
  });
});

describe('reserva: profissional › dia › horário', () => {
  const secaoDe = (texto: string) => screen.getByText(texto).closest('section')!;

  it('uma parte libera a outra, e o primeiro traço enche em terços', async () => {
    const t = abrir();
    await screen.findByRole('button', { name: /Ana Lima/ });
    expect(screen.getByText(/Escolha o profissional/)).toBeInTheDocument();
    expect(secaoDe('Novembro de 2026')).toHaveAttribute('aria-disabled', 'true');
    expect(secaoDe('Horários')).toHaveAttribute('aria-disabled', 'true');

    await t.user.click(screen.getByRole('button', { name: /Ana Lima/ }));
    expect(screen.getByText(/Escolha o dia/)).toBeInTheDocument();
    expect(secaoDe('Novembro de 2026')).not.toHaveAttribute('aria-disabled');
    expect(secaoDe('Horários')).toHaveAttribute('aria-disabled', 'true');

    await t.user.click(screen.getByRole('button', { name: /segunda-feira, 2 de novembro/ }));
    expect(screen.getByText(/Escolha o horário/)).toBeInTheDocument();
    expect(secaoDe('Horários')).not.toHaveAttribute('aria-disabled');
  });
});

describe('reserva: seguir', () => {
  it('sem horário escolhido o botão fica desligado', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    await waitFor(() => expect(horarios()).toContain('09:00'));
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  it('escolhe e vai para a confirmação com serviço, profissional, dia e hora', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    await t.user.click(screen.getByRole('button', { name: /segunda-feira, 2 de novembro/ }));
    await t.user.click(await screen.findByRole('button', { name: '11:00' }));
    await t.user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(t.onde()).toBe('/c/bella/confirmacao-agendamento');
    const { bookingData } = t.estado();
    expect(bookingData).toMatchObject({
      serviceId: 's1',
      serviceName: 'Limpeza de pele',
      priceValue: 150,
      professionalId: 'p1',
      professional: 'Ana Lima',
      time: '11:00',
      duracaoMinutos: 50,
    });
    expect(new Date(bookingData.date).getDate()).toBe(2);
  });

  it('sem login: ver a agenda pode, escolher a profissional leva ao login e volta depois', async () => {
    useAuth.setState({ userId: null, isAuthenticated: false } as never);
    const t = abrirTela(<AgendamentoPage />, { caminho: '/c/bella/agendar', state: { service: SERVICO } });
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    expect(t.onde()).toBe('/login');
    expect(t.estado()).toMatchObject({ from: '/c/bella/agendar', fromState: { service: { id: 's1' } } });
  });
});

describe('reserva: sessão de pacote', () => {
  // Sessão 1 na terça, 3/11, às 16h: a sessão 2 só a partir de quarta, 4/11.
  const abrirSessao = () =>
    abrirTela(<AgendamentoPage />, {
      state: { service: SERVICO, sessaoNumero: 2, aPartirDe: '2026-11-04', sessaoAnteriorEm: new Date(2026, 10, 3, 16, 0).toISOString() },
    });

  it('avisa a partir de quando e trava os dias até a sessão anterior', async () => {
    const t = abrirSessao();
    expect(await screen.findByText('A sessão 2 fica depois da sessão 1 (03/11): escolha a partir de 04/11.')).toBeInTheDocument();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    expect(screen.getByRole('button', { name: /quarta-feira, 4 de novembro/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /terça-feira, 3 de novembro/, pressed: false })?.hasAttribute('disabled') ?? true).toBe(true);
  });

  it('segue para a confirmação no dia liberado', async () => {
    const t = abrirSessao();
    await t.user.click(await screen.findByRole('button', { name: /Ana Lima/ }));
    await t.user.click(screen.getByRole('button', { name: /quarta-feira, 4 de novembro/ }));
    await t.user.click(await screen.findByRole('button', { name: '11:00' }));
    await t.user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(new Date(t.estado().bookingData.date).getDate()).toBe(4);
  });
});

