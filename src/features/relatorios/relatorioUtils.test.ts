import { describe, expect, it } from 'vitest';
import { weekdayShortLabels } from './relatorioUtils';

describe('dias da semana do gráfico de pico', () => {
  it('em caixa de frase e sem ponto: "Seg", não "SEG."', () => {
    const dias = weekdayShortLabels('pt-BR');
    expect(dias[1]).toBe('Seg');
    expect(dias.every((d) => !d.endsWith('.') && d[0] === d[0].toUpperCase() && d.slice(1) === d.slice(1).toLowerCase())).toBe(true);
  });
});
