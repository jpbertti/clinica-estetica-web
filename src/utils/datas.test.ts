// Fuso de São Paulo: o bug de "um dia antes" só aparece em fuso negativo.
process.env.TZ = 'America/Sao_Paulo';

import { describe, it, expect } from 'vitest';
import { dataBR, dataHoraBR, horaBR, dataCurta, dataHoraCurta, parseData } from './format';

describe('datas no fuso de São Paulo', () => {
  it('o teste roda mesmo no fuso de São Paulo', () => {
    // 19/11/2026 00:00 UTC é 18/11 21:00 em São Paulo (UTC-3).
    expect(new Date('2026-11-19T00:00:00Z').getHours()).toBe(21);
  });

  it('parseData lê data pura como meia-noite local', () => {
    const d = parseData('2026-11-19');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 10, 19, 0]);
  });

  it('dataBR mostra o dia certo para data pura e para data com hora', () => {
    expect(dataBR('2026-11-19')).toBe('19/11/2026');
    expect(dataBR('2026-11-19T15:30:00-03:00')).toBe('19/11/2026');
  });

  it('dataBR converte horário UTC para o dia de São Paulo', () => {
    expect(dataBR('2026-11-19T01:00:00Z')).toBe('18/11/2026');
  });

  it('dataHoraBR e horaBR com data e hora', () => {
    expect(dataHoraBR('2026-11-19T15:30:00-03:00')).toBe('19/11/2026, 15:30');
    expect(horaBR('2026-11-19T15:30:00-03:00')).toBe('15:30');
  });

  it('dataCurta e dataHoraCurta', () => {
    expect(dataCurta('2026-11-19')).toBe('19 de nov de 2026');
    expect(dataHoraCurta('2026-11-19T14:12:00-03:00')).toBe('19 de nov de 2026 · 14:12');
  });

  it('entradas vazias viram texto vazio', () => {
    expect(dataBR(null)).toBe('');
    expect(dataHoraBR(undefined)).toBe('');
    expect(horaBR('')).toBe('');
  });

  // T4: dataHoraBR usa `new Date(str)`, que lê data pura como meia-noite UTC
  // e mostra o dia anterior. Hoje só recebe data com hora, mas é um bug latente.
  it('dataHoraBR lê data pura no dia certo (T4)', () => {
    expect(dataHoraBR('2026-11-19')).toBe('19/11/2026, 00:00');
  });
});
