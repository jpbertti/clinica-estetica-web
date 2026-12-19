// O orçamento na clínica (11.2): as ações de cada fase (enviar, duplicar,
// cancelar) e a entrega do produto do orçamento aprovado, que lança a venda no
// caixa pelo valor do orçamento.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminOrcamentoPage from './AdminOrcamentoPage';

type Linha = Record<string, unknown>;
const hoje = hojeLocal();
let orc: Linha;

const item = (p: Linha): Linha => ({
  id: 'i1',
  ordem: 1,
  tipo: 'servico',
  servico_id: 's1',
  pacote_id: null,
  produto_id: null,
  nome: 'Peeling',
  quantidade: 3,
  valor_unitario: 100,
  valor_bruto: 300,
  valor_final: 300,
  servicos: [{ servico_id: 's1', nome: 'Peeling', sessoes: 3 }],
  entregue_em: null,
  venda_id: null,
  ...p,
});

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  orc = {
    id: 'o1',
    clinica_id: 'c1',
    cliente_id: 'cli1',
    profissional_id: 'p1',
    status: 'rascunho',
    validade: somarDias(hoje, 10),
    subtotal: 400,
    desconto_tipo: null,
    desconto_valor: 0,
    total: 400,
    sinal_percentual: null,
    observacoes: null,
    nota_interna: 'Cliente prefere manhã',
    token: '11111111-2222-3333-4444-555555555555',
    enviado_em: null,
    respondido_em: null,
    criado_em: `${hoje}T12:00:00Z`,
    aceite_nome: null,
    pagamento_escolha: null,
    recusa_motivo: null,
    pacote_contratado_id: null,
    cancelado_em: null,
    origem_id: null,
    cliente: { nome_completo: 'Ana Souza', telefone: '11999990000', email: null },
    profissional: { nome_completo: 'Bia Lima' },
    itens: [
      item({}),
      item({ id: 'i2', ordem: 2, tipo: 'produto', servico_id: null, produto_id: 'pr1', nome: 'Protetor solar', quantidade: 2, valor_unitario: 50, valor_bruto: 100, valor_final: 100, servicos: [] }),
    ],
  };
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'orcamentos') return { data: orc };
    if (c.alvo === 'rpc:enviar_orcamento') return { data: orc.token };
    if (c.alvo === 'rpc:duplicar_orcamento') return { data: 'o2' };
    if (c.alvo.startsWith('rpc:')) return {};
    return undefined;
  });
});

function abrir(caminho = '/admin/orcamentos/o1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminOrcamentoPage />
    </QueryClientProvider>,
    { caminho, rota: '/:area/orcamentos/:id' },
  );
}

describe('orçamento na clínica', () => {
  it('rascunho: mostra itens e a nota interna, e envia para a cliente', async () => {
    const t = abrir();
    expect(await screen.findByRole('heading', { name: 'Orçamento de Ana Souza' })).toBeInTheDocument();
    expect(screen.getByText('Cliente prefere manhã')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Enviar para a cliente' }));
    await waitFor(() => expect(sb.de('rpc:enviar_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:enviar_orcamento')[0], 'rpc')).toEqual({ p_id: 'o1' });
    expect(toast.success).toHaveBeenCalledWith('Orçamento enviado. A cliente recebeu o aviso no app e por e-mail.');
  });

  it('enviado: não edita, copia o link e cancela com confirmação', async () => {
    orc = { ...orc, status: 'enviado', enviado_em: `${hoje}T12:00:00Z` };
    const t = abrir();
    expect(await screen.findByRole('button', { name: 'Enviar de novo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();

    await t.user.click(screen.getByRole('button', { name: 'Cancelar orçamento' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Cancelar orçamento' }));
    await waitFor(() => expect(sb.de('rpc:cancelar_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:cancelar_orcamento')[0], 'rpc')).toEqual({ p_id: 'o1' });
  });

  it('duplicar abre o rascunho novo para editar', async () => {
    orc = { ...orc, status: 'recusado', respondido_em: `${hoje}T13:00:00Z`, recusa_motivo: 'Achei caro' };
    const t = abrir();
    expect(await screen.findByText(/Achei caro/)).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Duplicar' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Duplicar' }));
    await waitFor(() => expect(t.onde()).toBe('/admin/orcamentos/o2/editar'));
  });

  it('aprovado: entrega o produto pelo caixa com a forma de pagamento', async () => {
    orc = { ...orc, status: 'aprovado', respondido_em: `${hoje}T13:00:00Z`, aceite_nome: 'Ana Souza' };
    const t = abrir();
    expect(await screen.findByText('A entregar')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Entregar' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.selectOptions(within(dialogo).getByLabelText('Forma de pagamento'), 'pix');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Entregar e lançar no caixa' }));
    await waitFor(() => expect(sb.de('rpc:entregar_produto_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:entregar_produto_orcamento')[0], 'rpc')).toEqual({ p_item: 'i2', p_forma: 'pix', p_parcelas: 1 });
    expect(toast.success).toHaveBeenCalledWith('Produto entregue e lançado no caixa.');
  });

  it('produto todo pago online: entrega sem forma nem caixa', async () => {
    orc = { ...orc, status: 'aprovado', itens: [item({ id: 'i2', tipo: 'produto', servico_id: null, produto_id: 'pr1', nome: 'Protetor solar', servicos: [], valor_final: 100, valor_pago_online: 100 })] };
    const t = abrir();
    expect(await screen.findByRole('heading', { name: 'Produtos' })).toBeInTheDocument();
    expect(screen.getByText('Pago (online)')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Entregar' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/já foi pago online/)).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText('Forma de pagamento')).not.toBeInTheDocument();
    await t.user.click(within(dialogo).getByRole('button', { name: 'Entregar' }));
    await waitFor(() => expect(sb.de('rpc:entregar_produto_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:entregar_produto_orcamento')[0], 'rpc')).toEqual({ p_item: 'i2', p_forma: null, p_parcelas: 1 });
  });

  it('produto pago em parte online: mostra o que falta e pede a forma do restante', async () => {
    orc = { ...orc, status: 'aprovado', itens: [item({ id: 'i2', tipo: 'produto', servico_id: null, produto_id: 'pr1', nome: 'Protetor solar', servicos: [], valor_final: 100, valor_pago_online: 40 })] };
    const t = abrir();
    expect(await screen.findByText('Pago online: R$ 40,00')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Entregar' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Falta receber R$ 60,00, que entra no caixa aberto.')).toBeInTheDocument();
    await t.user.selectOptions(within(dialogo).getByLabelText('Forma de pagamento'), 'dinheiro');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Entregar e lançar no caixa' }));
    await waitFor(() => expect(sb.de('rpc:entregar_produto_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:entregar_produto_orcamento')[0], 'rpc')).toEqual({ p_item: 'i2', p_forma: 'dinheiro', p_parcelas: 1 });
  });

  it('título da lista pelo que há: procedimentos e produtos', async () => {
    abrir();
    expect(await screen.findByRole('heading', { name: 'Procedimentos e produtos' })).toBeInTheDocument();
  });

  it('produto já entregue mostra a data e não oferece Entregar', async () => {
    orc = {
      ...orc,
      status: 'aprovado',
      itens: [item({ id: 'i2', tipo: 'produto', servico_id: null, produto_id: 'pr1', nome: 'Protetor solar', servicos: [], entregue_em: `${hoje}T14:00:00Z` })],
    };
    abrir();
    expect(await screen.findByText(/^Entregue em /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entregar' })).not.toBeInTheDocument();
  });

  it('erro na entrega aparece no aviso', async () => {
    orc = { ...orc, status: 'aprovado' };
    sb.responder((c) => {
      if (c.alvo === 'orcamentos') return { data: orc };
      if (c.alvo === 'rpc:entregar_produto_orcamento') return { error: { message: 'Abra o caixa antes de entregar o produto.' } };
      return undefined;
    });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Entregar' }));
    await t.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Entregar e lançar no caixa' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Abra o caixa antes de entregar o produto.'));
  });

  it('orçamento que não existe', async () => {
    orc = null as never;
    abrir();
    expect(await screen.findByText('Orçamento não encontrado.')).toBeInTheDocument();
  });
});
