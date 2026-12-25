// T-14: o último dia da promoção vale inteiro no horário de São Paulo.
import { describe, expect, it } from 'vitest';
import { isPromoVigente } from '@/types/models';
import { diaDaPromocao, fimDaPromocao, inicioDaPromocao } from './promocao';

describe('prazo da promoção', () => {
  it('o dia vira o começo e o fim do dia em São Paulo', () => {
    expect(inicioDaPromocao('2026-12-20')).toBe('2026-12-20T00:00:00-03:00');
    expect(fimDaPromocao('2026-12-31')).toBe('2026-12-31T23:59:59-03:00');
  });

  it('sem data ou já com hora, passa como veio', () => {
    expect(fimDaPromocao(null)).toBeNull();
    expect(fimDaPromocao(undefined)).toBeUndefined();
    expect(fimDaPromocao('2027-01-01T02:59:59+00:00')).toBe('2027-01-01T02:59:59+00:00');
  });

  it('o formulário mostra o mesmo dia que foi escolhido, mesmo com o banco em UTC', () => {
    expect(diaDaPromocao('2027-01-01T02:59:59+00:00')).toBe('2026-12-31');
    expect(diaDaPromocao('2026-12-20T03:00:00+00:00')).toBe('2026-12-20');
    expect(diaDaPromocao('2026-12-20')).toBe('2026-12-20');
    expect(diaDaPromocao(null)).toBe('');
  });

  it('vale às 22h do último dia e não vale no dia seguinte', () => {
    const fim = fimDaPromocao('2026-12-31');
    expect(isPromoVigente(100, 80, null, fim, new Date('2026-12-31T22:00:00-03:00'))).toBe(true);
    expect(isPromoVigente(100, 80, null, fim, new Date('2027-01-02T00:30:00-03:00'))).toBe(false);
  });
});
