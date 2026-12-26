// Resultado do mês (item 11.1.4): as linhas que vêm de financeiro_resultado
// viram receitas, deduções, custos e despesas, com o resultado e a variação
// sobre o mês anterior.
import { describe, expect, it } from 'vitest';
import { montarResultado, variacao, type LinhaResultado } from './resultado';

const L = (chave: string, mes: number, anterior = 0): LinhaResultado => ({ chave, mes, anterior });
const LINHAS = [
  L('receita_servicos', 500, 300), L('receita_pacotes', 900), L('receita_produtos', 160), L('receita_outras', 50),
  L('estornos', 120), L('custo_produtos', 60), L('comissoes', 96),
  L('despesa_aluguel', 2500), L('despesa_insumos', 300), L('despesa_pessoal', 0), L('despesa_impostos', 0),
  L('despesa_marketing', 0), L('despesa_outros', 0), L('saidas_caixa', 40),
];

describe('resultado do mês', () => {
  it('soma receitas, tira estornos, custos, comissões e despesas', () => {
    const r = montarResultado(LINHAS);
    expect(r.receitaBruta).toEqual({ mes: 1610, anterior: 300 });
    expect(r.receitaLiquida).toEqual({ mes: 1490, anterior: 300 });
    expect(r.despesas).toEqual({ mes: 2840, anterior: 0 });
    expect(r.resultado).toEqual({ mes: 1490 - 60 - 96 - 2840, anterior: 300 });
  });

  it('despesas: só as categorias com valor em algum dos meses, maior primeiro', () => {
    const r = montarResultado(LINHAS);
    expect(r.despesasPorCategoria.map((d) => d.chave)).toEqual(['despesa_aluguel', 'despesa_insumos', 'saidas_caixa']);
  });

  it('insumos (11.4): o custo dos usados e as perdas saem do resultado', () => {
    const r = montarResultado([...LINHAS, L('custo_insumos', 400, 100), L('perdas_insumos', 30)]);
    expect(r.custoInsumos).toEqual({ mes: 400, anterior: 100 });
    expect(r.perdasInsumos).toEqual({ mes: 30, anterior: 0 });
    expect(r.resultado).toEqual({ mes: 1490 - 60 - 400 - 30 - 96 - 2840, anterior: 200 });
  });

  it('taxas de cartão e Pix (T-33) saem do resultado', () => {
    const r = montarResultado([L('receita_servicos', 1000, 500), L('taxas_pagamento', 35.5, 10)]);
    expect(r.taxasPagamento).toEqual({ mes: 35.5, anterior: 10 });
    expect(r.receitaLiquida).toEqual({ mes: 1000, anterior: 500 });
    expect(r.resultado).toEqual({ mes: 964.5, anterior: 490 });
  });

  it('linha que falta vale zero', () => {
    const r = montarResultado([L('receita_servicos', 100)]);
    expect(r.resultado).toEqual({ mes: 100, anterior: 0 });
  });
});

describe('variação sobre o mês anterior', () => {
  it('percentual com sinal; sem base no anterior, não há percentual', () => {
    expect(variacao(150, 100)).toBe(50);
    expect(variacao(50, 100)).toBe(-50);
    expect(variacao(-100, -200)).toBe(50);
    expect(variacao(100, 0)).toBeNull();
  });
});
