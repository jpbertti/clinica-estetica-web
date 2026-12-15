// Financeiro, PR A (item 11.1.1): regras das despesas na tela. O banco
// confere tudo de novo (supabase/tests/financeiro_despesas.sql).
import { describe, expect, it } from 'vitest';
import {
  agruparDespesas,
  limitesDoMes,
  resumoDespesas,
  situacaoDespesa,
  somarMes,
  validarDespesa,
  type Despesa,
} from './despesas';

const despesa = (p: Partial<Despesa>): Despesa => ({
  id: p.id ?? 'd',
  clinicaId: 'c1',
  titulo: 'Aluguel',
  categoria: 'aluguel',
  valor: 100,
  vencimento: '2026-12-10',
  status: 'pendente',
  pagoEm: null,
  forma: null,
  fornecedor: null,
  observacao: null,
  serieId: null,
  comprovantePath: null,
  caixaId: null,
  ...p,
});

describe('mês', () => {
  it('limites do mês, inclusive fevereiro e virada de ano', () => {
    expect(limitesDoMes('2026-12')).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
    expect(limitesDoMes('2027-02')).toEqual({ inicio: '2027-02-01', fim: '2027-02-28' });
    expect(somarMes('2026-12', 1)).toBe('2027-01');
    expect(somarMes('2027-01', -1)).toBe('2026-12');
  });
});

describe('situação', () => {
  const hoje = '2026-12-15';
  it('paga, atrasada, vence hoje e a vencer', () => {
    expect(situacaoDespesa(despesa({ status: 'pago', vencimento: '2026-12-01' }), hoje)).toBe('paga');
    expect(situacaoDespesa(despesa({ vencimento: '2026-12-14' }), hoje)).toBe('atrasada');
    expect(situacaoDespesa(despesa({ vencimento: '2026-12-15' }), hoje)).toBe('vence_hoje');
    expect(situacaoDespesa(despesa({ vencimento: '2026-12-20' }), hoje)).toBe('a_vencer');
  });
});

describe('resumo e grupos do mês', () => {
  const hoje = '2026-12-15';
  const lista = [
    despesa({ id: 'nov', vencimento: '2026-11-20', valor: 50 }), // atrasada do mês passado
    despesa({ id: 'paga', vencimento: '2026-12-05', valor: 200, status: 'pago', pagoEm: '2026-12-05T15:00:00Z' }),
    despesa({ id: 'atr', vencimento: '2026-12-10', valor: 100 }),
    despesa({ id: 'hoje', vencimento: '2026-12-15', valor: 30 }),
    despesa({ id: 'fut', vencimento: '2026-12-28', valor: 70 }),
  ];

  it('total, pago e a pagar são do mês; atrasado soma o que venceu, de qualquer mês', () => {
    expect(resumoDespesas(lista, '2026-12', hoje)).toEqual({
      total: 400,
      pago: 200,
      aPagar: 200,
      atrasado: 150,
      atrasadas: 2,
    });
  });

  it('atrasadas primeiro (a mais antiga no topo); depois o mês, pendentes antes das pagas', () => {
    const g = agruparDespesas(lista, '2026-12', hoje);
    expect(g.atrasadas.map((d) => d.id)).toEqual(['nov', 'atr']);
    expect(g.doMes.map((d) => d.id)).toEqual(['hoje', 'fut', 'paga']);
  });

  it('num mês passado, a atrasada fica no grupo de atrasadas e não se repete', () => {
    const g = agruparDespesas(lista, '2026-11', hoje);
    expect(g.atrasadas.map((d) => d.id)).toEqual(['nov']);
    expect(g.doMes).toEqual([]);
  });
});

describe('validação do formulário', () => {
  const ok = { titulo: 'Aluguel', categoria: 'aluguel', valor: 2500, vencimento: '2026-12-10', fornecedor: '', observacao: '' };

  it('formulário certo não tem erros', () => {
    expect(validarDespesa(ok)).toEqual({});
  });

  it('título, valor e vencimento são obrigatórios; textos têm limite', () => {
    expect(validarDespesa({ ...ok, titulo: '  ', valor: 0, vencimento: '' })).toEqual({
      titulo: 'financeiro.erroTitulo',
      valor: 'financeiro.erroValor',
      vencimento: 'financeiro.erroVencimento',
    });
    expect(validarDespesa({ ...ok, titulo: 'x'.repeat(121), fornecedor: 'y'.repeat(121), observacao: 'z'.repeat(501) })).toEqual({
      titulo: 'financeiro.erroTitulo',
      fornecedor: 'financeiro.erroFornecedor',
      observacao: 'financeiro.erroObservacao',
    });
  });

  it('repetir: de 2 a 60 vezes, inteiro', () => {
    expect(validarDespesa({ ...ok, vezes: 12 })).toEqual({});
    expect(validarDespesa({ ...ok, vezes: 60 })).toEqual({});
    for (const vezes of [1, 61, 2.5, null]) {
      expect(validarDespesa({ ...ok, vezes })).toEqual({ vezes: 'financeiro.erroVezes' });
    }
  });
});
