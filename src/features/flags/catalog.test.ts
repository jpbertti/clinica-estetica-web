import { describe, expect, it } from 'vitest';
import { planHasFeature } from './catalog';

describe('recursos do plano por código (P-29)', () => {
  it('libera só o código que está no plano', () => {
    expect(planHasFeature(['pacotes_produtos'], 'pacotes_produtos')).toBe(true);
    expect(planHasFeature(['pacotes_produtos'], 'nfe')).toBe(false);
  });

  it('o texto da vitrine não libera nada', () => {
    expect(planHasFeature(['Acesso a todos os recursos', 'Pacotes e produtos'], 'pacotes_produtos')).toBe(false);
  });

  it('sem plano, nega', () => {
    expect(planHasFeature(null, 'nfe')).toBe(false);
    expect(planHasFeature([], 'nfe')).toBe(false);
  });
});
