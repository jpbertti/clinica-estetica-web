import { describe, it, expect } from 'vitest';
import { mascaraCnpj, mascaraCpf, mascaraTelefone, cpfValido, centavosDaMoeda } from './format';

// Banca de revisão 28/11 (testador). Os casos com `it.fails` mostram bugs ainda
// abertos: quando o bug for corrigido, o teste passa e o `it.fails` acusa erro.
// Aí é só trocar por `it`.

describe('cpfValido', () => {
  it('aceita CPFs válidos, com ou sem pontuação', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('111.444.777-35')).toBe(true);
  });

  it('recusa dígito verificador errado', () => {
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.444.777-36')).toBe(false);
  });

  it('recusa sequências de dígitos iguais', () => {
    for (let d = 0; d <= 9; d++) expect(cpfValido(String(d).repeat(11))).toBe(false);
  });

  it('recusa tamanho errado e entrada vazia', () => {
    expect(cpfValido('')).toBe(false);
    expect(cpfValido('5299822472')).toBe(false);
    expect(cpfValido('529982247250')).toBe(false);
  });
});

describe('mascaraCnpj', () => {
  it('formata o CNPJ completo e corta acima de 14 dígitos', () => {
    expect(mascaraCnpj('12345678000190')).toBe('12.345.678/0001-90');
    expect(mascaraCnpj('12.345.678/0001-9099')).toBe('12.345.678/0001-90');
  });

  it('formata enquanto digita', () => {
    expect(mascaraCnpj('12')).toBe('12');
    expect(mascaraCnpj('123')).toBe('12.3');
    expect(mascaraCnpj('123456')).toBe('12.345.6');
    expect(mascaraCnpj('123456780')).toBe('12.345.678/0');
    expect(mascaraCnpj('')).toBe('');
  });
});

describe('mascaraCpf', () => {
  it('formata o CPF completo e corta acima de 11 dígitos', () => {
    expect(mascaraCpf('52998224725')).toBe('529.982.247-25');
    expect(mascaraCpf('5299822472599')).toBe('529.982.247-25');
  });

  it('formata com 9 dígitos (sem o verificador)', () => {
    expect(mascaraCpf('529982247')).toBe('529.982.247');
  });

  // T5: a máscara só entra a partir de 9 dígitos e "pula" de uma vez.
  it('formata enquanto digita, desde os primeiros dígitos (T5)', () => {
    expect(mascaraCpf('5299')).toBe('529.9');
    expect(mascaraCpf('529982')).toBe('529.982');
    expect(mascaraCpf('5299822')).toBe('529.982.2');
  });
});

describe('mascaraTelefone', () => {
  it('formata celular e fixo completos', () => {
    expect(mascaraTelefone('11987654321')).toBe('(11) 98765-4321');
    expect(mascaraTelefone('1133334444')).toBe('(11) 3333-4444');
  });

  // T6: com poucos dígitos a máscara não aparece.
  it('formata enquanto digita, desde os primeiros dígitos (T6)', () => {
    expect(mascaraTelefone('129')).toBe('(12) 9');
    expect(mascaraTelefone('12987')).toBe('(12) 987');
  });
});

describe('centavosDaMoeda', () => {
  it('lê só os dígitos como centavos', () => {
    expect(centavosDaMoeda('R$ 1.234,56')).toBe(123456);
    expect(centavosDaMoeda('')).toBe(0);
  });

  // T7: sem limite de dígitos, um número enorme perde precisão.
  it('não aceita mais dígitos do que um número seguro comporta (T7)', () => {
    expect(Number.isSafeInteger(centavosDaMoeda('9'.repeat(25)))).toBe(true);
  });
});
