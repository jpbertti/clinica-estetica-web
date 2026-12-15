// Fluxo de caixa (item 11.1.3): janela do período e agrupamento dos dias em
// dia, semana (de segunda a domingo, cortada no mês) ou mês.
import { describe, expect, it } from 'vitest';
import { agruparFluxo, janelaFluxo, moverJanela, totaisFluxo, type DiaFluxo } from './fluxo';

const dia = (d: string, p: Partial<DiaFluxo> = {}): DiaFluxo => ({
  dia: d,
  entradas: 0,
  saidas: 0,
  entradasPrevistas: 0,
  saidasPrevistas: 0,
  ...p,
});

describe('janela', () => {
  it('dia e semana olham o mês; mês olha o ano', () => {
    expect(janelaFluxo('dia', '2026-12-15')).toEqual({ de: '2026-12-01', ate: '2026-12-31' });
    expect(janelaFluxo('semana', '2027-02-10')).toEqual({ de: '2027-02-01', ate: '2027-02-28' });
    expect(janelaFluxo('mes', '2026-12-15')).toEqual({ de: '2026-01-01', ate: '2026-12-31' });
  });

  it('as setas andam um mês (dia, semana) ou um ano (mês)', () => {
    expect(moverJanela('dia', '2026-12-15', 1)).toBe('2027-01-01');
    expect(moverJanela('semana', '2026-01-31', -1)).toBe('2025-12-01');
    expect(moverJanela('mes', '2026-12-15', -1)).toBe('2025-01-01');
  });
});

describe('agrupar', () => {
  // Dezembro de 2026: dia 1 é terça.
  const dias = Array.from({ length: 31 }, (_, i) => {
    const d = `2026-12-${String(i + 1).padStart(2, '0')}`;
    return dia(d, { entradas: i === 0 ? 100 : 0, saidas: i === 6 ? 40 : 0, entradasPrevistas: i === 30 ? 70 : 0 });
  });

  it('por dia: um período por dia', () => {
    const g = agruparFluxo(dias, 'dia', 'pt-BR');
    expect(g).toHaveLength(31);
    expect(g[0]).toMatchObject({ rotulo: '01', entradas: 100 });
  });

  it('por semana: de segunda a domingo, cortada no mês', () => {
    const g = agruparFluxo(dias, 'semana', 'pt-BR');
    expect(g.map((p) => p.rotulo)).toEqual(['01–06', '07–13', '14–20', '21–27', '28–31']);
    expect(g[0]).toMatchObject({ entradas: 100, saidas: 0 });
    expect(g[1]).toMatchObject({ saidas: 40 });
    expect(g[4]).toMatchObject({ entradasPrevistas: 70 });
  });

  it('por mês: um período por mês, com o nome curto', () => {
    const ano = [dia('2026-01-05', { entradas: 10 }), dia('2026-01-20', { entradas: 5 }), dia('2026-02-01', { saidas: 3 })];
    const g = agruparFluxo(ano, 'mes', 'pt-BR');
    expect(g.map((p) => p.rotulo)).toEqual(['jan', 'fev']);
    expect(g[0].entradas).toBe(15);
  });

  it('totais e saldos', () => {
    expect(totaisFluxo(dias)).toEqual({
      entradas: 100,
      saidas: 40,
      saldo: 60,
      entradasPrevistas: 70,
      saidasPrevistas: 0,
      saldoPrevisto: 70,
    });
  });
});
