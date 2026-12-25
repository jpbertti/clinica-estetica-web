// Auditoria 12/2026, P-16: detalhe do agendamento, lado da cliente.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';
import type { AppointmentModel } from '@/types/models';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { appointmentsRepo, pagamentosRepo } from '@/repositories';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { faltasRepo } from '@/repositories/faltas';
import { perfilRepo } from '@/repositories/perfil';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import DetalhesAgendamentoPage from './DetalhesAgendamentoPage';

const emHoras = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const agendamento = (extra: Partial<AppointmentModel> = {}) =>
  ({
    id: 'ag1', clinicaId: 'cl2', clienteId: 'u1', clienteNome: 'Ana Prado', servicoId: 's1', servicoNome: 'Peeling', servicoDuracao: 60,
    profissionalNome: 'Bruna', dataHora: emHoras(72), status: 'confirmado', valorTotal: 200, valorPago: 0, pago: false, ...extra,
  }) as AppointmentModel;

const previa = (dentroPrazo: boolean, podeCancelar: boolean) => ({ prazoHoras: 24, dentroPrazo, podeCancelar, taxa: 0, pago: 0, abatido: 0, aPagar: 0, devolver: 0 });

function abrir(a?: AppointmentModel, doBanco: AppointmentModel | null = null) {
  vi.spyOn(appointmentsRepo, 'getById').mockResolvedValue(doBanco);
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DetalhesAgendamentoPage />
    </QueryClientProvider>,
    { caminho: '/detalhes-agendamento', state: a ? { appointment: a } : undefined },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  sb.limpar();
  sb.responder(() => ({ data: [] }));
  useAuth.setState({ userId: 'u1', userTipo: 'cliente' });
  // A clínica aberta no app é outra: os dados do atendimento não podem sair dela.
  useAppConfig.setState({ nomeComercial: 'Clínica Aberta', endereco: 'Rua A, 1', cidade: 'Recife', uf: 'PE' });
  vi.spyOn(pagamentosRepo, 'getConfigPublica').mockResolvedValue({ ativo: true } as never);
  vi.spyOn(configuracoesRepo, 'infoPublica').mockResolvedValue({
    nome_comercial: 'Clínica do Atendimento', endereco: 'Rua B, 2', telefone_fixo: null, whatsapp: '11999990000', cidade: 'Santos', uf: 'SP', logo_url: null,
  });
});

describe('detalhe do agendamento', () => {
  it('sem agendamento, explica e leva para a agenda', async () => {
    const { user, onde } = abrir();
    expect(screen.getByText('Agendamento não encontrado.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /agenda/i }));
    expect(onde()).toBe('/agenda');
  });

  it('vale o que está no banco, não o que veio da tela anterior', async () => {
    abrir(agendamento({ status: 'pendente' }), agendamento({ status: 'cancelado' }));
    expect(await screen.findByText('Cancelado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar agendamento' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pagar online agora' })).toBeNull();
  });

  it('pagar online leva o valor e a clínica do atendimento', async () => {
    vi.spyOn(perfilRepo, 'getCpf').mockResolvedValue('52998224725');
    const { user, onde, estado } = abrir(agendamento());
    await user.click(await screen.findByRole('button', { name: 'Pagar online agora' }));
    await waitFor(() => expect(onde()).toBe('/checkout'));
    expect(estado()).toMatchObject({ appointmentId: 'ag1', clinicaId: 'cl2', bookingData: { priceValue: 200 } });
  });

  it('sem CPF, pede antes de ir para o pagamento', async () => {
    vi.spyOn(perfilRepo, 'getCpf').mockResolvedValue(null);
    const { user, onde } = abrir(agendamento());
    await user.click(await screen.findByRole('button', { name: 'Pagar online agora' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/CPF/);
    expect(onde()).toBeNull();
  });

  it('já pago: não oferece pagar de novo', async () => {
    abrir(agendamento({ pago: true, valorPago: 200 }));
    expect(await screen.findByRole('button', { name: 'Recibo do procedimento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pagar online agora' })).toBeNull();
  });

  it('sinal pago mostra quanto falta pagar na clínica', async () => {
    abrir(agendamento({ pagamentoTipo: 'sinal', valorPago: 50 }));
    expect(await screen.findByText(/Restante de/)).toHaveTextContent(/150,00/);
  });

  it('o recibo sai com a clínica do atendimento, não com a que está aberta no app', async () => {
    const { user } = abrir(agendamento({ pago: true, valorPago: 200 }));
    await screen.findAllByText('Clínica do Atendimento');
    await user.click(screen.getByRole('button', { name: 'Recibo do procedimento' }));
    const recibo = document.querySelector('.ficha-print') as HTMLElement;
    expect(within(recibo).getAllByText(/Clínica do Atendimento/).length).toBeGreaterThan(0);
    expect(recibo).toHaveTextContent(/Santos\/SP/);
    expect(recibo).not.toHaveTextContent(/Clínica Aberta|Recife|Rua A/);
  });

  it('cancelar no prazo vai para o cancelamento; fora dele, sem taxa, manda falar com a clínica', async () => {
    const consulta = vi.spyOn(faltasRepo, 'previaCancelamento').mockResolvedValue(previa(true, true));
    const noPrazo = abrir(agendamento());
    await noPrazo.user.click(screen.getByRole('button', { name: 'Cancelar agendamento' }));
    await waitFor(() => expect(noPrazo.onde()).toBe('/cancelar-agendamento'));
    noPrazo.unmount();

    consulta.mockResolvedValue(previa(false, false));
    const fora = abrir(agendamento({ dataHora: emHoras(3) }));
    await fora.user.click(screen.getByRole('button', { name: 'Cancelar agendamento' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(fora.onde()).toBeNull();
  });

  it('atendimento concluído: avaliar no lugar de cancelar e reagendar', async () => {
    const { user, onde } = abrir(agendamento({ status: 'concluido', dataHora: emHoras(-48) }));
    expect(screen.queryByRole('button', { name: 'Reagendar horário' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Avaliar atendimento' }));
    expect(onde()).toBe('/avaliar-atendimento');
  });
});
