// Política de faltas (13.2, PR C): o que a cliente vê. Sinal exigido na etapa
// Pagamento, cancelar fora do prazo com a taxa (app e link do lembrete) e o
// aviso da reserva cancelada sem o sinal.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import OpcoesPagamentoPage from '@/pages/usuario/agenda/OpcoesPagamentoPage';
import CancelarAgendamentoPage from '@/pages/usuario/agenda/CancelarAgendamentoPage';
import SucessoCancelamentoPage from '@/pages/usuario/agenda/SucessoCancelamentoPage';
import LembreteAcaoPage from '@/pages/publico/LembreteAcaoPage';
import { linkReservaSemSinalDaNotificacao } from '@/components/common/UserNotificationsModal';
import type { NotificationModel } from '@/types/models';

const TOKEN = '11111111-2222-3333-4444-555555555555';
const amanha = () => new Date(Date.now() + 20 * 3600000).toISOString();

const PREVIA_TAXA = {
  prazo_horas: 24,
  dentro_prazo: false,
  pode_cancelar: true,
  taxa: 60,
  pago: 0,
  abatido: 0,
  a_pagar: 60,
  devolver: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'u1' });
  useClinicSelection.setState({ id: 'c1', slug: 'bella' });
});

describe('etapa Pagamento com o sinal exigido', () => {
  const bookingData = { serviceId: 's1', serviceName: 'Limpeza de pele', price: 'R$ 200,00', priceValue: 200 };

  it('sem faltas: as duas opções, como antes', async () => {
    sb.responder({ 'rpc:minha_situacao_faltas': { data: { faltas: 0, exige_sinal: false } } });
    abrirTela(<OpcoesPagamentoPage />, { state: { bookingData } });
    expect(await screen.findByRole('button', { name: /Pagar na clínica/i })).toBeInTheDocument();
    expect(screen.queryByText('Esta reserva pede um sinal')).not.toBeInTheDocument();
  });

  it('com o sinal exigido: explica e não oferece pagar na clínica', async () => {
    sb.responder({ 'rpc:minha_situacao_faltas': { data: { faltas: 2, exige_sinal: true, pct_sinal: 30 } } });
    abrirTela(<OpcoesPagamentoPage />, { state: { bookingData } });
    expect(await screen.findByText('Esta reserva pede um sinal')).toBeInTheDocument();
    expect(screen.getByText(/pede um sinal de 30% para confirmar/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pagar online/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pagar na clínica/i })).not.toBeInTheDocument();
  });
});

describe('cancelar pelo app', () => {
  const appointment = { id: 'ag1', dataHora: amanha(), servicoNome: 'Limpeza de pele', profissionalNome: 'Ana' };

  it('fora do prazo com taxa: mostra o valor e cancela pela função com taxa', async () => {
    sb.responder({
      'rpc:previa_cancelamento': { data: PREVIA_TAXA },
      'rpc:cliente_cancelar_com_taxa': { data: { status: 'cancelado', a_pagar: 60, devolver: 0 } },
    });
    const t = abrirTela(<CancelarAgendamentoPage />, { state: { appointment } });
    expect(await screen.findByText(/Cancelar agora tem taxa de R\$\s60,00/)).toBeInTheDocument();
    expect(screen.getByText(/Ficam R\$\s60,00 para pagar à clínica/)).toBeInTheDocument();
    await t.user.click(screen.getAllByRole('radio')[0]);
    await t.user.click(screen.getByRole('button', { name: /Cancelar com taxa de R\$\s60,00/ }));
    await waitFor(() => expect(t.onde()).toBe('/sucesso-cancelamento'));
    expect(arg(sb.de('rpc:cliente_cancelar_com_taxa')[0], 'rpc')).toEqual({
      p_agendamento: 'ag1',
      p_motivo: 'Imprevisto pessoal',
    });
    expect(sb.de('rpc:cliente_cancelar_agendamento')).toHaveLength(0);
  });

  it('no prazo: o cancelamento de sempre, sem aviso de taxa', async () => {
    sb.responder({
      'rpc:previa_cancelamento': { data: { ...PREVIA_TAXA, dentro_prazo: true, taxa: 0, a_pagar: 0 } },
      'rpc:cliente_cancelar_agendamento': { data: { reembolso_pendente: false } },
    });
    const t = abrirTela(<CancelarAgendamentoPage />, { state: { appointment } });
    await waitFor(() => expect(sb.de('rpc:previa_cancelamento')).toHaveLength(1));
    expect(screen.queryByText(/Cancelar agora tem taxa/)).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('radio', { name: 'Outro' }));
    await t.user.type(screen.getByLabelText('Comentários adicionais (opcional)'), 'Vou viajar');
    await t.user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(t.onde()).toBe('/sucesso-cancelamento'));
    // O motivo vai com o cancelamento (T-26).
    expect(arg(sb.de('rpc:cliente_cancelar_agendamento')[0], 'rpc')).toEqual({ p_agendamento: 'ag1', p_motivo: 'Vou viajar' });
    expect(sb.de('rpc:cliente_cancelar_com_taxa')).toHaveLength(0);
  });
});

describe('devolução do que já foi pago (T-38)', () => {
  const appointment = { id: 'ag1', dataHora: amanha(), servicoNome: 'Limpeza de pele', status: 'confirmado', pago: true, valorTotal: 200 } as never;

  it('no prazo: diz quanto volta antes de cancelar', async () => {
    sb.responder({
      'rpc:previa_cancelamento': { data: { ...PREVIA_TAXA, dentro_prazo: true, taxa: 0, a_pagar: 0, pago: 200, devolver: 200 } },
      'rpc:cliente_cancelar_agendamento': { data: { reembolso_pendente: true } },
    });
    const t = abrirTela(<CancelarAgendamentoPage />, { state: { appointment } });
    expect(await screen.findByText(/a clínica devolve R\$\s200,00/)).toBeInTheDocument();
    await t.user.click(screen.getAllByRole('radio')[0]);
    await t.user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(t.onde()).toBe('/sucesso-cancelamento'));
  });

  it('a tela final repete o valor e diz onde acompanhar; sem devolução, nada', () => {
    const { unmount } = abrirTela(<SucessoCancelamentoPage />, { state: { devolver: 200 } });
    expect(screen.getByText(/A clínica vai devolver R\$\s200,00/)).toBeInTheDocument();
    unmount();
    abrirTela(<SucessoCancelamentoPage />);
    expect(screen.queryByText(/vai devolver/)).toBeNull();
  });
});

describe('link do lembrete', () => {
  const appt = {
    cliente_nome: 'Mariana',
    servico_nome: 'Limpeza de pele',
    profissional_nome: 'Ana',
    data_hora: amanha(),
    status: 'pendente',
    clinica_nome: 'Clínica Exemplo',
    clinica_whatsapp: '11999990000',
  };
  const abrir = () => abrirTela(<LembreteAcaoPage />, { caminho: `/lembrete/${TOKEN}`, rota: '/lembrete/:token' });

  it('fora do prazo com taxa: o primeiro toque mostra a taxa, o segundo cancela', async () => {
    sb.responder({
      'rpc:agendamento_por_token': { data: appt },
      'rpc:previa_cancelamento_token': { data: PREVIA_TAXA },
      'rpc:agendamento_acao_token': { data: { ok: true, status: 'cancelado' } },
    });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Cancelar com taxa de R\$\s60,00/ }));
    expect(screen.getByText(/Cancelar agora tem taxa de R\$\s60,00/)).toBeInTheDocument();
    expect(sb.de('rpc:agendamento_acao_token')).toHaveLength(0);
    await t.user.click(screen.getByRole('button', { name: 'Confirmar o cancelamento com taxa' }));
    await waitFor(() => expect(sb.de('rpc:agendamento_acao_token')).toHaveLength(1));
    expect(arg(sb.de('rpc:agendamento_acao_token')[0], 'rpc')).toEqual({ p_token: TOKEN, p_acao: 'cancelar_com_taxa' });
  });

  it('fora do prazo sem taxa: sem botão de cancelar, fala com a clínica', async () => {
    sb.responder({
      'rpc:agendamento_por_token': { data: appt },
      'rpc:previa_cancelamento_token': { data: { ...PREVIA_TAXA, pode_cancelar: false, taxa: 0, a_pagar: 0 } },
    });
    abrir();
    expect(await screen.findByText('O prazo para cancelar por aqui já passou. Fale com a clínica.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar/ })).not.toBeInTheDocument();
  });

  it('no prazo: cancela como antes', async () => {
    sb.responder({
      'rpc:agendamento_por_token': { data: appt },
      'rpc:previa_cancelamento_token': { data: { ...PREVIA_TAXA, dentro_prazo: true, taxa: 0, a_pagar: 0 } },
      'rpc:agendamento_acao_token': { data: { ok: true, status: 'cancelado' } },
    });
    const t = abrir();
    await waitFor(() => expect(sb.de('rpc:previa_cancelamento_token')).toHaveLength(1));
    await t.user.click(await screen.findByRole('button', { name: 'Cancelar agendamento' }));
    await waitFor(() => expect(sb.de('rpc:agendamento_acao_token')).toHaveLength(1));
    expect(arg(sb.de('rpc:agendamento_acao_token')[0], 'rpc')).toEqual({ p_token: TOKEN, p_acao: 'cancelar' });
  });
});

describe('aviso da reserva cancelada sem o sinal', () => {
  const n = (tipo: string, link: unknown) => ({ tipo, metadata: { link } }) as unknown as NotificationModel;

  it('abre a página da clínica para agendar de novo', () => {
    expect(linkReservaSemSinalDaNotificacao(n('reserva_sem_sinal', '/c/bella'))).toBe('/c/bella');
  });

  it('ignora outro tipo e link estranho', () => {
    expect(linkReservaSemSinalDaNotificacao(n('agendamento', '/c/bella'))).toBeNull();
    expect(linkReservaSemSinalDaNotificacao(n('reserva_sem_sinal', 'https://exemplo.com'))).toBeNull();
    expect(linkReservaSemSinalDaNotificacao(n('reserva_sem_sinal', '/c/bella/../admin'))).toBeNull();
  });
});
