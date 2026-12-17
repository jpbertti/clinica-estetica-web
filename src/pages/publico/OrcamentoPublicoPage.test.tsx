// O orçamento pelo link (11.2): mostra os itens e o total, aprova com o nome
// completo e o "Li e concordo", recusa com motivo, e não oferece resposta ao
// orçamento vencido. Token fora do formato nem chama o banco.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import OrcamentoPublicoPage from './OrcamentoPublicoPage';

const TOKEN = '11111111-2222-3333-4444-555555555555';
let orc: Record<string, unknown> | null;
let resposta: string;

beforeEach(() => {
  sb.limpar();
  resposta = 'aprovado';
  orc = {
    id: 'o1',
    status: 'enviado',
    clinica: { nome: 'Clínica Exemplo', slug: 'clinica-exemplo', logo: null },
    cliente_primeiro_nome: 'Ana',
    profissional: 'Bia Lima',
    validade: '2026-12-31',
    enviado_em: '2026-12-16T12:00:00Z',
    respondido_em: null,
    subtotal: 850,
    desconto_tipo: 'percentual',
    desconto_valor: 10,
    total: 765,
    sinal_percentual: null,
    valor_sinal: null,
    observacoes: 'Plano para manchas.',
    pagamento_escolha: null,
    itens: [
      { tipo: 'servico', nome: 'Peeling', quantidade: 3, valor_unitario: 100, valor_bruto: 300, servicos: [{ nome: 'Peeling', sessoes: 3 }] },
      { tipo: 'pacote', nome: 'Pacote Limpeza', quantidade: 1, valor_unitario: 450, valor_bruto: 450, servicos: [{ nome: 'Limpeza de pele', sessoes: 4 }] },
      { tipo: 'produto', nome: 'Protetor solar', quantidade: 2, valor_unitario: 50, valor_bruto: 100, servicos: [] },
    ],
  };
  sb.responder((c) => {
    if (c.alvo === 'rpc:orcamento_por_token') return { data: orc };
    if (c.alvo === 'rpc:responder_orcamento') return { data: resposta };
    return undefined;
  });
});

const abrir = (token = TOKEN) => abrirTela(<OrcamentoPublicoPage />, { caminho: `/orcamento/${token}`, rota: '/orcamento/:token' });

describe('orçamento pelo link', () => {
  it('mostra a clínica, os itens, o desconto e o total', async () => {
    abrir();
    expect(await screen.findByRole('heading', { name: 'Orçamento para Ana' })).toBeInTheDocument();
    expect(screen.getByText('Clínica Exemplo')).toBeInTheDocument();
    expect(screen.getByText('3 sessões · R$ 100,00 cada')).toBeInTheDocument();
    expect(screen.getByText('Limpeza de pele (4 sessões)')).toBeInTheDocument();
    expect(screen.getByText('Desconto (10%)')).toBeInTheDocument();
    expect(screen.getByText('R$ 765,00')).toBeInTheDocument();
    expect(screen.getByText('Plano para manchas.')).toBeInTheDocument();
  });

  it('aprova com o nome completo e o "Li e concordo"', async () => {
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar aprovação' });
    expect(confirmar).toBeDisabled();
    await t.user.type(screen.getByLabelText('Seu nome completo'), 'Ana');
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(confirmar);
    expect(screen.getByText('Digite o seu nome completo (nome e sobrenome).')).toBeInTheDocument();
    expect(sb.de('rpc:responder_orcamento')).toHaveLength(0);

    await t.user.type(screen.getByLabelText('Seu nome completo'), ' Souza');
    await t.user.click(confirmar);
    expect(await screen.findByText('Orçamento aprovado!')).toBeInTheDocument();
    expect(arg(sb.de('rpc:responder_orcamento')[0], 'rpc')).toEqual({ p_token: TOKEN, p_aprovar: true, p_nome: 'Ana Souza' });
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
  });

  it('com sinal, a escolha vai como "na clínica" (o online entra depois)', async () => {
    orc = { ...orc, sinal_percentual: 30, valor_sinal: 229.5 };
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    expect(screen.getByText('O sinal e o restante são pagos na clínica.')).toBeInTheDocument();
    await t.user.type(screen.getByLabelText('Seu nome completo'), 'Ana Souza');
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Confirmar aprovação' }));
    await waitFor(() => expect(sb.de('rpc:responder_orcamento')).toHaveLength(1));
    expect(arg(sb.de('rpc:responder_orcamento')[0], 'rpc')).toMatchObject({ p_pagamento: 'clinica' });
  });

  it('recusa com o motivo', async () => {
    resposta = 'recusado';
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Recusar' }));
    await t.user.type(screen.getByLabelText(/Quer contar o motivo/), 'Achei caro');
    await t.user.click(screen.getByRole('button', { name: 'Recusar orçamento' }));
    expect(await screen.findByText('Resposta enviada')).toBeInTheDocument();
    expect(arg(sb.de('rpc:responder_orcamento')[0], 'rpc')).toEqual({ p_token: TOKEN, p_aprovar: false, p_motivo: 'Achei caro' });
  });

  it('erro do banco aparece e deixa tentar de novo', async () => {
    sb.responder((c) => {
      if (c.alvo === 'rpc:orcamento_por_token') return { data: orc };
      if (c.alvo === 'rpc:responder_orcamento') return { error: { message: 'Este orçamento já foi respondido.' } };
      return undefined;
    });
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Recusar' }));
    await t.user.click(screen.getByRole('button', { name: 'Recusar orçamento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este orçamento já foi respondido.');
  });

  it('vencido: mostra a situação e não deixa responder', async () => {
    orc = { ...orc, status: 'vencido' };
    abrir();
    expect(await screen.findByText('Este orçamento venceu. Peça um novo à clínica.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
  });

  it('token desconhecido e token fora do formato', async () => {
    orc = null;
    abrir();
    expect(await screen.findByText('Este link de orçamento não é válido.')).toBeInTheDocument();
  });

  it('token fora do formato nem chama o banco', async () => {
    abrir('abc');
    expect(await screen.findByText('Este link de orçamento não é válido.')).toBeInTheDocument();
    expect(sb.de('rpc:orcamento_por_token')).toHaveLength(0);
  });
});
