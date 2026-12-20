type Retangulo = { top: number; bottom: number; right: number };
type Tela = { largura: number; altura: number };
export type PosicaoMenu = { top?: number; bottom?: number; right: number; maxAltura: number };

const FOLGA = 4;
const MARGEM = 8;
const ALTURA_MINIMA = 120;

/**
 * Onde abrir o menu de ações de um botão: para o lado (abaixo ou acima) com
 * mais espaço, com a altura limitada ao que sobra até a borda. Assim ele fica
 * inteiro na tela em qualquer posição do botão (rolando por dentro se preciso).
 */
export function posicaoDoMenu(r: Retangulo, tela: Tela): PosicaoMenu {
  const right = Math.max(MARGEM, tela.largura - r.right);
  const abaixo = tela.altura - r.bottom - FOLGA - MARGEM;
  const acima = r.top - FOLGA - MARGEM;
  if (abaixo >= acima) {
    return { top: r.bottom + FOLGA, right, maxAltura: Math.max(ALTURA_MINIMA, abaixo) };
  }
  return { bottom: tela.altura - r.top + FOLGA, right, maxAltura: Math.max(ALTURA_MINIMA, acima) };
}
