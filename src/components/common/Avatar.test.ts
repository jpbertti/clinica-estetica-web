import { describe, it, expect } from 'vitest';
import { iniciais } from './Avatar';

describe('iniciais', () => {
  it('nome composto: a primeira letra de cada um dos dois primeiros nomes', () => {
    expect(iniciais('João Pedro')).toBe('JP');
    expect(iniciais('joão pedro silva')).toBe('JP');
    expect(iniciais('Admin Espaço Bella Estética')).toBe('AE');
  });
  it('pula as ligações do nome (da, de, do, dos, das, e)', () => {
    expect(iniciais('Maria da Silva')).toBe('MS');
    expect(iniciais('Ana e Bia')).toBe('AB');
  });
  it('um nome só: uma letra; vazio: nada', () => {
    expect(iniciais('Mariana')).toBe('M');
    expect(iniciais('  ')).toBe('');
    expect(iniciais(null)).toBe('');
  });
});
