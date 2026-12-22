// Menu "Ações" da agenda: abre para o lado com mais espaço e nunca passa da
// borda da tela (a altura fica limitada ao espaço que sobra).
import { describe, expect, it } from 'vitest';
import { posicaoDoMenu } from './posicaoMenu';

const TELA = { largura: 1200, altura: 800 };
const botao = (top: number, right = 1100) => ({ top, bottom: top + 28, right });

describe('posicaoDoMenu', () => {
  it('botão no alto: abre para baixo, com a altura do espaço abaixo', () => {
    expect(posicaoDoMenu(botao(100), TELA)).toEqual({ top: 132, right: 100, maxAltura: 800 - 132 - 8 });
  });

  it('botão no fim da tela: abre para cima, sem passar do topo', () => {
    expect(posicaoDoMenu(botao(700), TELA)).toEqual({ bottom: 104, right: 100, maxAltura: 700 - 4 - 8 });
  });

  it('botão no meio, mais espaço acima: abre para cima', () => {
    const p = posicaoDoMenu(botao(450), TELA);
    expect(p.bottom).toBe(354);
    expect(p.maxAltura).toBe(450 - 12);
  });

  it('botão colado na direita: o menu não sai pela borda', () => {
    expect(posicaoDoMenu(botao(100, 1200), TELA).right).toBe(8);
  });

  it('botão perto da esquerda (celular): o menu não sai pela borda esquerda', () => {
    // Tela de 390 px, botão terminando em 160 px: alinhado pela direita, o menu
    // de 224 px começaria em -64. Ele encosta a 8 px da borda esquerda.
    const p = posicaoDoMenu({ top: 300, bottom: 328, right: 160 }, { largura: 390, altura: 844 });
    expect(390 - p.right - 224).toBe(8);
  });

  it('tela mais estreita que o menu: fica a 8 px da direita', () => {
    expect(posicaoDoMenu({ top: 100, bottom: 128, right: 100 }, { largura: 200, altura: 600 }).right).toBe(8);
  });

  it('tela baixa: a altura nunca fica abaixo de 120', () => {
    expect(posicaoDoMenu({ top: 60, bottom: 88, right: 300 }, { largura: 400, altura: 150 }).maxAltura).toBe(120);
  });
});
