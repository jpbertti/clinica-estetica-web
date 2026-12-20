// O link de pagamento na clínica (14.3): copiar e cancelar o aberto (o
// cancelamento limpa a cobrança no Asaas), entregar o produto do link pago e
// o aviso do valor a devolver.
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
import AdminLinkPagamentoPage from './AdminLinkPagamentoPage';

const hoje = hojeLocal();
let link: Record<string, unknown> | null;

const item = (p: Record<string, unknown>) => ({
  id: 'i1',
  ordem: 1,
  tipo: 'livre',
  agendamento_id: null,
  produto_id: null,
  nome: 'Taxa de avaliação',
  quantidade: 1,
  valor_unitario: 30,
  valor_total: 30,
  valor_pago: 0,
  entregue_em: null,
  ...p,
});

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  link = {
    id: 'l1',
    clinica_id: 'c1',
    cliente_id: 'cli1',
    nome: 'Ana Souza',
    telefone: '11999990000',
    profissional_id: 'p1',
    criado_por: 'adm1',
    status: 'aberta',
    aceita_pix: true,
    aceita_cartao: true,
    parcelas_max: 3,
    validade: somarDias(hoje, 4),
    total: 190,
    observacoes: 'Obrigada!',
    token: '11111111-2222-3333-4444-555555555555',
    criado_em: `${hoje}T12:00:00Z`,
    pago_em: null,
    cancelado_em: null,
    profissional: { nome_completo: 'Bia Lima' },
    criador: { nome_completo: 'Admin Exemplo' },
    transacao: null,
    itens: [item({}), item({ id: 'i2', ordem: 2, tipo: 'produto', produto_id: 'pr1', nome: 'Protetor solar', quantidade: 2, valor_unitario: 80, valor_total: 160 })],
  };
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'cobrancas_avulsas') return { data: link };
    if (c.alvo === 'fn:pagar-cobranca') return { data: { ok: true, canceladas: 0 } };
    if (c.alvo.startsWith('rpc:')) return {};
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminLinkPagamentoPage />
    </QueryClientProvider>,
    { caminho: '/admin/links-pagamento/l1', rota: '/:area/links-pagamento/:id' },
  );
}

describe('link de pagamento na clínica', () => {
  it('aberto: mostra itens e formas, copia o link', async () => {
    const t = abrir();
    const escrever = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    expect(await screen.findByRole('heading', { name: 'Link de Ana Souza' })).toBeInTheDocument();
    expect(screen.getByText('Pix · Cartão até 3x')).toBeInTheDocument();
    expect(screen.getByText('Protetor solar')).toBeInTheDocument();
    expect(screen.getByTestId('total')).toHaveTextContent('R$ 190,00');
    await t.user.click(screen.getByRole('button', { name: 'Copiar link' }));
    await waitFor(() => expect(escrever).toHaveBeenCalledWith(`${window.location.origin}/pagar/11111111-2222-3333-4444-555555555555`));
  });

  it('cancelar pede confirmação e limpa a cobrança no Asaas', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Cancelar link' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Cancelar link' }));
    await waitFor(() => expect(sb.de('fn:pagar-cobranca')).toHaveLength(1));
    expect(arg(sb.de('rpc:cancelar_cobranca_avulsa')[0], 'rpc')).toEqual({ p_id: 'l1' });
    expect(arg(sb.de('fn:pagar-cobranca')[0], 'invoke')).toEqual({ body: { limparCobrancaId: 'l1' } });
    expect(toast.success).toHaveBeenCalledWith('Link cancelado');
  });

  it('pago: produto a entregar e valor a devolver', async () => {
    link = {
      ...link,
      status: 'paga',
      pago_em: `${hoje}T13:00:00Z`,
      transacao: { metodo: 'cartao_credito', parcelas: 2, valor: 200, mensagem: null, aplicacao: { devolver: 10 } },
      itens: [item({ valor_pago: 30 }), item({ id: 'i2', ordem: 2, tipo: 'produto', produto_id: 'pr1', nome: 'Protetor solar', quantidade: 2, valor_unitario: 80, valor_total: 160, valor_pago: 160 })],
    };
    const t = abrir();
    expect(await screen.findByText(/Cartão em 2x/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Devolva R$ 10,00');
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Entregar' }));
    const dialogo = await screen.findByRole('dialog');
    await t.user.click(within(dialogo).getByRole('button', { name: 'Entregar' }));
    await waitFor(() => expect(sb.de('rpc:entregar_produto_cobranca')).toHaveLength(1));
    expect(arg(sb.de('rpc:entregar_produto_cobranca')[0], 'rpc')).toEqual({ p_item: 'i2' });
    expect(toast.success).toHaveBeenCalledWith('Produto entregue');
  });

  it('aberto com a validade passada aparece vencido, sem enviar', async () => {
    link = { ...link, validade: somarDias(hoje, -1) };
    abrir();
    expect(await screen.findByText('Vencido')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar link' })).toBeInTheDocument();
  });

  it('link que não existe', async () => {
    link = null;
    abrir();
    expect(await screen.findByText('Link não encontrado')).toBeInTheDocument();
  });
});
