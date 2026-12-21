import { describe, it, expect } from 'vitest';
import {
  moeda,
  humanizarChave,
  humanizarValor,
  mascaraTelefone,
  mascaraCpf,
  cpfOculto,
  mascaraCep,
  mascaraMoedaDeCentavos,
  centavosDaMoeda,
  dataBR,
  dataHoraNumerica,
  dataLonga,
  dataLongaSemana,
  diaMes,
  horaMin,
  parseData,
} from './format';

describe('moeda', () => {
  it('formata número em BRL', () => {
    expect(moeda(1234.5)).toBe('R$ 1.234,50');
  });
  it('trata null/undefined/NaN como R$ 0,00', () => {
    expect(moeda(null)).toBe('R$ 0,00');
    expect(moeda(undefined)).toBe('R$ 0,00');
    expect(moeda(NaN)).toBe('R$ 0,00');
  });
});

describe('mascaraTelefone', () => {
  it('formata celular (11 dígitos)', () => {
    expect(mascaraTelefone('11987654321')).toBe('(11) 98765-4321');
  });
  it('formata fixo (10 dígitos)', () => {
    expect(mascaraTelefone('1132654321')).toBe('(11) 3265-4321');
  });
  it('ignora caracteres não numéricos e limita a 11 dígitos', () => {
    expect(mascaraTelefone('(11) 98765-43210999')).toBe('(11) 98765-4321');
  });
});

describe('mascaraCpf', () => {
  it('formata CPF', () => {
    expect(mascaraCpf('12345678901')).toBe('123.456.789-01');
  });
});

describe('mascaraCep', () => {
  it('formata CEP', () => {
    expect(mascaraCep('12245001')).toBe('12245-001');
  });
});

describe('máscara monetária (caixa)', () => {
  it('mascaraMoedaDeCentavos formata centavos da direita p/ esquerda', () => {
    expect(mascaraMoedaDeCentavos(0)).toBe('R$ 0,00');
    expect(mascaraMoedaDeCentavos(5)).toBe('R$ 0,05');
    expect(mascaraMoedaDeCentavos(550)).toBe('R$ 5,50');
    expect(mascaraMoedaDeCentavos(123456)).toBe('R$ 1.234,56');
  });
  it('centavosDaMoeda extrai apenas dígitos', () => {
    expect(centavosDaMoeda('R$ 1.234,56')).toBe(123456);
    expect(centavosDaMoeda('')).toBe(0);
    expect(centavosDaMoeda('abc')).toBe(0);
  });
  it('é reversível: cents -> mask -> cents', () => {
    const cents = 98765;
    expect(centavosDaMoeda(mascaraMoedaDeCentavos(cents))).toBe(cents);
  });
});

describe('dataBR', () => {
  it('retorna string vazia p/ entrada nula', () => {
    expect(dataBR(null)).toBe('');
    expect(dataBR(undefined)).toBe('');
  });
  it('formata uma data ISO', () => {
    expect(dataBR('2026-05-30T12:00:00')).toBe('30/05/2026');
  });
  it('lê data pura (coluna date) no dia certo, sem voltar um dia pelo fuso', () => {
    expect(dataBR('2026-11-19')).toBe('19/11/2026');
    expect(parseData('2026-11-19').getDate()).toBe(19);
  });
});

describe('humanizarChave / humanizarValor', () => {
  it('transforma nome técnico em texto com acento e caixa de frase', () => {
    expect(humanizarChave('taxa_debito')).toBe('Taxa débito');
    expect(humanizarChave('DESCONTO_MAXIMO_PERCENTUAL')).toBe('Desconto máximo percentual');
    expect(humanizarChave('valorPago')).toBe('Valor pago');
    expect(humanizarChave('chave_pix')).toBe('Chave Pix');
  });
  it('só mexe em valor que parece nome técnico', () => {
    expect(humanizarValor('OPERACAO')).toBe('Operação');
    expect(humanizarValor('cartao_credito')).toBe('Cartão crédito');
    expect(humanizarValor('Maria Silva')).toBe('Maria Silva');
    expect(humanizarValor('150')).toBe('150');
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

  it('dataBR aceita o idioma', () => {
    expect(dataBR('2026-03-01')).toBe('01/03/2026');
    expect(dataBR('2026-03-01', 'en-US')).toBe('3/1/2026');
  });
});

describe('cpfOculto', () => {
  it('mostra só os seis dígitos do meio', () => {
    expect(cpfOculto('12345678909')).toBe('***.456.789-**');
    expect(cpfOculto('123.456.789-09')).toBe('***.456.789-**');
  });

  it('CPF incompleto ou vazio não aparece', () => {
    expect(cpfOculto('1234')).toBeNull();
    expect(cpfOculto(null)).toBeNull();
  });
});
