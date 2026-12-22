// 12.5: o índice de satisfação (% de nota 5 − % de notas 1 a 3), a média, a
// distribuição e o link de avaliação no Google.
import { describe, expect, it } from 'vitest';
import {
  arredondar,
  pctNota,
  resumoDasNotas,
  somarLinhas,
  textoIndice,
  textoMedia,
  validarLinkGoogle,
  type LinhaSatisfacao,
} from './satisfacao';

describe('índice de satisfação', () => {
  it('nota 5 soma, de 1 a 3 tira, 4 só conta no total', () => {
    // 20 avaliações: 14 com nota 5 (70%) e 2 de 1 a 3 (10%) = 60.
    const notas = [...Array(14).fill(5), ...Array(4).fill(4), 3, 1];
    expect(resumoDasNotas(notas)).toEqual({
      total: 20,
      media: 4.5,
      notas: [1, 0, 1, 4, 14],
      indice: 60,
    });
  });

  it('só reclamações dá −100; só notas 4 dá 0; sem avaliação não tem índice', () => {
    expect(resumoDasNotas([1, 2, 3]).indice).toBe(-100);
    expect(resumoDasNotas([4, 4]).indice).toBe(0);
    expect(resumoDasNotas([])).toEqual({ total: 0, media: null, notas: [0, 0, 0, 0, 0], indice: null });
  });

  it('arredonda como o banco: o meio vai para longe do zero', () => {
    expect(arredondar(12.5)).toBe(13);
    expect(arredondar(-12.5)).toBe(-13);
    expect(arredondar(-12.4)).toBe(-12);
    // 8 avaliações: 1 nota 5 e 2 baixas = −12,5 → −13.
    expect(resumoDasNotas([5, 4, 4, 4, 4, 4, 3, 2]).indice).toBe(-13);
  });

  it('notas fora de 1 a 5 são ignoradas', () => {
    expect(resumoDasNotas([5, 0, 6, Number.NaN]).total).toBe(1);
  });

  it('soma as linhas por profissional do banco', () => {
    const linha = (notas: LinhaSatisfacao['notas']): LinhaSatisfacao => ({
      profissionalId: 'p',
      profissionalNome: 'P',
      total: notas.reduce((a, b) => a + b, 0),
      media: 0,
      notas,
      indice: 0,
    });
    expect(somarLinhas([linha([1, 0, 0, 1, 2]), linha([0, 0, 1, 0, 1])])).toEqual({
      total: 6,
      // (1 + 3 + 4 + 5 × 3) / 6
      media: 23 / 6,
      notas: [1, 0, 1, 1, 3],
      indice: 17,
    });
    expect(somarLinhas([]).indice).toBeNull();
  });

  it('textos: sinal no índice, vírgula na média, traço sem avaliação', () => {
    expect(textoIndice(60)).toBe('+60');
    expect(textoIndice(-20)).toBe('−20');
    expect(textoIndice(0)).toBe('0');
    expect(textoIndice(null)).toBe('–');
    expect(textoMedia(4.567, 'pt-BR')).toBe('4,6');
    expect(textoMedia(4.567, 'en-US')).toBe('4.6');
    expect(textoMedia(null, 'pt-BR')).toBe('–');
    expect(pctNota(14, 20)).toBe(70);
    expect(pctNota(1, 3)).toBe(33);
    expect(pctNota(0, 0)).toBe(0);
  });
});

describe('link de avaliação no Google', () => {
  it('vazio vale (sem convite); só https:// sem espaços, até 500 caracteres', () => {
    expect(validarLinkGoogle('   ')).toBe('vazio');
    expect(validarLinkGoogle(' https://g.page/r/abc/review ')).toBe('ok');
    expect(validarLinkGoogle('http://g.page/r/abc/review')).toBe('invalido');
    expect(validarLinkGoogle('g.page/r/abc')).toBe('invalido');
    expect(validarLinkGoogle('https://g.page/r/a b')).toBe('invalido');
    expect(validarLinkGoogle(`https://${'a'.repeat(493)}`)).toBe('invalido');
    expect(validarLinkGoogle('javascript:alert(1)')).toBe('invalido');
  });
});
