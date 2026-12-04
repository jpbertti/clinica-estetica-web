import { describe, it, expect } from 'vitest';
import { cpfMask, phoneMask, isValidCpf, currencyInputToCents } from './format';

// Banca de revisão 28/11 (testador). Os casos com `it.fails` mostram bugs ainda
// abertos: quando o bug for corrigido, o teste passa e o `it.fails` acusa erro.
// Aí é só trocar por `it`.

describe('isValidCpf', () => {
  it('aceita CPFs válidos, com ou sem pontuação', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('111.444.777-35')).toBe(true);
  });

  it('recusa dígito verificador errado', () => {
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.444.777-36')).toBe(false);
  });

  it('recusa sequências de dígitos iguais', () => {
    for (let d = 0; d <= 9; d++) expect(isValidCpf(String(d).repeat(11))).toBe(false);
  });

  it('recusa tamanho errado e entrada vazia', () => {
    expect(isValidCpf('')).toBe(false);
    expect(isValidCpf('5299822472')).toBe(false);
    expect(isValidCpf('529982247250')).toBe(false);
  });
});

describe('cpfMask', () => {
  it('formata o CPF completo e corta acima de 11 dígitos', () => {
    expect(cpfMask('52998224725')).toBe('529.982.247-25');
    expect(cpfMask('5299822472599')).toBe('529.982.247-25');
  });

  it('formata com 9 dígitos (sem o verificador)', () => {
    expect(cpfMask('529982247')).toBe('529.982.247');
  });

  // T5: a máscara só entra a partir de 9 dígitos e "pula" de uma vez.
  it.fails('formata enquanto digita, desde os primeiros dígitos (T5)', () => {
    expect(cpfMask('5299')).toBe('529.9');
    expect(cpfMask('529982')).toBe('529.982');
    expect(cpfMask('5299822')).toBe('529.982.2');
  });
});

describe('phoneMask', () => {
  it('formata celular e fixo completos', () => {
    expect(phoneMask('11987654321')).toBe('(11) 98765-4321');
    expect(phoneMask('1133334444')).toBe('(11) 3333-4444');
  });

  // T6: com poucos dígitos a máscara não aparece.
  it.fails('formata enquanto digita, desde os primeiros dígitos (T6)', () => {
    expect(phoneMask('129')).toBe('(12) 9');
    expect(phoneMask('12987')).toBe('(12) 987');
  });
});

describe('currencyInputToCents', () => {
  it('lê só os dígitos como centavos', () => {
    expect(currencyInputToCents('R$ 1.234,56')).toBe(123456);
    expect(currencyInputToCents('')).toBe(0);
  });

  // T7: sem limite de dígitos, um número enorme perde precisão.
  it.fails('não aceita mais dígitos do que um número seguro comporta (T7)', () => {
    expect(Number.isSafeInteger(currencyInputToCents('9'.repeat(25)))).toBe(true);
  });
});
