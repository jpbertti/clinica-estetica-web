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
  packagesRepo: { contratoAtivoOuNovo: vi.fn(async () => 'k1'), getContractById: vi.fn(async (): Promise<unknown> => null) },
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
        <Route path="/opcoes-pagamento" element={<p>tela de pagamento</p>} />
        <Route path="/checkout" element={<p>tela do checkout</p>} />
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
    const user = montar({ pacote: { id: 'pk1', quantidadeSessoes: 5, valorTotal: 500 } });
    // Primeira sessão do pacote pago na clínica: antes, o aceite (24/12).
    await user.click(screen.getByRole('checkbox', { name: /pago direto na clínica/ }));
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

  it('política de faltas: cliente bloqueada vê o aviso e nada é criado (nem o contrato)', async () => {
    repos.appointmentsRepo.limiteReserva.mockResolvedValue(null);
    sb.responder({ 'rpc:minha_situacao_faltas': { data: { faltas: 3, bloqueada: true } } });
    const user = montar({ pacote: { id: 'pk1', quantidadeSessoes: 5, valorTotal: 500 } });
    // Primeira sessão do pacote pago na clínica: antes, o aceite (24/12).
    await user.click(screen.getByRole('checkbox', { name: /pago direto na clínica/ }));
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('Para agendar, fale com a clínica')).toBeInTheDocument();
    expect(repos.packagesRepo.contratoAtivoOuNovo).not.toHaveBeenCalled();
    expect(repos.appointmentsRepo.create).not.toHaveBeenCalled();
  });

  it('política de faltas: mostra a taxa deste agendamento antes de confirmar', async () => {
    sb.responder({
      politica_faltas: {
        data: { clinica_id: 'c1', taxa_ativa: true, taxa_tipo: 'percentual', taxa_valor: 30, taxa_na_falta: false },
      },
    });
    montar({ priceValue: 200, price: 'R$ 200,00' });
    expect(await screen.findByText(/Neste agendamento, a taxa seria de R\$\s60,00/)).toBeInTheDocument();
    expect(screen.getByText(/tem taxa de 30% do valor/)).toBeInTheDocument();
  });

  it('a equipe agendando para uma cliente não consulta o limite', async () => {
    const user = montar({ clientId: 'cl9', clientName: 'Carla' });
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(repos.appointmentsRepo.limiteReserva).not.toHaveBeenCalled();
  });

  it('veio da lista de espera: sai da fila só depois de o agendamento ser criado (T-24)', async () => {
    const naFila = () => sb.de('lista_espera');
    repos.appointmentsRepo.create.mockRejectedValueOnce(new Error('Horário indisponível'));
    const user = montar({ clientId: 'cl9', clientName: 'Carla', esperaId: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText(/Horário indisponível/)).toBeInTheDocument();
    expect(naFila()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(naFila()).toHaveLength(1);
    expect(naFila()[0].chamadas).toContainEqual(expect.objectContaining({ m: 'update', a: [{ status: 'encaixado' }] }));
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

describe('confirmação da reserva: pagamento escolhido antes', () => {
  // Clínica com pagamento online e serviço com preço: o passo 2 é a escolha do pagamento.
  const comPreco = { priceValue: 70, price: 'R$ 70,00' };
  beforeEach(() => {
    repos.appointmentsRepo.limiteReserva.mockResolvedValue(null);
    repos.pagamentosRepo.getConfigPublica.mockResolvedValue({ ativo: true } as never);
  });

  it('sem a forma de pagamento escolhida, volta para a escolha e não agenda', async () => {
    montar(comPreco);
    expect(await screen.findByText('tela de pagamento')).toBeInTheDocument();
    expect(repos.appointmentsRepo.create).not.toHaveBeenCalled();
  });

  it('online: mostra a forma, confirma e vai para o Pix/cartão', async () => {
    const user = montar({ ...comPreco, formaPagamento: 'online' });
    expect(await screen.findByText('Online, logo após confirmar')).toBeInTheDocument();
    expect(screen.getByText('Total a pagar online')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar e pagar' }));
    expect(await screen.findByText('tela do checkout')).toBeInTheDocument();
    expect(repos.appointmentsRepo.create).toHaveBeenCalledTimes(1);
  });

  it('na clínica: mostra a forma, confirma e termina sem cobrar', async () => {
    const user = montar({ ...comPreco, formaPagamento: 'clinica' });
    expect(await screen.findByText('Na clínica, no dia')).toBeInTheDocument();
    expect(screen.getByText('Total a pagar na clínica')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(repos.appointmentsRepo.create).toHaveBeenCalledTimes(1);
  });

  it('clínica sem pagamento online: confirma direto, sem linha de pagamento', async () => {
    repos.pagamentosRepo.getConfigPublica.mockResolvedValue(null);
    const user = montar(comPreco);
    await waitFor(() => expect(repos.pagamentosRepo.getConfigPublica).toHaveBeenCalled());
    expect(screen.queryByText('Pagamento')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
    expect(repos.appointmentsRepo.create).toHaveBeenCalledTimes(1);
  });
});

describe('pacote: primeira sessão paga na clínica (24/12)', () => {
  const sessao = (extra: Record<string, unknown> = {}) =>
    montar({ pacoteNome: 'Glow', price: 'Incluso no pacote', priceValue: 0, contratoId: 'k1', sessaoNumero: 1, ...extra });
  const contrato = (extra: Record<string, unknown>) =>
    repos.packagesRepo.getContractById.mockResolvedValue({ id: 'k1', valorPago: 600, pago: false, pagoOnline: false, pagamentoEscolha: 'clinica', ...extra });

  it('sem pagamento online: mostra o valor do pacote e só confirma depois do aceite', async () => {
    contrato({});
    const user = sessao();
    expect(await screen.findByText('Total do pacote (pago na clínica)')).toBeInTheDocument();
    expect(screen.getByText(/600,00/)).toBeInTheDocument();
    expect(screen.queryByText('Incluso no pacote')).not.toBeInTheDocument();
    const confirmar = screen.getByRole('button', { name: 'Confirmar agendamento' });
    expect(confirmar).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /pago direto na clínica/ }));
    expect(confirmar).toBeEnabled();
  });

  it('pago (ou escolhido) online: segue "Incluso no pacote", sem aceite', async () => {
    contrato({ pagamentoEscolha: 'online' });
    sessao();
    expect(await screen.findByText('Incluso no pacote')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar agendamento' })).toBeEnabled());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('da segunda sessão em diante: "Incluso no pacote", sem aceite', async () => {
    contrato({});
    sessao({ sessaoNumero: 2 });
    await waitFor(() => expect(repos.packagesRepo.getContractById).toHaveBeenCalled());
    expect(await screen.findByText('Incluso no pacote')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('a equipe agendando para uma cliente: nada muda', () => {
    sessao({ clientId: 'cli9' });
    expect(repos.packagesRepo.getContractById).not.toHaveBeenCalled();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
