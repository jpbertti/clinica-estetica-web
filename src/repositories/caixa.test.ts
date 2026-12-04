import { describe, it, expect, vi, beforeEach } from 'vitest';

// Linhas da tabela `contas` que o Supabase falso devolve.
let contas: Record<string, unknown>[] = [];

vi.mock('@/lib/supabase', () => {
  const query = {
    select: () => query,
    eq: () => query,
    then: (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: contas, error: null }).then(ok),
  };
  return { supabase: { from: () => query } };
});

import { caixaRepo, calcSaldoEsperado } from './caixa';

const entrada = (valor: number, forma: string, categoria = 'procedimento') =>
  ({ tipo_conta: 'receber', valor, forma_pagamento: forma, categoria });
const saida = (valor: number, categoria = 'despesa') => ({ tipo_conta: 'pagar', valor, categoria });
const sangria = (valor: number) => ({ tipo_conta: 'pagar', valor, categoria: 'sangria' });

beforeEach(() => {
  contas = [];
});

describe('caixaRepo.getDetailedStats', () => {
  it('caixa vazio dá tudo zero', async () => {
    const s = await caixaRepo.getDetailedStats('cx');
    expect(s.totalEntradas).toBe(0);
    expect(s.totalSaidas).toBe(0);
    expect(s.numMovimentacoes).toBe(0);
  });

  it('soma entradas e separa por forma de pagamento', async () => {
    contas = [entrada(100, 'dinheiro'), entrada(50.1, 'dinheiro'), entrada(200, 'pix'), entrada(150, 'cartao_credito')];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(s.totalEntradas).toBeCloseTo(500.1);
    expect(s.porMeioPagamento.dinheiro.valorTotal).toBeCloseTo(150.1);
    expect(s.porMeioPagamento.pix.valorTotal).toBe(200);
    expect(s.porMeioPagamento.cartao_credito.valorTotal).toBe(150);
    expect(s.numMovimentacoes).toBe(4);
  });

  it('forma de pagamento desconhecida ou vazia cai em "outro"', async () => {
    contas = [entrada(10, 'cheque'), { tipo_conta: 'receber', valor: 5, categoria: 'x' }];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(s.porMeioPagamento.outro.valorTotal).toBe(15);
  });

  it('sangria conta como saída e aparece separada', async () => {
    contas = [entrada(300, 'dinheiro'), sangria(80), saida(20)];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(s.totalSangrias).toBe(80);
    expect(s.totalApenasSaidas).toBe(20);
    expect(s.totalSaidas).toBe(100);
    expect(s.sangriasDetalhes).toHaveLength(1);
    expect(s.saidasDetalhes).toHaveLength(1);
  });

  it('procedimentos e outras entradas ficam em listas separadas, mas os dois contam no total', async () => {
    contas = [entrada(100, 'dinheiro', 'procedimento'), entrada(40, 'dinheiro', 'produto')];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(s.entradasAgendamentos).toHaveLength(1);
    expect(s.entradasOutras).toHaveLength(1);
    expect(s.totalEntradas).toBe(140);
  });
});

describe('calcSaldoEsperado', () => {
  it('sem caixa nem movimento dá zero', () => {
    expect(calcSaldoEsperado(null, null)).toBe(0);
  });

  it('só dinheiro: saldo inicial + entradas − saídas', async () => {
    contas = [entrada(100, 'dinheiro'), sangria(30)];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(calcSaldoEsperado(50, s)).toBe(120);
  });

  // T1: o fechamento pede o "saldo final em dinheiro contado", mas o esperado soma
  // PIX e cartão como se estivessem na gaveta. Num dia com R$ 200 de PIX e R$ 150
  // de cartão, a tela acusa R$ 350 de falta que não existe.
  it.fails('PIX e cartão não entram no dinheiro esperado na gaveta (T1)', async () => {
    contas = [entrada(50.1, 'dinheiro'), entrada(200, 'pix'), entrada(150, 'cartao_credito')];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(calcSaldoEsperado(50, s)).toBeCloseTo(100.1);
  });
});
