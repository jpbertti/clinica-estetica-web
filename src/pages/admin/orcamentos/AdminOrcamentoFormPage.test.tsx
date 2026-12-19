// Montar e editar o orçamento (11.2): sem o recurso no plano mostra o cadeado,
// não salva sem cliente e sem item, só edita rascunho e, ao salvar, manda os
// itens e volta para o orçamento.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const recurso = vi.hoisted(() => ({ enabled: true, loading: false }));
vi.mock('@/features/flags/useFeature', () => ({ useFeature: () => recurso }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminOrcamentoFormPage from './AdminOrcamentoFormPage';

type Linha = Record<string, unknown>;
const hoje = hojeLocal();
let orc: Linha | null;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  recurso.enabled = true;
  orc = {
    id: 'o1',
    clinica_id: 'c1',
    cliente_id: 'cli1',
    profissional_id: 'p1',
    status: 'rascunho',
    validade: somarDias(hoje, 10),
    subtotal: 300,
    desconto_tipo: null,
    desconto_valor: 0,
    total: 300,
    sinal_percentual: null,
    observacoes: 'Plano para manchas.',
    nota_interna: null,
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
    cliente: { nome_completo: 'Ana Souza', telefone: null, email: null },
    profissional: { nome_completo: 'Bia Lima' },
    itens: [
      {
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
      },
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
    if (c.alvo === 'rpc:salvar_orcamento') return { data: 'o1' };
    if (c.alvo.startsWith('rpc:')) return {};
    if (c.alvo === 'produtos')
      return { data: [{ id: 'pr1', nome: 'Protetor solar FPS 50', preco_venda: 89.9, estoque_atual: 5, ativo: true }] };
    return { data: [] };
  });
});

function abrir(caminho: string, rota: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminOrcamentoFormPage />
    </QueryClientProvider>,
    { caminho, rota },
  );
}
const editar = () => abrir('/admin/orcamentos/o1/editar', '/admin/orcamentos/:id/editar');
const novo = () => abrir('/admin/orcamentos/novo', '/admin/orcamentos/novo');

describe('montar o orçamento', () => {
  it('sem o recurso no plano mostra o cadeado e não monta', async () => {
    recurso.enabled = false;
    novo();
    expect(await screen.findByRole('heading', { name: 'Novo orçamento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar rascunho' })).not.toBeInTheDocument();
  });

  it('novo sem cliente e sem item: avisa e não salva', async () => {
    const t = novo();
    await t.user.click(await screen.findByRole('button', { name: 'Salvar rascunho' }));
    expect(toast.error).toHaveBeenCalledWith('Confira os campos marcados.');
    expect(sb.de('rpc:salvar_orcamento')).toHaveLength(0);
  });

  it('edita o rascunho e salva com os itens e o responsável', async () => {
    const t = editar();
    expect(await screen.findByDisplayValue('Plano para manchas.')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(sb.de('rpc:salvar_orcamento')).toHaveLength(1));
    const p = arg(sb.de('rpc:salvar_orcamento')[0], 'rpc');
    expect(p).toMatchObject({ p_id: 'o1', p_clinica: 'c1', p_cliente: 'cli1', p_profissional: 'p1', p_observacoes: 'Plano para manchas.' });
    expect(p.p_itens).toEqual([{ tipo: 'servico', id: 's1', quantidade: 3, valor_unitario: 100 }]);
    await waitFor(() => expect(t.onde()).toBe('/admin/orcamentos/o1'));
  });

  it('orçamento já enviado não abre para editar', async () => {
    orc = { ...orc, status: 'enviado' };
    editar();
    expect(await screen.findByText('Este orçamento já foi enviado e não muda mais. Use Duplicar para fazer outro.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar rascunho' })).not.toBeInTheDocument();
  });

  it('dois botões: procedimentos (serviços e pacotes) e produtos (só produtos)', async () => {
    const t = editar();
    expect(await screen.findByRole('heading', { name: 'Procedimentos' })).toBeInTheDocument();

    await t.user.click(screen.getByRole('button', { name: 'Adicionar procedimentos' }));
    let dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByRole('tab', { name: 'Serviço' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('tab', { name: 'Pacote' })).toBeInTheDocument();
    expect(within(dialogo).queryByRole('tab', { name: 'Produto' })).not.toBeInTheDocument();
    await t.user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await t.user.click(screen.getByRole('button', { name: 'Adicionar produtos' }));
    dialogo = await screen.findByRole('dialog', { name: 'Adicionar produtos' });
    expect(within(dialogo).queryByRole('tab')).not.toBeInTheDocument();
    await t.user.click(await within(dialogo).findByRole('button', { name: /Protetor solar FPS 50/ }));
    expect(await screen.findByRole('heading', { name: 'Procedimentos e produtos' })).toBeInTheDocument();
  });
});
