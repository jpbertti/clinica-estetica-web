// Novo link de pagamento (14.3): para outra pessoa com valor livre, com o
// agendamento vindo da agenda, a validação e a clínica sem pagamento online.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal, somarDias } from '@/features/financeiro/despesas';
import AdminLinkPagamentoFormPage from './AdminLinkPagamentoFormPage';

const hoje = hojeLocal();
let config: Record<string, unknown> | null;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  config = { clinica_id: 'c1', ativo: true, provedor: 'asaas', ambiente: 'sandbox', aceita_pix: true, aceita_cartao: true };
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'pagamentos_config') return { data: config };
    if (c.alvo === 'agendamentos') {
      return {
        data: [
          { id: 'ag1', data_hora: `${somarDias(hoje, 2)}T13:00:00Z`, valor_total: 200, valor_pago: 50, servico: { nome: 'Limpeza de pele' } },
        ],
      };
    }
    if (c.alvo === 'rpc:criar_cobranca_avulsa') return { data: { id: 'l9', token: 'tok' } };
    return { data: [] };
  });
});

function abrir(caminho = '/admin/links-pagamento/novo', state?: unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminLinkPagamentoFormPage />
    </QueryClientProvider>,
    { caminho, rota: '/admin/links-pagamento/novo', state },
  );
}

describe('novo link de pagamento', () => {
  it('outra pessoa com valor livre: cria e abre o link', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('tab', { name: 'Outra pessoa' }));
    await t.user.type(screen.getByLabelText('Nome de quem paga'), 'Maria Teste');
    await t.user.type(screen.getByLabelText('WhatsApp'), '11988887777');
    await t.user.click(screen.getByRole('button', { name: 'Valor livre' }));
    await t.user.type(screen.getByLabelText('Descrição'), 'Taxa de avaliação');
    await t.user.type(screen.getByLabelText('Valor de Taxa de avaliação'), '3000');
    expect(screen.getByTestId('total')).toHaveTextContent('R$ 30,00');
    await t.user.click(screen.getByRole('button', { name: 'Criar link' }));

    await waitFor(() => expect(sb.de('rpc:criar_cobranca_avulsa')).toHaveLength(1));
    expect(arg(sb.de('rpc:criar_cobranca_avulsa')[0], 'rpc')).toEqual({
      p_clinica: 'c1',
      p_cliente: null,
      p_nome: 'Maria Teste',
      p_telefone: '11988887777',
      p_profissional: null,
      p_itens: [{ tipo: 'livre', nome: 'Taxa de avaliação', valor_unitario: 30 }],
      p_aceita_pix: true,
      p_aceita_cartao: true,
      p_parcelas_max: 1,
      p_validade: somarDias(hoje, 7),
      p_observacoes: null,
    });
    await waitFor(() => expect(t.onde()).toBe('/admin/links-pagamento/l9'));
    expect(t.estado()).toEqual({ novo: true });
  });

  it('valor livre: o campo Valor ocupa a linha toda, sem vão vazio ao lado', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Valor livre' }));
    const valor = screen.getByLabelText('Valor de Valor livre');
    const grade = valor.closest('.grid');
    expect(grade?.className).toMatch(/\bgrid-cols-1\b/);
    expect(grade?.children).toHaveLength(1);
  });

  it('vindo da agenda: a cliente e o agendamento (o que falta pagar) já entram', async () => {
    const t = abrir('/admin/links-pagamento/novo?cliente=cli1&agendamento=ag1', { clienteNome: 'Ana Souza' });
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(await screen.findByText(/^Limpeza de pele · /)).toBeInTheDocument();
    expect(screen.getByTestId('total')).toHaveTextContent('R$ 150,00');
    await t.user.click(screen.getByRole('button', { name: 'Criar link' }));
    await waitFor(() => expect(sb.de('rpc:criar_cobranca_avulsa')).toHaveLength(1));
    const a = arg(sb.de('rpc:criar_cobranca_avulsa')[0], 'rpc');
    expect(a.p_cliente).toBe('cli1');
    expect(a.p_nome).toBeNull();
    expect(a.p_itens).toEqual([{ tipo: 'agendamento', id: 'ag1' }]);
  });

  it('total abaixo de R$ 5 não vai para o banco', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('tab', { name: 'Outra pessoa' }));
    await t.user.type(screen.getByLabelText('Nome de quem paga'), 'Maria Teste');
    await t.user.click(screen.getByRole('button', { name: 'Valor livre' }));
    await t.user.type(screen.getByLabelText('Descrição'), 'Taxa');
    await t.user.type(screen.getByLabelText('Valor de Taxa'), '400');
    await t.user.click(screen.getByRole('button', { name: 'Criar link' }));
    expect(await screen.findByText('O link precisa somar pelo menos R$ 5,00.')).toBeInTheDocument();
    expect(sb.de('rpc:criar_cobranca_avulsa')).toHaveLength(0);
  });

  it('clínica sem pagamento online: explica e leva à configuração', async () => {
    config = { ...config, ativo: false };
    const t = abrir();
    expect(await screen.findByText('Pagamento online desligado')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Configurar pagamento online' }));
    expect(t.onde()).toBe('/admin/configuracoes/pagamentos');
  });
});
