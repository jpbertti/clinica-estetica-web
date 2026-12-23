import { describe, expect, it } from 'vitest';
import {
  custoDaReceita,
  custoUnitario,
  diasAte,
  itensDaReceita,
  lerNumero,
  margem,
  previaEntrada,
  quantidade,
  quantidadeDoAjuste,
  receitaTemErro,
  resumoAlertas,
  selosInsumo,
  situacaoLote,
  validarAjuste,
  validarEntrada,
  validarInsumo,
  type InsumoResumo,
} from './insumos';

const insumo = (m: Partial<InsumoResumo> = {}): InsumoResumo => ({
  id: 'i1',
  nome: 'Toxina',
  unidade: 'U',
  embalagem: 'frasco',
  conteudoEmbalagem: 100,
  estoqueMinimo: 50,
  ativo: true,
  saldo: 200,
  custoAtual: 12,
  proximaValidade: null,
  lotesVencendo: 0,
  lotesVencidos: 0,
  baixo: false,
  ...m,
});

describe('números e textos', () => {
  it('lê vírgula e ponto; vazio é null', () => {
    expect(lerNumero('2,5')).toBe(2.5);
    expect(lerNumero(' 10 ')).toBe(10);
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBeNull();
  });
  it('escreve a quantidade com a unidade e até 3 casas', () => {
    expect(quantidade(2.5, 'ml')).toBe('2,5 ml');
    expect(quantidade(200, 'U')).toBe('200 U');
    expect(quantidade(0.1234, 'g')).toBe('0,123 g');
  });
  it('custo por unidade abaixo de R$ 1 mostra até 4 casas', () => {
    expect(custoUnitario(0.4).replace(/\s/g, ' ')).toBe('R$ 0,40');
    expect(custoUnitario(0.0125).replace(/\s/g, ' ')).toBe('R$ 0,0125');
    expect(custoUnitario(12).replace(/\s/g, ' ')).toBe('R$ 12,00');
  });
});

describe('validade do lote', () => {
  it('conta os dias até a data', () => {
    expect(diasAte('2026-12-31', '2026-12-23')).toBe(8);
    expect(diasAte('2026-12-22', '2026-12-23')).toBe(-1);
  });
  it('vencido, vencendo em 30 dias ou ok', () => {
    expect(situacaoLote('2026-12-22', '2026-12-23')).toBe('vencido');
    expect(situacaoLote('2027-01-22', '2026-12-23')).toBe('vencendo');
    expect(situacaoLote('2027-01-23', '2026-12-23')).toBe('ok');
    expect(situacaoLote(null, '2026-12-23')).toBe('ok');
  });
});

describe('selos e cartão do Início', () => {
  it('falta no lugar de baixo, e os dois de lote', () => {
    expect(selosInsumo(insumo({ saldo: -10, baixo: true, lotesVencidos: 1, lotesVencendo: 2 }))).toEqual([
      'falta',
      'vencido',
      'vencendo',
    ]);
    expect(selosInsumo(insumo({ saldo: 30, baixo: true }))).toEqual(['baixo']);
    expect(selosInsumo(insumo())).toEqual([]);
  });
  it('o resumo conta só os ativos', () => {
    const r = resumoAlertas([
      insumo({ baixo: true, lotesVencendo: 1 }),
      insumo({ id: 'i2', saldo: -5, lotesVencidos: 2 }),
      insumo({ id: 'i3', ativo: false, baixo: true, lotesVencendo: 4 }),
    ]);
    expect(r).toEqual({ insumos: 2, baixo: 2, lotes: 3 });
  });
});

describe('formulários', () => {
  const rasc = { nome: 'Toxina', unidade: 'U' as const, embalagem: 'frasco', conteudo: '100', minimo: '', ativo: true };
  it('insumo: nome, conteúdo maior que zero e mínimo vazio vale zero', () => {
    expect(validarInsumo(rasc)).toEqual({});
    expect(validarInsumo({ ...rasc, nome: ' ' }).nome).toBe('insumos.erro.nome');
    expect(validarInsumo({ ...rasc, conteudo: '0' }).conteudo).toBe('insumos.erro.conteudo');
    expect(validarInsumo({ ...rasc, minimo: '-1' }).minimo).toBe('insumos.erro.minimo');
  });
  it('entrada: embalagens, valor e validade que não passou', () => {
    const e = { embalagens: '2', valorTotal: 2400, lote: 'AB123', validade: '2027-03-01', fornecedor: '' };
    expect(validarEntrada(e, '2026-12-23')).toEqual({});
    expect(validarEntrada({ ...e, embalagens: '0' }, '2026-12-23').embalagens).toBeDefined();
    expect(validarEntrada({ ...e, valorTotal: null }, '2026-12-23').valorTotal).toBeDefined();
    expect(validarEntrada({ ...e, validade: '2026-12-22' }, '2026-12-23').validade).toBe('insumos.erro.validade');
    // Lançar no financeiro pede valor maior que zero (o campo vazio é null).
    expect(validarEntrada({ ...e, lancar: true }, '2026-12-23')).toEqual({});
    expect(validarEntrada({ ...e, lancar: true, valorTotal: null }, '2026-12-23').valorTotal).toBe('insumos.erro.valorLancar');
    expect(validarEntrada({ ...e, lancar: true, valorTotal: 0 }, '2026-12-23').valorTotal).toBe('insumos.erro.valorLancar');
  });
  it('prévia da entrada: 2 frascos de 100 U por R$ 2.400 = 200 U a R$ 12', () => {
    expect(previaEntrada(2, 100, 2400)).toEqual({ quantidade: 200, custoUnitario: 12 });
    expect(previaEntrada(null, 100, 2400)).toBeNull();
  });
  it('ajuste: saída não passa do saldo do lote (o "sem lote" pode)', () => {
    const a = { sentido: 'saida' as const, quantidade: '5', motivo: 'perda' as const, observacao: '' };
    expect(validarAjuste(a, 10, false)).toEqual({});
    expect(validarAjuste({ ...a, quantidade: '11' }, 10, false).quantidade).toBe('insumos.erro.saldo');
    expect(validarAjuste({ ...a, quantidade: '11' }, 10, true)).toEqual({});
    expect(quantidadeDoAjuste(a)).toBe(-5);
    expect(quantidadeDoAjuste({ ...a, sentido: 'entrada' })).toBe(5);
  });
});

describe('receita do serviço', () => {
  const itens = [
    { insumoId: 'tox', quantidade: '50' },
    { insumoId: 'luva', quantidade: '2' },
    { insumoId: '', quantidade: '3' },
  ];
  it('só vai o que tem insumo e quantidade', () => {
    expect(itensDaReceita(itens)).toEqual([
      { insumo_id: 'tox', quantidade: 50 },
      { insumo_id: 'luva', quantidade: 2 },
    ]);
    expect(receitaTemErro(itens)).toBe(false);
    expect(receitaTemErro([...itens, { insumoId: 'tox', quantidade: '1' }])).toBe(true);
    expect(receitaTemErro([{ insumoId: 'tox', quantidade: '0' }])).toBe(true);
  });
  it('custo estimado e margem sobre o preço', () => {
    const custo = custoDaReceita(itens, new Map([['tox', 12], ['luva', 0.4]]));
    expect(custo).toBeCloseTo(600.8);
    const m = margem(900, custo);
    expect(m.valor).toBeCloseTo(299.2);
    expect(m.pct).toBeCloseTo(33.24, 1);
    expect(margem(0, 10).pct).toBeNull();
  });
});
