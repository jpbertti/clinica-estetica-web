// Fuso de São Paulo: o bug de "um dia antes" só aparece em fuso negativo.
process.env.TZ = 'America/Sao_Paulo';

import { describe, it, expect } from 'vitest';
import { dateBR, dateTimeBR, timeBR, dataCurta, dataHoraCurta, parseData } from './format';

describe('datas no fuso de São Paulo', () => {
  it('o teste roda mesmo no fuso de São Paulo', () => {
    // 19/11/2026 00:00 UTC é 18/11 21:00 em São Paulo (UTC-3).
    expect(new Date('2026-11-19T00:00:00Z').getHours()).toBe(21);
  });

  it('parseData lê data pura como meia-noite local', () => {
    const d = parseData('2026-11-19');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 10, 19, 0]);
  });

  it('dateBR mostra o dia certo para data pura e para data com hora', () => {
    expect(dateBR('2026-11-19')).toBe('19/11/2026');
    expect(dateBR('2026-11-19T15:30:00-03:00')).toBe('19/11/2026');
  });

  it('dateBR converte horário UTC para o dia de São Paulo', () => {
    expect(dateBR('2026-11-19T01:00:00Z')).toBe('18/11/2026');
  });

  it('dateTimeBR e timeBR com data e hora', () => {
    expect(dateTimeBR('2026-11-19T15:30:00-03:00')).toBe('19/11/2026, 15:30');
    expect(timeBR('2026-11-19T15:30:00-03:00')).toBe('15:30');
  });

  it('dataCurta e dataHoraCurta', () => {
    expect(dataCurta('2026-11-19')).toBe('19 de nov de 2026');
    expect(dataHoraCurta('2026-11-19T14:12:00-03:00')).toBe('19 de nov de 2026 · 14:12');
  });

  it('entradas vazias viram texto vazio', () => {
    expect(dateBR(null)).toBe('');
    expect(dateTimeBR(undefined)).toBe('');
    expect(timeBR('')).toBe('');
  });

  // T4: dateTimeBR usa `new Date(str)`, que lê data pura como meia-noite UTC
  // e mostra o dia anterior. Hoje só recebe data com hora, mas é um bug latente.
  it.fails('dateTimeBR lê data pura no dia certo (T4)', () => {
    expect(dateTimeBR('2026-11-19')).toBe('19/11/2026, 00:00');
  });
});
