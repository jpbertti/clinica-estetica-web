import { describe, it, expect } from 'vitest';
import {
  currency,
  humanizeKey,
  humanizeValue,
  phoneMask,
  cpfMask,
  cepMask,
  currencyMaskFromCents,
  currencyInputToCents,
  dateBR,
  dataHoraNumerica,
  dataLonga,
  dataLongaSemana,
  diaMes,
  horaMin,
  parseData,
} from './format';

describe('currency', () => {
  it('formata número em BRL', () => {
    expect(currency(1234.5)).toBe('R$ 1.234,50');
  });
  it('trata null/undefined/NaN como R$ 0,00', () => {
    expect(currency(null)).toBe('R$ 0,00');
    expect(currency(undefined)).toBe('R$ 0,00');
    expect(currency(NaN)).toBe('R$ 0,00');
  });
});

describe('phoneMask', () => {
  it('formata celular (11 dígitos)', () => {
    expect(phoneMask('11987654321')).toBe('(11) 98765-4321');
  });
  it('formata fixo (10 dígitos)', () => {
    expect(phoneMask('1132654321')).toBe('(11) 3265-4321');
  });
  it('ignora caracteres não numéricos e limita a 11 dígitos', () => {
    expect(phoneMask('(11) 98765-43210999')).toBe('(11) 98765-4321');
  });
});

describe('cpfMask', () => {
  it('formata CPF', () => {
    expect(cpfMask('12345678901')).toBe('123.456.789-01');
  });
});

describe('cepMask', () => {
  it('formata CEP', () => {
    expect(cepMask('12245001')).toBe('12245-001');
  });
});

describe('máscara monetária (caixa)', () => {
  it('currencyMaskFromCents formata centavos da direita p/ esquerda', () => {
    expect(currencyMaskFromCents(0)).toBe('R$ 0,00');
    expect(currencyMaskFromCents(5)).toBe('R$ 0,05');
    expect(currencyMaskFromCents(550)).toBe('R$ 5,50');
    expect(currencyMaskFromCents(123456)).toBe('R$ 1.234,56');
  });
  it('currencyInputToCents extrai apenas dígitos', () => {
    expect(currencyInputToCents('R$ 1.234,56')).toBe(123456);
    expect(currencyInputToCents('')).toBe(0);
    expect(currencyInputToCents('abc')).toBe(0);
  });
  it('é reversível: cents -> mask -> cents', () => {
    const cents = 98765;
    expect(currencyInputToCents(currencyMaskFromCents(cents))).toBe(cents);
  });
});

describe('dateBR', () => {
  it('retorna string vazia p/ entrada nula', () => {
    expect(dateBR(null)).toBe('');
    expect(dateBR(undefined)).toBe('');
  });
  it('formata uma data ISO', () => {
    expect(dateBR('2026-05-30T12:00:00')).toBe('30/05/2026');
  });
  it('lê data pura (coluna date) no dia certo, sem voltar um dia pelo fuso', () => {
    expect(dateBR('2026-11-19')).toBe('19/11/2026');
    expect(parseData('2026-11-19').getDate()).toBe(19);
  });
});

describe('humanizeKey / humanizeValue', () => {
  it('transforma nome técnico em texto com acento e caixa de frase', () => {
    expect(humanizeKey('taxa_debito')).toBe('Taxa débito');
    expect(humanizeKey('DESCONTO_MAXIMO_PERCENTUAL')).toBe('Desconto máximo percentual');
    expect(humanizeKey('valorPago')).toBe('Valor pago');
    expect(humanizeKey('chave_pix')).toBe('Chave Pix');
  });
  it('só mexe em valor que parece nome técnico', () => {
    expect(humanizeValue('OPERACAO')).toBe('Operação');
    expect(humanizeValue('cartao_credito')).toBe('Cartão crédito');
    expect(humanizeValue('Maria Silva')).toBe('Maria Silva');
    expect(humanizeValue('150')).toBe('150');
  });
});

describe('datas e horas compartilhadas (7.3)', () => {
  const momento = new Date(2026, 10, 19, 9, 5);

  it('horaMin dá HH:mm local', () => {
    expect(horaMin(momento)).toBe('09:05');
    expect(horaMin(momento.toISOString())).toBe('09:05');
  });

  it('diaMes dá dd/MM local, sem voltar um dia na data pura', () => {
    expect(diaMes(momento)).toBe('19/11');
    expect(diaMes('2026-03-01')).toBe('01/03');
  });

  it('dataLonga escreve o mês por extenso', () => {
    expect(dataLonga(momento)).toBe('19 de novembro de 2026');
    expect(dataLonga('2026-03-01')).toBe('1 de março de 2026');
  });

  it('dataLongaSemana inclui o dia da semana', () => {
    expect(dataLongaSemana(momento)).toBe('quinta-feira, 19 de novembro de 2026');
  });

  it('dataHoraNumerica junta data e hora com dois dígitos', () => {
    expect(dataHoraNumerica(momento)).toBe('19/11/2026, 09:05');
  });

  it('dateBR aceita o idioma', () => {
    expect(dateBR('2026-03-01')).toBe('01/03/2026');
    expect(dateBR('2026-03-01', 'en-US')).toBe('3/1/2026');
  });
});
