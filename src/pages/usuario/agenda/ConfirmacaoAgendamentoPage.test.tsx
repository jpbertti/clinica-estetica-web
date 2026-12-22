// Confirmação da reserva: com o limite da cliente atingido (auditoria 12/12, V4),
// o aviso aparece e nada é criado (nem o contrato de pacote). O cupom da
// clínica é conferido aqui e entra no agendamento ao confirmar.
import { render, screen, waitFor } from '@testing-library/react';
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

import { arg, sb } from '@/test/supabaseMock';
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
  sb.limpar();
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

describe('confirmação da reserva: cupom da clínica', () => {
  const OK = { ok: true, codigo: 'VERAO10', tipo: 'percentual', valor: 10, valor_original: 200, desconto: 20, total: 180 };
  beforeEach(() => {
    repos.appointmentsRepo.limiteReserva.mockResolvedValue(null);
    sb.responder((c) => {
      if (c.alvo === 'rpc:previa_cupom_clinica') return { data: OK };
      if (c.alvo === 'rpc:aplicar_cupom_clinica') return { data: OK };
      return undefined;
    });
  });

  it('confere o código, mostra o total com desconto e grava no agendamento ao confirmar', async () => {
    const user = montar({ priceValue: 200, price: 'R$ 200,00' });
    await user.click(screen.getByRole('button', { name: 'Tenho um cupom' }));
    await user.type(screen.getByLabelText('Código do cupom'), 'verao10');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText(/R\$\s180,00/)).toBeInTheDocument();
    expect(arg(sb.de('rpc:previa_cupom_clinica')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_codigo: 'VERAO10', p_servico: 's1' });
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    await waitFor(() => expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:aplicar_cupom_clinica')[0], 'rpc')).toEqual({ p_agendamento: 'ag1', p_codigo: 'VERAO10' });
  });

  it('sem cupom, não grava cupom', async () => {
    const user = montar({ priceValue: 200, price: 'R$ 200,00' });
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);
  });

  it('sem preço, sessão de pacote ou equipe agendando: sem campo de cupom', () => {
    montar({ priceValue: 0 });
    expect(screen.queryByRole('button', { name: 'Tenho um cupom' })).not.toBeInTheDocument();
  });

  it('a equipe agendando para uma cliente não vê o campo', () => {
    montar({ priceValue: 200, clientId: 'cl9', clientName: 'Carla' });
    expect(screen.queryByRole('button', { name: 'Tenho um cupom' })).not.toBeInTheDocument();
  });
});
