// Financeiro, PR C (item 11.1.5): aba "Comissões". Escolhe a profissional e o
// período, vê o que falta pagar, fecha (forma e data) e vê os fechamentos, com
// recibo e desfazer.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import { hojeLocal } from '@/features/financeiro/despesas';
import AdminFinanceiroPage from './AdminFinanceiroPage';

const hoje = hojeLocal();
const mes = hoje.slice(0, 7);
const ultimo = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
const ITENS = [
  { origem: 'atendimento', id: 'a1', data: `${mes}-05T17:00:00Z`, descricao: 'Limpeza de pele', cliente: 'Mariana S.', valor_base: 150, comissao: 45 },
  { origem: 'produto', id: 'v1', data: `${mes}-06T17:00:00Z`, descricao: 'Sérum', cliente: 'Juliana P.', valor_base: 89.9, comissao: 9 },
];
const FECHAMENTOS = [
  { id: 'f1', clinica_id: 'c1', profissional_id: 'p1', periodo_inicio: `${mes}-01`, periodo_fim: `${mes}-10`,
    qtd_atendimentos: 3, valor_atendimentos: 120, qtd_produtos: 0, valor_produtos: 0, valor_total: 120,
    forma_pagamento: 'pix', pago_em: `${mes}-11T15:00:00Z`, observacao: null, profissional: { nome_completo: 'Ana Souza' } },
];

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1', hasPermissao: () => true } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:get_clinic_professionals') return { data: [{ id: 'p1', nome: 'Ana Souza', cargo: null, avatar_url: null }] };
    if (c.alvo === 'rpc:comissao_a_pagar') return { data: ITENS };
    if (c.alvo === 'rpc:fechar_comissao') return { data: 'f2' };
    if (c.alvo === 'comissoes_fechamentos') return { data: FECHAMENTOS };
    if (c.alvo.startsWith('rpc:')) return {};
    if (c.alvo === 'contas') return { data: [] };
    if (c.alvo === 'caixas') return { data: null };
    return undefined;
  });
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <AdminFinanceiroPage />
    </QueryClientProvider>,
    { caminho: '/admin/financeiro' },
  );
}

const reais = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');

describe('comissões', () => {
  it('mostra o que falta pagar da profissional no mês, com o total', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Comissões' }));
    await t.user.selectOptions(await screen.findByLabelText('Profissional'), 'p1');
    const lista = await screen.findByRole('list', { name: 'Comissão a pagar' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(reais(screen.getByTestId('comissao-total').textContent)).toContain('R$ 54,00');
    expect(arg(sb.de('rpc:comissao_a_pagar').at(-1), 'rpc')).toEqual({
      p_clinica: 'c1',
      p_profissional: 'p1',
      p_inicio: `${mes}-01`,
      p_fim: `${mes}-${String(ultimo).padStart(2, '0')}`,
    });
  });

  it('fecha com a forma e a data', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Comissões' }));
    await t.user.selectOptions(await screen.findByLabelText('Profissional'), 'p1');
    await t.user.click(await screen.findByRole('button', { name: 'Fechar e marcar como pago' }));
    const modal = await screen.findByRole('dialog');
    await t.user.selectOptions(within(modal).getByLabelText('Forma de pagamento'), 'pix');
    await t.user.click(within(modal).getByRole('button', { name: 'Confirmar fechamento' }));
    await waitFor(() => expect(sb.de('rpc:fechar_comissao')).toHaveLength(1));
    expect(arg(sb.de('rpc:fechar_comissao')[0], 'rpc')).toMatchObject({
      p_clinica: 'c1',
      p_profissional: 'p1',
      p_inicio: `${mes}-01`,
      p_forma: 'pix',
      p_data: hoje,
    });
  });

  it('lista os fechamentos e desfaz com confirmação', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('tab', { name: 'Comissões' }));
    const historico = await screen.findByRole('list', { name: 'Fechamentos' });
    const item = within(historico).getAllByRole('listitem')[0];
    expect(item.textContent).toContain('Ana Souza');
    expect(reais(item.textContent)).toContain('R$ 120,00');
    await t.user.click(within(item).getByRole('button', { name: 'Desfazer' }));
    const modal = await screen.findByRole('dialog');
    await t.user.click(within(modal).getByRole('button', { name: 'Desfazer fechamento' }));
    await waitFor(() => expect(sb.de('rpc:desfazer_fechamento_comissao')).toHaveLength(1));
    expect(arg(sb.de('rpc:desfazer_fechamento_comissao')[0], 'rpc')).toEqual({ p_id: 'f1' });
  });
});
