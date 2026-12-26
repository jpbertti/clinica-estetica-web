// Auditoria 12/2026, P-16: detalhe do relatório do admin.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const baixar = vi.hoisted(() => vi.fn());
vi.mock('@/utils/exportCsv', async (original) => ({ ...(await original<object>()), downloadCsv: baixar }));

import { useAuth } from '@/stores/auth';
import { reportsRepo, type AdminFinancialReport } from '@/repositories/reports';
import AdminDetalhesRelatorioPage from './AdminDetalhesRelatorioPage';

const abrir = (categoria: string, query = '') =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminDetalhesRelatorioPage />
    </QueryClientProvider>,
    { rota: '/admin/reports-admin/:category', caminho: `/admin/reports-admin/${categoria}${query}` },
  );

const financeiro = (receitaTotal: number): AdminFinancialReport => ({
  receitaTotal, receitaPorTipo: { servicos: receitaTotal, pacotes: 0, produtos: 0, outras: 0 }, estornos: 0, descontosTotais: 0, totalAtendimentos: 1500, ticketMedio: 100, receitaPeriodoAnterior: 0, crescimentoReceita: 0,
  receitaPorDia: [{ date: '2026-12-01', value: receitaTotal }], receitaPorServico: {}, receitaPorFormaPagamento: { pix: receitaTotal },
  receitaPorConvenio: {}, receitaPorProfissional: {}, receitaPorOrigem: { online: 0, presencial: receitaTotal },
  comissaoTotal: 0, comissaoPorProfissional: {},
});
const comissoes = [
  { profissional_id: 'p1', profissional: 'Ana', percentual: 40, qtd: 10, faturamento: 1000, comissao: 400, inicio: '2026-12-01', fim: '2026-12-31' },
  { profissional_id: 'p2', profissional: 'Bia', percentual: 30, qtd: 5, faturamento: 500, comissao: 150, inicio: '2026-12-01', fim: '2026-12-31' },
];

beforeEach(() => {
  sb.limpar();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  // Os gráficos medem a própria largura; o jsdom não tem isso.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  useAuth.setState({ clinicaAtivaId: 'cl1', userTipo: 'admin' });
});

describe('detalhe do relatório', () => {
  it('financeiro mostra o total que o banco somou, sem depender do número de linhas', async () => {
    sb.responder({
      'rpc:relatorio_financeiro_clinica': { data: { receita: 150000, atendimentos: 1500, por_dia: [], por_forma: { pix: 150000 }, por_origem: { online: 0, presencial: 150000 } } },
    });
    abrir('financeiro', '?periodo=mes_atual');
    expect((await screen.findAllByText(/150\.000,00/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('1500').length).toBeGreaterThan(0);
    expect(arg(sb.de('rpc:relatorio_financeiro_clinica')[0], 'rpc')).toMatchObject({ p_clinica: 'cl1' });
  });

  // T-34: pacotes, produtos e devoluções aparecem no mesmo relatório.
  it('financeiro separa o faturamento por tipo e mostra as devoluções à parte', async () => {
    vi.spyOn(reportsRepo, 'getAdminFinancial').mockResolvedValue({
      ...financeiro(1500), receitaPorTipo: { servicos: 500, pacotes: 900, produtos: 100, outras: 0 }, estornos: 80,
    });
    abrir('financeiro');
    expect((await screen.findAllByText('Pacotes')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Outras entradas')).toBeNull();
    expect(screen.getByText(/Devoluções no período: .*80,00/)).toBeInTheDocument();
  });

  it('trocar o período rápido: a resposta atrasada do período anterior não aparece', async () => {
    const respostas: ((r: AdminFinancialReport) => void)[] = [];
    vi.spyOn(reportsRepo, 'getAdminFinancial').mockImplementation(() => new Promise((ok) => respostas.push(ok)));
    const { user } = abrir('financeiro');
    await user.click(screen.getByRole('button', { name: /Mês atual/ }));
    await user.click(screen.getByText('Ano atual'));
    await waitFor(() => expect(respostas).toHaveLength(2));
    await act(async () => respostas[1](financeiro(9000)));
    expect((await screen.findAllByText(/9\.000,00/)).length).toBeGreaterThan(0);
    await act(async () => respostas[0](financeiro(700)));
    expect(screen.queryAllByText(/[^.\d]700,00/)).toHaveLength(0);
    expect(screen.getAllByText(/9\.000,00/).length).toBeGreaterThan(0);
  });

  it('comissões: o filtro por profissional vale na tela e no CSV', async () => {
    sb.responder({ 'rpc:relatorio_linhas_comissao': { data: comissoes } });
    const { user } = abrir('comissoes');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Filtrar por profissional' }), 'p2');
    await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    const linhas = baixar.mock.calls[0][2];
    expect(linhas).toHaveLength(1);
    expect(linhas[0].slice(0, 5)).toEqual(['Bia', 5, '500,00', '150,00', '30.0%']);
  });

  it('sem vendas no período, exportar avisa em vez de baixar um arquivo vazio', async () => {
    sb.responder({ 'rpc:relatorio_vendas_servicos': { data: [] } });
    const { user } = abrir('vendas_servicos');
    await user.click(await screen.findByRole('button', { name: 'Exportar CSV' }));
    expect(toast.error).toHaveBeenCalledWith('Sem dados para exportar.');
    expect(baixar).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).toBeNull();
  });

  it('erro ao carregar mostra o aviso e "Tentar de novo" busca outra vez', async () => {
    const busca = vi.spyOn(reportsRepo, 'getAdminFinancial').mockRejectedValueOnce(new Error('x')).mockResolvedValue(financeiro(321));
    const { user } = abrir('financeiro');
    expect(await screen.findByText('Erro ao carregar o relatório')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /tentar/i }));
    expect((await screen.findAllByText(/321,00/)).length).toBeGreaterThan(0);
    expect(busca).toHaveBeenCalledTimes(2);
  });

  it('categoria que não existe não quebra a tela', async () => {
    abrir('inventada');
    expect(await screen.findByText('Categoria não encontrada')).toBeInTheDocument();
  });
});
