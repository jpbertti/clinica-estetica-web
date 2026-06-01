import { describe, it, expect } from 'vitest';
import { compute } from './computed';

describe('compute IMC', () => {
  it('calcula o IMC a partir de peso e altura', () => {
    expect(compute('imc', { peso: 70, altura: 1.75 })).toBe(22.9);
  });

  it('aceita altura com vírgula (string)', () => {
    expect(compute('imc', { peso: 60, altura: '1,60' })).toBe(23.4);
  });

  it('retorna null sem peso ou altura', () => {
    expect(compute('imc', { peso: 70 })).toBeNull();
    expect(compute('imc', {})).toBeNull();
  });
});

describe('compute classificação do IMC', () => {
  const classe = (peso: number, altura: number) => compute('imc_classe', { peso, altura });

  it('classifica nas faixas corretas (fronteiras)', () => {
    expect(classe(40, 1.6)).toBe('Abaixo do peso'); // 15.6
    expect(classe(56.32, 1.6)).toBe('Peso saudável'); // ~22 (>=18.5, <25)
    expect(classe(64, 1.6)).toBe('Sobrepeso'); // 25.0
    expect(classe(77, 1.6)).toBe('Obesidade grau I'); // 30.1
    expect(classe(90, 1.6)).toBe('Obesidade grau II'); // 35.2
    expect(classe(110, 1.6)).toBe('Obesidade grau III'); // 42.9
  });

  it('retorna null sem dados', () => {
    expect(classe(0, 0)).toBeNull();
  });
});
