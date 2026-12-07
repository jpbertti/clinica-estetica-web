// Meus agendamentos (6.4): dias com sobretítulo + data, atendimentos em lista,
// sessão de pacote no título e avaliação antiga só para ler.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { appointmentsRepo } from '@/repositories/appointments';
import { promotionsRepo } from '@/repositories/promotions';
import AgendaPage from './AgendaPage';

const em = (dias: number, h: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  d.setHours(h, 0, 0, 0);
  return d.toISOString();
};
const base = { clienteId: 'u1', profissionalId: 'p1', servicoId: 's1', clinicaNome: 'Bella', profissionalNome: 'Carla' };
const PROXIMOS = [
  { ...base, id: 'a1', dataHora: em(0, 14), status: 'confirmado', servicoNome: 'Limpeza de pele', servicoDuracao: 60, pago: true },
  { ...base, id: 'a2', dataHora: em(5, 16), status: 'confirmado', servicoNome: 'Drenagem', sessaoNumero: 3, pacoteNome: 'Pacote 10 sessões' },
  { ...base, id: 'a3', dataHora: em(5, 18), status: 'pendente', servicoNome: 'Sobrancelha' },
];
const HISTORICO = [
  {
    ...base, id: 'h1', dataHora: em(-20, 9), status: 'concluido', servicoNome: 'Peeling',
    evaluation: { id: 'e1', nota: 4, comentario: 'Muito bom', criadoEm: em(-19, 10) },
  },
  { ...base, id: 'h2', dataHora: em(-25, 9), status: 'cancelado', servicoNome: 'Massagem' },
];

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AgendaPage />
    </QueryClientProvider>,
    { caminho: '/agenda' },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  useAuth.setState({ userId: 'u1', userTipo: 'cliente' } as never);
  useClinicSelection.setState({ id: 'c1', slug: 'bella' } as never);
  vi.spyOn(appointmentsRepo, 'getUpcoming').mockResolvedValue(PROXIMOS as never);
  vi.spyOn(appointmentsRepo, 'getPastForUser').mockResolvedValue(HISTORICO as never);
  vi.spyOn(promotionsRepo, 'listActive').mockResolvedValue([]);
});

describe('meus agendamentos', () => {
  it('agrupa por dia: hoje no sobretítulo e os do mesmo dia numa lista só', async () => {
    abrir();
    expect(await screen.findByText(/^Hoje · /)).toBeInTheDocument();
    const listas = screen.getAllByRole('list');
    expect(listas).toHaveLength(2);
    expect(within(listas[1]).getAllByRole('listitem')).toHaveLength(2);
  });

  it('sessão de pacote vai no título; pacote na linha de baixo', async () => {
    abrir();
    expect(await screen.findByText('Drenagem · Sessão 3')).toBeInTheDocument();
    expect(screen.getByText('Pacote 10 sessões')).toBeInTheDocument();
  });

  it('card: serviço em Playfair, depois clínica e profissional cada um na sua linha', async () => {
    abrir();
    const servico = await screen.findByText('Drenagem · Sessão 3');
    expect(servico).toHaveClass('font-display', 'text-primary');
    const item = servico.closest('li')!;
    expect(within(item).getByText('Bella')).toBeInTheDocument();
    expect(within(item).getByText('Carla')).toBeInTheDocument();
    expect(within(item).queryByText('Bella · Carla')).toBeNull();
  });

  it('tocar na linha abre os detalhes com o agendamento', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Limpeza de pele/ }));
    expect(t.onde()).toBe('/detalhes-agendamento');
    expect(t.estado().appointment.id).toBe('a1');
  });

  it('histórico: avaliação antiga abre só para ler; cancelado oferece agendar de novo', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('tab', { name: 'Histórico' }));
    expect(screen.getByRole('button', { name: 'Agendar novamente' })).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: /Atendimento avaliado/ }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Muito bom')).toBeInTheDocument();
  });
});
