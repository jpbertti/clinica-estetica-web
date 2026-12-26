// Resultado do mês (item 11.1.4): as linhas de financeiro_resultado viram
// receitas, deduções, custos e despesas, com o resultado e a comparação com o
// mês anterior. Regime de caixa: conta a data em que o dinheiro entrou ou saiu.

export interface LinhaResultado {
  chave: string;
  mes: number;
  anterior: number;
}
export type Par = { mes: number; anterior: number };

export const RECEITAS = ['receita_servicos', 'receita_pacotes', 'receita_produtos', 'receita_outras'] as const;

const ZERO: Par = { mes: 0, anterior: 0 };
const mais = (a: Par, b: Par): Par => ({ mes: a.mes + b.mes, anterior: a.anterior + b.anterior });
const menos = (a: Par, b: Par): Par => ({ mes: a.mes - b.mes, anterior: a.anterior - b.anterior });

export function montarResultado(linhas: LinhaResultado[]) {
  const por = new Map(linhas.map((l) => [l.chave, { mes: l.mes, anterior: l.anterior }]));
  const de = (k: string): Par => por.get(k) ?? ZERO;

  const receitas = RECEITAS.map((chave) => ({ chave, ...de(chave) }));
  const receitaBruta = receitas.reduce<Par>((s, r) => mais(s, r), ZERO);
  const estornos = de('estornos');
  const receitaLiquida = menos(receitaBruta, estornos);
  const custoProdutos = de('custo_produtos');
  const comissoes = de('comissoes');
  // O que a maquininha ou o banco desconta do que entrou no balcão (percentual
  // cadastrado em Taxas, gravado no lançamento na hora do pagamento).
  const taxasPagamento = de('taxas_pagamento');
  // Estoque de insumos (11.4): o que os atendimentos do mês gastaram (pela data
  // do atendimento) e as perdas dos ajustes. A compra lançada pela entrada não
  // entra nas despesas (o banco tira), para não contar duas vezes.
  const custoInsumos = de('custo_insumos');
  const perdasInsumos = de('perdas_insumos');

  // Despesas por categoria e as outras saídas do caixa: só o que teve valor
  // em algum dos dois meses, o maior do mês primeiro.
  const despesasPorCategoria = linhas
    .filter((l) => (l.chave.startsWith('despesa_') || l.chave === 'saidas_caixa') && (l.mes || l.anterior))
    .sort((a, b) => b.mes - a.mes || b.anterior - a.anterior);
  const despesas = despesasPorCategoria.reduce<Par>((s, d) => mais(s, d), ZERO);

  const resultado = [taxasPagamento, custoProdutos, custoInsumos, perdasInsumos, comissoes, despesas].reduce(menos, receitaLiquida);
  return {
    receitas, receitaBruta, estornos, receitaLiquida, taxasPagamento, custoProdutos, custoInsumos, perdasInsumos,
    comissoes, despesasPorCategoria, despesas, resultado,
  };
}

/** Variação em % sobre o mês anterior, arredondada; null quando o anterior é zero. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
}
