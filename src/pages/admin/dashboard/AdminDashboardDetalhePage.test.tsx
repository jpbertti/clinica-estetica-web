// 6.11: detalhe do número do Painel (faturamento, atendimentos).
// - Nome em cada linha (cliente, produto) em Playfair verde; valor em tinta.
// - No cartão escuro do faturamento, a parte dos produtos se chama só "Produtos".
// - Selos nas cores de Meus agendamentos: confirmado verde, concluído azul.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const repo = vi.hoisted(() => ({ listAgendamentos: vi.fn(), listEntradas: vi.fn(), listAvaliacoes: vi.fn() }));
vi.mock('@/repositories/dashboard', () => ({ dashboardRepo: repo }));
const sat = vi.hoisted(() => ({ resumo: vi.fn(), paraRetornar: vi.fn(), resolver: vi.fn(), linkGoogle: vi.fn() }));
vi.mock('@/repositories/satisfacao', () => ({ satisfacaoRepo: sat }));

import { useAuth } from '@/stores/auth';
import AdminDashboardDetalhePage from './AdminDashboardDetalhePage';

const abrir = (metric: string) =>
  abrirTela(
    <QueryClientProvider client={new QueryClient()}>
      <AdminDashboardDetalhePage />
    </QueryClientProvider>,
    { caminho: `/admin/dashboard/detalhes/${metric}`, rota: '/admin/dashboard/detalhes/:metric' },
  );

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ clinicaAtivaId: 'c1' } as never);
});

describe('detalhe do painel', () => {
  it('faturamento: cliente e produto em Playfair verde, valor em tinta', async () => {
    repo.listEntradas.mockResolvedValue([
      { id: 'a1', tipo: 'servicos', titulo: 'Atendimento: Peeling químico', cliente: { nome_completo: 'Maria Lima' }, data_pagamento: '2026-12-03T15:00:00Z', valor: 300 },
      { id: 'p1', tipo: 'pacotes', titulo: 'Pacote: 5 sessões', cliente: { nome_completo: 'Carla Dias' }, data_pagamento: '2026-12-04T15:00:00Z', valor: 900 },
      { id: 'e1', tipo: 'estornos', titulo: 'Reembolso: Limpeza', cliente: { nome_completo: 'Bia Souza' }, data_pagamento: '2026-12-04T15:00:00Z', valor: 80 },
      { id: 'v1', tipo: 'produtos', titulo: 'Venda: Sérum vitamina C', cliente: { nome_completo: 'Joana Reis' }, data_pagamento: '2026-12-04T15:00:00Z', valor: 129.9 },
    ]);
    abrir('fat_total');
    expect(await screen.findByText('Maria Lima')).toHaveClass('font-display', 'font-bold', 'text-primary');
    expect(screen.getByText('Sérum vitamina C')).toHaveClass('font-display', 'text-primary');
    const linha = screen.getByText('Maria Lima').closest('li') as HTMLElement;
    expect(within(linha).getByText(/300,00/)).toHaveClass('num', 'text-ink');
    expect(screen.getByText('Produtos')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Produtos vendidos' })).toBeInTheDocument();
    expect(screen.getByText('Peeling químico')).toBeInTheDocument();
    // T-34: pacotes entram no total; devoluções aparecem, sem descontar.
    expect(screen.getByRole('heading', { name: 'Pacotes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Estornos' })).toBeInTheDocument();
    expect(screen.getByText(/1\.329,90/)).toBeInTheDocument();
  });

  it('faturamento de pacotes lista só os pacotes', async () => {
    repo.listEntradas.mockResolvedValue([
      { id: 'p1', tipo: 'pacotes', titulo: 'Pacote: 5 sessões', cliente: { nome_completo: 'Carla Dias' }, valor: 900 },
      { id: 'a1', tipo: 'servicos', titulo: 'Atendimento: Peeling', cliente: { nome_completo: 'Maria Lima' }, valor: 300 },
    ]);
    abrir('fat_pacotes');
    expect(await screen.findByText('Carla Dias')).toBeInTheDocument();
    expect(screen.getByText('5 sessões')).toBeInTheDocument();
    expect(screen.queryByText('Maria Lima')).toBeNull();
  });

  it('atendimentos: confirmado em verde, concluído em azul', async () => {
    repo.listAgendamentos.mockResolvedValue([
      { id: 'a1', cliente: { nome_completo: 'Maria Lima' }, data_hora: '2026-12-03T15:00:00Z', status: 'confirmado' },
      { id: 'a2', cliente: { nome_completo: 'Joana Reis' }, data_hora: '2026-12-02T15:00:00Z', status: 'concluido' },
    ]);
    abrir('atendimentos');
    expect(await screen.findByText('Confirmado')).toHaveClass('text-status-success');
    expect(screen.getByText('Concluído')).toHaveClass('text-status-info');
  });

  it('atendimentos: "Valor somado" não conta cancelados nem faltas', async () => {
    repo.listAgendamentos.mockResolvedValue([
      { id: 'a1', cliente: { nome_completo: 'Maria Lima' }, data_hora: '2026-12-03T15:00:00Z', status: 'concluido', valor_total: 200 },
      { id: 'a2', cliente: { nome_completo: 'Joana Reis' }, data_hora: '2026-12-03T16:00:00Z', status: 'confirmado', valor_total: 100 },
      { id: 'a3', cliente: { nome_completo: 'Carla Dias' }, data_hora: '2026-12-03T17:00:00Z', status: 'cancelado', valor_total: 500 },
      { id: 'a4', cliente: { nome_completo: 'Bia Souza' }, data_hora: '2026-12-03T18:00:00Z', status: 'ausente', valor_total: 300 },
      { id: 'a5', cliente: { nome_completo: 'Lia Melo' }, data_hora: '2026-12-03T19:00:00Z', status: 'no_show', valor_total: 50 },
    ]);
    abrir('atendimentos');
    const rotulo = await screen.findByText('Valor somado');
    expect(rotulo.parentElement).toHaveTextContent(/300,00/);
    expect(rotulo.parentElement).not.toHaveTextContent(/1\.150,00/);
  });

  // 12.5: o cartão "Avaliações" virou "Satisfação".
  it('satisfação: índice, média, distribuição das notas e índice por profissional', async () => {
    const av = (id: string, nome: string, nota: number) => ({
      id, nota, comentario: null, criado_em: '2026-12-03T15:00:00Z',
      cliente: { nome_completo: nome }, agendamentos: { servicos: { nome: 'Peeling químico' } },
    });
    repo.listAvaliacoes.mockResolvedValue([
      av('v1', 'Maria Lima', 5), av('v2', 'Joana Reis', 5), av('v3', 'Carla Dias', 4), av('v4', 'Bia Souza', 2),
    ]);
    sat.resumo.mockResolvedValue([
      { profissionalId: 'p1', profissionalNome: 'Júlia Lima', total: 3, media: 4, notas: [0, 1, 0, 0, 2], indice: 33 },
      { profissionalId: 'p2', profissionalNome: 'Ana Souza', total: 1, media: 4, notas: [0, 0, 0, 1, 0], indice: 0 },
    ]);
    sat.paraRetornar.mockResolvedValue([]);
    abrir('avaliacoes');
    expect(await screen.findByRole('heading', { level: 1, name: 'Satisfação' })).toBeInTheDocument();
    expect(await screen.findByText(/^Índice de satisfação/)).toBeInTheDocument();
    expect(screen.getByText('+25')).toBeInTheDocument();
    expect(screen.getByText('Média').parentElement).toHaveTextContent('4,0');

    const dist = screen.getByRole('heading', { name: 'Notas de 1 a 5' }).closest('section') as HTMLElement;
    expect(within(dist).getByText('5 estrelas').closest('li')).toHaveTextContent('2 · 50%');
    expect(within(dist).getByText('2 estrelas').closest('li')).toHaveTextContent('1 · 25%');

    const porProf = (await screen.findByRole('heading', { name: 'Por profissional' })).closest('section') as HTMLElement;
    const julia = within(porProf).getByText('Júlia Lima').closest('li') as HTMLElement;
    expect(julia).toHaveTextContent('+33');
    expect(julia).toHaveTextContent('3 avaliações');
    expect(within(porProf).getByText('Ana Souza').closest('li')).toHaveTextContent('1 avaliação');
    // A lista de sempre continua embaixo.
    expect(screen.getByText('Bia Souza')).toBeInTheDocument();
  });

  it('satisfação sem avaliações no período: "Para retornar" continua aparecendo', async () => {
    repo.listAvaliacoes.mockResolvedValue([]);
    sat.resumo.mockResolvedValue([]);
    sat.paraRetornar.mockResolvedValue([
      {
        avaliacaoId: 'av-1', agendamentoId: 'ag-1', clienteId: 'cli-1', clienteNome: 'Carla Dias',
        clienteTelefone: null, profissionalNome: 'Júlia Lima', servicoNome: 'Limpeza de pele',
        dataAtendimento: '2026-12-18T13:00:00Z', nota: 1, comentario: null, criadoEm: '2026-12-19T13:00:00Z',
      },
    ]);
    abrir('avaliacoes');
    expect(await screen.findByRole('heading', { name: 'Para retornar' })).toBeInTheDocument();
    expect(screen.getByText('Carla Dias')).toBeInTheDocument();
  });
});
