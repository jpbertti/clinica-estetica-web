// Confirmação da reserva: com o limite da cliente atingido (auditoria 12/12, V4),
// o aviso aparece e nada é criado (nem o contrato de pacote).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repos = vi.hoisted(() => ({
  appointmentsRepo: {
    limiteReserva: vi.fn(),
    doClienteNoPeriodo: vi.fn(async () => []),
    doProfissionalNoPeriodo: vi.fn(async () => []),
    create: vi.fn(async () => ({ id: 'ag1' })),
  },
  professionalsRepo: {
    getProfessionalBlocksAndLunch: vi.fn(async () => ({ lunch: null, blocks: [] })),
    parseTimeToDate: vi.fn(),
  },
  packagesRepo: { contratoAtivoOuNovo: vi.fn(async () => 'k1') },
  pagamentosRepo: { getConfigPublica: vi.fn(async () => null) },
  notificationsRepo: { create: vi.fn(async () => undefined) },
}));
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories/appointments', () => ({ appointmentsRepo: repos.appointmentsRepo }));
vi.mock('@/repositories/professionals', () => ({ professionalsRepo: repos.professionalsRepo }));
vi.mock('@/repositories/packages', () => ({ packagesRepo: repos.packagesRepo }));
vi.mock('@/repositories/pagamentos', () => ({ pagamentosRepo: repos.pagamentosRepo }));
vi.mock('@/repositories/notifications', () => ({ notificationsRepo: repos.notificationsRepo }));

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import ConfirmacaoAgendamentoPage from './ConfirmacaoAgendamentoPage';

const AVISO = 'Você já tem 3 agendamentos aguardando confirmação nesta clínica.';

function montar(extra: Record<string, unknown> = {}) {
  const amanha = new Date(Date.now() + 86400000);
  const bookingData = {
    serviceId: 's1', serviceName: 'Limpeza de pele', priceValue: 0, professionalId: 'p1',
    professional: 'Ana', date: amanha.toISOString(), time: '10:00', ...extra,
  };
  render(
    <MemoryRouter initialEntries={[{ pathname: '/confirmacao', state: { bookingData } }]}>
      <Routes>
        <Route path="/confirmacao" element={<ConfirmacaoAgendamentoPage />} />
        <Route path="*" element={<p>outra tela</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ userId: 'u1' });
  useClinicSelection.setState({ id: 'c1', slug: null });
});

describe('confirmação da reserva: limite da cliente', () => {
  it('limite atingido: mostra o aviso e não cria agendamento nem contrato', async () => {
    repos.appointmentsRepo.limiteReserva.mockResolvedValue(AVISO);
    const user = montar({ pacote: { id: 'pk1', quantidadeSessoes: 5 } });
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(repos.appointmentsRepo.limiteReserva).toHaveBeenCalledWith('c1');
    expect(repos.packagesRepo.contratoAtivoOuNovo).not.toHaveBeenCalled();
    expect(repos.appointmentsRepo.create).not.toHaveBeenCalled();
  });

  it('sem limite: segue e cria o agendamento', async () => {
    repos.appointmentsRepo.limiteReserva.mockResolvedValue(null);
    const user = montar();
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(repos.appointmentsRepo.create).toHaveBeenCalledTimes(1);
  });

  it('a equipe agendando para uma cliente não consulta o limite', async () => {
    const user = montar({ clientId: 'cl9', clientName: 'Carla' });
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(repos.appointmentsRepo.limiteReserva).not.toHaveBeenCalled();
  });
});
