// Meus agendamentos (6.4): dias com sobretítulo + data, atendimentos em lista,
// sessão de pacote no título e avaliação antiga só para ler. Embaixo, as
// promoções das clínicas da cliente num carrossel com barra, pontos e setas.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { promotionsRepo } from '@/repositories/promotions';
import type { PromotionModel } from '@/types/models';
import AgendaPage, { TEMPO_BANNER_MS } from './AgendaPage';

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
  vi.spyOn(appointmentsRepo, 'getUpcoming').mockResolvedValue(PROXIMOS as never);
  vi.spyOn(appointmentsRepo, 'getPastForUser').mockResolvedValue(HISTORICO as never);
  vi.spyOn(promotionsRepo, 'listParaCliente').mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

const promo = (id: string, titulo: string, slug: string, nome: string): PromotionModel => ({
  id, titulo, subtitulo: null, imagemUrl: null, servicoId: `s-${id}`, pacoteId: null, ordem: 0, ativo: true,
  servico: { id: `s-${id}`, nome: titulo } as never, pacote: null, clinica: { id: `c-${slug}`, slug, nome },
});
const PROMOS = [
  promo('p1', 'Peeling de diamante', 'aurora', 'Studio Aurora'),
  promo('p2', 'Limpeza de pele profunda', 'bella', 'Bella Estética'),
  promo('p3', 'Massagem relaxante', 'lumi', 'Clínica Lumi'),
];

describe('meus agendamentos', () => {
  it('agrupa por dia: hoje no sobretítulo e os do mesmo dia numa lista só', async () => {
    abrir();
    expect(await screen.findByText(/^Hoje · /)).toBeInTheDocument();
    const listas = screen.getAllByRole('list');
    expect(listas).toHaveLength(2);
    expect(within(listas[1]).getAllByRole('listitem')).toHaveLength(2);
  });

  it('cada agendamento é um cartão, com espaço entre eles', async () => {
    abrir();
    await screen.findByText(/^Hoje · /);
    const lista = screen.getAllByRole('list')[1];
    expect(lista.className).toMatch(/\bgap-3\b/);
    expect(lista.className).not.toMatch(/\bdivide-y\b/);
    for (const item of within(lista).getAllByRole('listitem')) {
      expect(item.className).toMatch(/\brounded-2xl\b/);
      expect(item.className).toMatch(/\bshadow-card\b/);
    }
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

  it('card: horário no meio do lado esquerdo; clínica e profissional com os ícones ilustrados em 16px (24/12)', async () => {
    abrir();
    const item = (await screen.findByText('Drenagem · Sessão 3')).closest('li')!;
    const botao = item.querySelector('button')!;
    expect(botao).toHaveClass('items-stretch');
    const hora = botao.firstElementChild as HTMLElement;
    expect(hora).toHaveClass('justify-center');
    expect(hora).not.toHaveClass('pt-0.5');
    const icone = (texto: string) => within(item).getByText(texto).parentElement!.querySelector('[data-icone-sistema]')!;
    expect(icone('Bella').getAttribute('data-icone-sistema')).toBe('clinicas');
    expect(icone('Carla').getAttribute('data-icone-sistema')).toBe('profissional');
    expect(icone('Bella')).toHaveClass('h-4', 'w-4');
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

describe('promoções das clínicas da cliente', () => {
  it('sem promoção, a seção não aparece', async () => {
    abrir();
    await screen.findByText(/^Hoje · /);
    expect(screen.queryByText(/Promoç/)).toBeNull();
  });

  it('uma só: banner com a clínica e sem barra, pontos nem setas', async () => {
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue([PROMOS[0]]);
    abrir();
    expect(await screen.findByText('Promoção especial')).toBeInTheDocument();
    expect(screen.getByText('Studio Aurora')).toBeInTheDocument();
    expect(screen.queryByTestId('barra-promocoes')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Próxima' })).toBeNull();
  });

  it('várias clínicas: barra, pontos e contador embaixo; setas e pontos trocam o banner', async () => {
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue(PROMOS);
    const t = abrir();
    expect(await screen.findByText('Promoções especiais')).toBeInTheDocument();
    expect(screen.getByText('Peeling de diamante')).toBeInTheDocument();
    expect(screen.getByText('Studio Aurora')).toBeInTheDocument();
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
    expect(screen.getByTestId('barra-promocoes').style.width).toMatch(/^33\.3/);
    expect(screen.getAllByRole('button', { name: /^Promoção \d$/ })).toHaveLength(3);

    await t.user.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(screen.getByText('Limpeza de pele profunda')).toBeInTheDocument();
    expect(screen.getByText('Bella Estética')).toBeInTheDocument();
    expect(screen.getByText('2 de 3')).toBeInTheDocument();

    await t.user.click(screen.getByRole('button', { name: 'Promoção 3' }));
    expect(screen.getByText('Massagem relaxante')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Promoção 3' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('barra-promocoes').style.width).toBe('100%');

    await t.user.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
  });

  it('tocar no banner abre o serviço na clínica daquela promoção', async () => {
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue(PROMOS);
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: /Peeling de diamante/ }));
    expect(t.onde()).toBe('/c/aurora/servico-detalhes');
    expect(t.estado().service.id).toBe('s-p1');
  });

  it('arrastar para o lado passa o banner', async () => {
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue(PROMOS);
    abrir();
    const banner = await screen.findByRole('button', { name: /Peeling de diamante/ });
    fireEvent.touchStart(banner, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(banner, { changedTouches: [{ clientX: 120 }] });
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
    fireEvent.touchStart(banner, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(banner, { changedTouches: [{ clientX: 300 }] });
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
  });

  it('passa sozinho e pausa com o ponteiro em cima', async () => {
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue(PROMOS);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    abrir();
    await screen.findByText('1 de 3');
    act(() => vi.advanceTimersByTime(TEMPO_BANNER_MS));
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByRole('region', { name: 'Promoções especiais' }));
    act(() => vi.advanceTimersByTime(TEMPO_BANNER_MS * 3));
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
  });

  it('com "reduzir movimento" não passa sozinho', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as never,
    );
    vi.mocked(promotionsRepo.listParaCliente).mockResolvedValue(PROMOS);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    abrir();
    await screen.findByText('1 de 3');
    act(() => vi.advanceTimersByTime(TEMPO_BANNER_MS * 2));
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
  });
});

describe('selo do pagamento (registro do servidor)', () => {
  it('"Pago (online)" quando o online cobriu o total; "Pago (parcial - 30%)" no sinal', async () => {
    vi.spyOn(appointmentsRepo, 'getUpcoming').mockResolvedValue([
      { ...base, id: 'o1', dataHora: em(1, 10), status: 'confirmado', servicoNome: 'Peeling', pago: true, valorTotal: 200, valorPagoOnline: 200 },
      { ...base, id: 'o2', dataHora: em(2, 10), status: 'confirmado', servicoNome: 'Drenagem', pago: false, valorTotal: 200, valorPagoOnline: 60 },
      { ...base, id: 'o3', dataHora: em(3, 10), status: 'confirmado', servicoNome: 'Massagem', pago: true, valorTotal: 200, valorPagoOnline: 0 },
    ] as never);
    abrir();
    expect(await screen.findByText('Pago (online)')).toBeInTheDocument();
    expect(screen.getByText('Pago (parcial - 30%)')).toBeInTheDocument();
    expect(screen.getByText('Pago')).toBeInTheDocument();
  });
});

describe('confirmar presença (13.6)', () => {
  it('a cliente confirma pelo cartão; já confirmado mostra o selo e não o botão', async () => {
    vi.spyOn(appointmentsRepo, 'getUpcoming').mockResolvedValue([
      // Amanhã: só dá para confirmar o que ainda não passou, e hoje às 14h já pode ter passado.
      { ...PROXIMOS[0], dataHora: em(1, 14), presencaConfirmadaEm: null },
      { ...PROXIMOS[1], presencaConfirmadaEm: em(0, 8) },
    ] as never);
    const { confirmacaoRepo } = await import('@/repositories/confirmacao');
    const confirmar = vi.spyOn(confirmacaoRepo, 'confirmarPresenca').mockResolvedValue();
    const t = abrir();
    const botoes = await screen.findAllByRole('button', { name: /Confirmar presença/ });
    expect(botoes).toHaveLength(1);
    expect(screen.getByText('Presença confirmada')).toBeInTheDocument();
    await t.user.click(botoes[0]);
    expect(confirmar).toHaveBeenCalledWith('a1');
  });
});
