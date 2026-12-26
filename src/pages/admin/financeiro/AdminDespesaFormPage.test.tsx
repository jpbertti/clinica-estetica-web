// Financeiro, PR A (item 11.1.1): lançar e editar despesa. Repetir todo mês
// vai para o banco, que cria as 12. Numa série, salvar e excluir perguntam se
// vale para "só esta" ou "esta e as próximas".
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import type { Despesa } from '@/features/financeiro/despesas';
import AdminDespesaFormPage from './AdminDespesaFormPage';

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => (c.alvo === 'rpc:criar_despesa' ? { data: 'nova' } : c.alvo.startsWith('rpc:') ? {} : c.alvo === 'contas' ? { data: noBanco } : undefined));
});

// A tela lê a despesa do banco ao abrir (T-21): a da lista só traz o id.
let noBanco: Record<string, unknown> | null = null;
const linha = (d: Despesa) => ({
  id: d.id, clinica_id: d.clinicaId, titulo: d.titulo, categoria: d.categoria, valor: d.valor, data_vencimento: d.vencimento,
  status_pagamento: d.status, data_pagamento: d.pagoEm, forma_pagamento: d.forma, fornecedor: d.fornecedor,
  descricao: d.observacao, serie_id: d.serieId, comprovante_path: d.comprovantePath, caixa_id: d.caixaId,
});

function abrir(despesa?: Despesa) {
  if (despesa) noBanco = linha(despesa);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminDespesaFormPage />
    </QueryClientProvider>,
    {
      caminho: despesa ? '/admin/financeiro/despesas/editar' : '/admin/financeiro/despesas/nova',
      state: despesa ? { despesa } : undefined,
    },
  );
}

const serie: Despesa = {
  id: 'd3',
  clinicaId: 'c1',
  titulo: 'Internet',
  categoria: 'outros',
  valor: 100,
  vencimento: '2027-03-31',
  status: 'pendente',
  pagoEm: null,
  forma: 'pix',
  fornecedor: null,
  observacao: null,
  serieId: 's1',
  comprovantePath: null,
  caixaId: null,
};

describe('nova despesa', () => {
  it('não salva sem título, valor e vencimento', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Salvar despesa' }));
    expect(await screen.findByText('Dê um nome à despesa.')).toBeInTheDocument();
    expect(screen.getByText('Informe um valor maior que zero.')).toBeInTheDocument();
    expect(sb.de('rpc:criar_despesa')).toHaveLength(0);
  });

  it('lança uma despesa que repete todo mês, quantas vezes a pessoa escolher', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome da despesa'), 'Aluguel');
    await t.user.selectOptions(screen.getByLabelText('Categoria'), 'aluguel');
    await t.user.type(screen.getByLabelText('Valor'), '250000');
    await t.user.clear(screen.getByLabelText('Vencimento'));
    await t.user.type(screen.getByLabelText('Vencimento'), '2027-01-10');
    await t.user.type(screen.getByLabelText(/Fornecedor/), 'Imobiliária Exemplo');
    await t.user.click(screen.getByRole('switch', { name: /Repetir todo mês/ }));
    const vezes = screen.getByLabelText('Quantas vezes');
    expect(vezes).toHaveValue(12);
    await t.user.clear(vezes);
    await t.user.type(vezes, '24');
    expect(screen.getByText('A última vence em dezembro de 2028.')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar despesa' }));
    await waitFor(() => expect(sb.de('rpc:criar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:criar_despesa')[0], 'rpc')).toMatchObject({
      p_clinica: 'c1',
      p_titulo: 'Aluguel',
      p_categoria: 'aluguel',
      p_valor: 2500,
      p_vencimento: '2027-01-10',
      p_fornecedor: 'Imobiliária Exemplo',
      p_vezes: 24,
    });
    expect(t.onde()).toBe('/admin/financeiro');
  });

  it('repetir: acima de 60 não entra e avisa ao digitar; menos de 2 avisa ao sair do campo', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome da despesa'), 'Equipamento');
    await t.user.type(screen.getByLabelText('Valor'), '15000');
    await t.user.click(screen.getByRole('switch', { name: /Repetir todo mês/ }));
    const vezes = screen.getByLabelText('Quantas vezes');
    await t.user.clear(vezes);
    await t.user.type(vezes, '71');
    // Ao digitar: não passa de 60 e avisa na hora.
    expect(vezes).toHaveValue(60);
    expect(screen.getByText('O máximo é 60 meses.')).toBeInTheDocument();
    // Menos de 2: avisa ao sair do campo e não salva.
    await t.user.clear(vezes);
    await t.user.type(vezes, '1');
    await t.user.tab();
    expect(await screen.findByText('Escolha de 2 a 60 meses.')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar despesa' }));
    expect(sb.de('rpc:criar_despesa')).toHaveLength(0);
  });

  it('sem repetir, lança uma vez só', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Nome da despesa'), 'Luvas');
    await t.user.type(screen.getByLabelText('Valor'), '8000');
    await t.user.click(screen.getByRole('button', { name: 'Salvar despesa' }));
    await waitFor(() => expect(sb.de('rpc:criar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:criar_despesa')[0], 'rpc')).toMatchObject({ p_vezes: 1 });
  });
});

describe('despesa de uma série', () => {
  it('salvar pergunta o alcance e manda "esta e as próximas"', async () => {
    const t = abrir(serie);
    const valor = await screen.findByLabelText('Valor');
    await t.user.clear(valor);
    await t.user.type(valor, '12000');
    await t.user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Esta e as próximas' }));
    await waitFor(() => expect(sb.de('rpc:atualizar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:atualizar_despesa')[0], 'rpc')).toMatchObject({ p_id: 'd3', p_valor: 120, p_escopo: 'proximas' });
  });

  it('abre com o que está no banco e, ao salvar, troca só o que mudou aqui (T-21)', async () => {
    const t = abrir(serie);
    noBanco = { ...linha(serie), valor: 180, serie_id: null };
    expect(await screen.findByLabelText('Valor')).toHaveValue('180,00');
    // Enquanto a tela estava aberta, outra pessoa mudou o fornecedor.
    noBanco = { ...noBanco, fornecedor: 'Net Nova' };
    await t.user.type(screen.getByLabelText('Nome da despesa'), ' fibra');
    await t.user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(sb.de('rpc:atualizar_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:atualizar_despesa')[0], 'rpc')).toMatchObject({
      p_titulo: 'Internet fibra', p_valor: 180, p_fornecedor: 'Net Nova',
    });
  });

  it('excluir pergunta o alcance e manda "só esta"', async () => {
    const t = abrir(serie);
    await t.user.click(await screen.findByRole('button', { name: 'Excluir despesa' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Só esta' }));
    await waitFor(() => expect(sb.de('rpc:excluir_despesa')).toHaveLength(1));
    expect(arg(sb.de('rpc:excluir_despesa')[0], 'rpc')).toEqual({ p_id: 'd3', p_escopo: 'esta' });
  });

  it('despesa paga mostra o pagamento e deixa desfazer', async () => {
    const t = abrir({ ...serie, status: 'pago', pagoEm: '2027-03-30T15:00:00Z', forma: 'pix' });
    const desfazer = await screen.findByRole('button', { name: 'Desfazer pagamento' });
    expect(screen.queryByRole('button', { name: 'Excluir despesa' })).not.toBeInTheDocument();
    await t.user.click(desfazer);
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(sb.de('rpc:desfazer_pagamento_despesa')).toHaveLength(1));
  });
});
