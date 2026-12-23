// O insumo (11.4): lotes com validade e o "sem lote" em falta, entrada que
// cobre a falta primeiro, ajuste que não passa do saldo do lote, excluir só a
// entrada ainda não usada e o histórico dos movimentos.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { chamou, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminInsumoPage from './AdminInsumoPage';

const hoje = hojeLocal();
const lote = (p: Record<string, unknown>) => ({
  id: 'l1',
  insumo_id: 'i1',
  lote: 'AB123',
  validade: somarDias(hoje, 90),
  quantidade_inicial: 100,
  saldo: 60,
  custo_unitario: 12,
  fornecedor: 'Distribuidora Exemplo',
  sem_lote: false,
  criado_em: `${somarDias(hoje, -10)}T12:00:00Z`,
  ...p,
});

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true, isAdmin: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'insumos') {
      return {
        data: {
          id: 'i1', clinica_id: 'c1', nome: 'Toxina botulínica', unidade: 'U', embalagem: 'frasco',
          conteudo_embalagem: 100, estoque_minimo: 50, ativo: true,
        },
      };
    }
    if (c.alvo === 'rpc:insumos_da_clinica') {
      return {
        data: [{
          id: 'i1', nome: 'Toxina botulínica', unidade: 'U', embalagem: 'frasco', conteudo_embalagem: 100, estoque_minimo: 50,
          ativo: true, saldo: 140, custo_atual: 12, proxima_validade: somarDias(hoje, 20), lotes_vencendo: 1, lotes_vencidos: 0, baixo: false,
        }],
      };
    }
    if (c.alvo === 'insumo_lotes') {
      return {
        data: [
          lote({}),
          lote({ id: 'l2', lote: 'CD456', validade: somarDias(hoje, 20), quantidade_inicial: 100, saldo: 100, criado_em: `${hoje}T12:00:00Z` }),
          lote({ id: 'l0', lote: null, validade: null, saldo: -20, custo_unitario: 0, fornecedor: null, sem_lote: true }),
          lote({ id: 'l9', lote: 'VELHO', saldo: 0, criado_em: `${somarDias(hoje, -60)}T12:00:00Z` }),
        ],
      };
    }
    if (c.alvo === 'insumo_movimentos') {
      return {
        data: [
          {
            id: 'm2', tipo: 'baixa', quantidade: -40, custo_unitario: 12, motivo: null, observacao: null,
            criado_em: `${somarDias(hoje, -1)}T15:00:00Z`, lote_id: 'l1', agendamento_id: 'a1',
            lote: { lote: 'AB123', sem_lote: false },
            agendamento: { data_hora: `${somarDias(hoje, -1)}T14:00:00Z`, servico: { nome: 'Toxina na testa' } },
            criador: null,
          },
          {
            id: 'm1', tipo: 'entrada', quantidade: 100, custo_unitario: 12, motivo: null, observacao: null,
            criado_em: `${somarDias(hoje, -10)}T12:00:00Z`, lote_id: 'l1', agendamento_id: null,
            lote: { lote: 'AB123', sem_lote: false }, agendamento: null, criador: { nome_completo: 'Admin Exemplo' },
          },
        ],
      };
    }
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminInsumoPage />
    </QueryClientProvider>,
    { caminho: '/admin/insumos/i1', rota: '/admin/insumos/:id' },
  );
}

const secaoLotes = () => screen.getByRole('heading', { name: 'Lotes' }).parentElement as HTMLElement;
const linhaLote = (nome: string) => within(secaoLotes()).getByText(nome).closest('li') as HTMLElement;

describe('o insumo', () => {
  it('lotes com saldo: o "sem lote" em falta primeiro, depois pela validade; esgotados escondidos', async () => {
    const t = abrir();
    expect(await screen.findByRole('heading', { name: 'Toxina botulínica' })).toBeInTheDocument();
    expect(await within(secaoLotes()).findByText('Lote AB123')).toBeInTheDocument();
    const nomes = within(secaoLotes()).getAllByText(/^(Sem lote|Lote [A-Z0-9]+)/).map((e) => e.firstChild?.textContent);
    expect(nomes.slice(0, 3)).toEqual(['Sem lote', 'Lote CD456', 'Lote AB123']);
    expect(within(linhaLote('Sem lote')).getByText('Em falta')).toBeInTheDocument();
    expect(within(linhaLote('Lote CD456')).getByText('Lote vencendo')).toBeInTheDocument();
    expect(within(secaoLotes()).queryByText('Lote VELHO')).toBeNull();
    await t.user.click(screen.getByRole('button', { name: 'Ver lotes esgotados (1)' }));
    expect(within(secaoLotes()).getByText('Lote VELHO')).toBeInTheDocument();
  });

  it('excluir entrada só no lote ainda não usado; excluir insumo some com movimentos', async () => {
    abrir();
    await screen.findByText('Lote CD456');
    expect(within(linhaLote('Lote AB123')).queryByRole('button', { name: 'Excluir entrada' })).toBeNull();
    expect(within(linhaLote('Lote CD456')).getByRole('button', { name: 'Excluir entrada' })).toBeInTheDocument();
    expect(within(linhaLote('Sem lote')).queryByRole('button', { name: 'Excluir entrada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Excluir insumo' })).toBeNull();
  });

  it('histórico: baixa do atendimento com o serviço e entrada com quem lançou', async () => {
    abrir();
    expect(await screen.findByText('Usado no atendimento')).toBeInTheDocument();
    expect(screen.getByText(/Toxina na testa em/)).toBeInTheDocument();
    expect(screen.getByText('-40 U')).toBeInTheDocument();
    expect(screen.getByText('+100 U')).toBeInTheDocument();
    expect(screen.getByText(/Admin Exemplo/)).toBeInTheDocument();
  });

  it('registrar entrada: prévia do custo por unidade, aviso da falta e os campos para o banco', async () => {
    const t = abrir();
    await screen.findByText('Lote CD456');
    await t.user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.clear(within(dialogo).getByLabelText('Quantas embalagens (frasco)'));
    await t.user.type(within(dialogo).getByLabelText('Quantas embalagens (frasco)'), '2');
    await t.user.type(within(dialogo).getByLabelText('Valor total pago'), '240000');
    await t.user.type(within(dialogo).getByLabelText(/Número do lote/), 'EF789');
    expect(within(dialogo).getByText(/Entram 200 U, a R\$\s12,00 por U/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/Faltam 20 U/)).toBeInTheDocument();

    await t.user.click(within(dialogo).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entrada registrada'));
    const rpc = sb.de('rpc:registrar_entrada_insumo')[0];
    expect(chamou(rpc, 'rpc', { p_insumo: 'i1', p_embalagens: 2, p_valor_total: 2400, p_lote: 'EF789' })).toBe(true);
  });

  it('lançar no financeiro: pede valor maior que zero e manda o vencimento', async () => {
    const t = abrir();
    await screen.findByText('Lote CD456');
    await t.user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.click(within(dialogo).getByRole('checkbox', { name: /Lançar no financeiro/ }));
    await t.user.click(within(dialogo).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialogo).findByText(/o valor precisa ser maior que zero/)).toBeInTheDocument();
    expect(sb.de('rpc:registrar_entrada_insumo')).toHaveLength(0);

    await t.user.type(within(dialogo).getByLabelText('Valor total pago'), '120000');
    fireEvent.change(within(dialogo).getByLabelText('Vencimento da conta'), { target: { value: somarDias(hoje, 15) } });
    await t.user.click(within(dialogo).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entrada registrada'));
    expect(
      chamou(sb.de('rpc:registrar_entrada_insumo')[0], 'rpc', {
        p_insumo: 'i1', p_embalagens: 1, p_valor_total: 1200, p_lancar_financeiro: true, p_vencimento: somarDias(hoje, 15),
      }),
    ).toBe(true);
  });

  it('sem a permissão Financeiro, a entrada não oferece lançar', async () => {
    useAuth.setState({ hasPermissao: (k: string) => k === 'estoque' } as never);
    const t = abrir();
    await screen.findByText('Lote CD456');
    await t.user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).queryByRole('checkbox', { name: /Lançar no financeiro/ })).toBeNull();
  });

  it('ajuste: saída acima do saldo do lote não vai; dentro do saldo vai negativa', async () => {
    const t = abrir();
    await screen.findByText('Lote CD456');
    await t.user.click(within(linhaLote('Lote AB123')).getByRole('button', { name: 'Ajustar' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.type(within(dialogo).getByLabelText('Quantidade'), '61');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Salvar ajuste' }));
    expect(await within(dialogo).findByText('É mais do que o saldo do lote.')).toBeInTheDocument();
    expect(sb.de('rpc:ajustar_estoque_insumo')).toHaveLength(0);

    await t.user.clear(within(dialogo).getByLabelText('Quantidade'));
    await t.user.type(within(dialogo).getByLabelText('Quantidade'), '5');
    await t.user.selectOptions(within(dialogo).getByLabelText('Motivo'), 'contagem');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Salvar ajuste' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ajuste salvo'));
    expect(chamou(sb.de('rpc:ajustar_estoque_insumo')[0], 'rpc', { p_lote: 'l1', p_quantidade: -5, p_motivo: 'contagem' })).toBe(true);
  });
});
