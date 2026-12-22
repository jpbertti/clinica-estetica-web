type Retangulo = { top: number; bottom: number; right: number };
type Tela = { largura: number; altura: number };
export type PosicaoMenu = { top?: number; bottom?: number; right: number; maxAltura: number };

const FOLGA = 4;
const MARGEM = 8;
const ALTURA_MINIMA = 120;
/** Largura do menu (`w-56`). */
export const LARGURA_MENU = 224;

/**
 * Onde abrir o menu de ações de um botão: para o lado (abaixo ou acima) com
 * mais espaço, com a altura limitada ao que sobra até a borda. Alinha pela
 * direita do botão, mas sem passar de nenhuma das bordas laterais (no celular,
 * o botão da primeira coluna fica perto da esquerda). Assim ele fica inteiro na
 * tela em qualquer posição do botão (rolando por dentro se preciso).
 */
export function posicaoDoMenu(r: Retangulo, tela: Tela, largura = LARGURA_MENU): PosicaoMenu {
  const semPassarDaEsquerda = tela.largura - largura - MARGEM;
  const right = Math.max(MARGEM, Math.min(tela.largura - r.right, semPassarDaEsquerda));
  const abaixo = tela.altura - r.bottom - FOLGA - MARGEM;
  const acima = r.top - FOLGA - MARGEM;
  if (abaixo >= acima) {
    return { top: r.bottom + FOLGA, right, maxAltura: Math.max(ALTURA_MINIMA, abaixo) };
  }
  return { bottom: tela.altura - r.top + FOLGA, right, maxAltura: Math.max(ALTURA_MINIMA, acima) };
}
