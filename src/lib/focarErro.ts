/**
 * Leva a pessoa ao primeiro campo com erro depois de tentar salvar (P-18 da auditoria).
 * O campo se identifica por `aria-invalid="true"`; blocos sem um campo só (lista de itens,
 * formas de pagamento) usam `data-erro` no próprio aviso. Com uma janela aberta, só ela conta.
 */
const ALVO = '[aria-invalid="true"], [data-erro]';

export function focarPrimeiroErro(): void {
  // Espera a tela desenhar os erros antes de procurar.
  requestAnimationFrame(() => {
    const janelas = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    const raiz: ParentNode = janelas[janelas.length - 1] ?? document;
    const alvo = raiz.querySelector<HTMLElement>(ALVO);
    if (!alvo) return;
    // Centraliza: o topo e a barra de salvar são fixos e cobririam o campo.
    alvo.scrollIntoView?.({ block: 'center' });
    if (alvo.hasAttribute('data-erro')) alvo.tabIndex = -1;
    alvo.focus({ preventScroll: true });
  });
}
