// Promoção cadastrada de 01/12 a 31/12 vale o dia 31 inteiro no Brasil.
// A data pura ("2026-12-31") lida como UTC virava 30/12 às 21h, e a promoção
// acabava um dia antes (mesmo erro corrigido na 6.7 para as datas mostradas).
process.env.TZ = 'America/Sao_Paulo';

import { describe, expect, it } from 'vitest';
import { isPromoVigente } from './models';

const vale = (agora: Date) => isPromoVigente(100, 80, '2026-12-01', '2026-12-31', agora);

describe('promoção vigente', () => {
  it('vale no último dia, até 23:59', () => {
    expect(vale(new Date(2026, 11, 31, 10, 0))).toBe(true);
    expect(vale(new Date(2026, 11, 31, 23, 59))).toBe(true);
  });

  it('acaba depois do último dia', () => {
    expect(vale(new Date(2027, 0, 1, 0, 1))).toBe(false);
  });

  it('começa à meia-noite do primeiro dia, não na noite anterior', () => {
    expect(vale(new Date(2026, 10, 30, 22, 0))).toBe(false);
    expect(vale(new Date(2026, 11, 1, 0, 1))).toBe(true);
  });

  it('sem preço menor, não é promoção', () => {
    expect(isPromoVigente(100, 100, null, null)).toBe(false);
    expect(isPromoVigente(100, null, null, null)).toBe(false);
  });
});
