import { describe, it, expect, vi, beforeEach } from 'vitest';

// Linhas da tabela `contas` que o Supabase falso devolve.
let contas: Record<string, unknown>[] = [];

let mudancas: Record<string, unknown>[] = [];
const rpc = vi.fn();

vi.mock('@/lib/supabase', () => {
  const query = {
    select: () => query,
    eq: () => query,
    or: () => query,
    order: () => Promise.resolve({ data: mudancas, error: null }),
    then: (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: contas, error: null }).then(ok),
  };
  return { supabase: { from: () => query, rpc: (...a: unknown[]) => rpc(...a) } };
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

  // T1: o fechamento pede o "saldo final em dinheiro contado". Antes o esperado
  // somava PIX e cartão como se estivessem na gaveta e acusava falta que não existe.
  it('PIX e cartão não entram no dinheiro esperado na gaveta (T1)', async () => {
    contas = [entrada(50.1, 'dinheiro'), entrada(200, 'pix'), entrada(150, 'cartao_credito')];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(calcSaldoEsperado(50, s)).toBeCloseTo(100.1);
  });

  it('sangria e despesa paga em dinheiro saem da gaveta; paga por PIX, não', async () => {
    contas = [
      entrada(300, 'dinheiro'),
      sangria(80),
      { tipo_conta: 'pagar', valor: 20, categoria: 'despesa', forma_pagamento: 'dinheiro' },
      { tipo_conta: 'pagar', valor: 500, categoria: 'despesa', forma_pagamento: 'pix' },
    ];
    const s = await caixaRepo.getDetailedStats('cx');
    expect(calcSaldoEsperado(100, s)).toBe(300);
    // O total geral de saídas continua com tudo (relatório).
    expect(s.totalSaidas).toBe(600);
  });
});

// Auditoria 12/2026, P-02: a regra é do banco (supabase/tests/caixa_fechado.sql).
describe('caixa fechado', () => {
  it('reabrir manda o motivo; a recusa do banco sobe', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await caixaRepo.reopen('cx', '  troco errado ');
    expect(rpc).toHaveBeenCalledWith('reabrir_caixa', { p_caixa: 'cx', p_motivo: 'troco errado' });
    rpc.mockResolvedValue({ data: null, error: { code: '23514', message: 'Já existe um caixa aberto nesta clínica.' } });
    await expect(caixaRepo.reopen('cx', 'troco errado')).rejects.toMatchObject({ message: 'Já existe um caixa aberto nesta clínica.' });
  });

  it('mudanças: quem, motivo e o valor antes e depois', async () => {
    mudancas = [
      { id: 1, acao: 'reabrir', tabela: 'caixas', motivo: 'troco', criado_em: 'q', antes: { status: 'fechado' }, depois: {}, usuario: { nome_completo: 'Ana' } },
      { id: 2, acao: 'alterar', tabela: 'contas', motivo: null, criado_em: 'q', antes: { valor: '500.00' }, depois: { valor: 450 }, usuario: null },
    ];
    expect(await caixaRepo.mudancas('cx')).toEqual([
      { id: 1, acao: 'reabrir', lancamento: false, motivo: 'troco', quando: 'q', quem: 'Ana', valorAntes: null, valorDepois: null },
      { id: 2, acao: 'alterar', lancamento: true, motivo: null, quando: 'q', quem: null, valorAntes: 500, valorDepois: 450 },
    ]);
  });
});
