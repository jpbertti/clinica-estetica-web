import { useCallback, useEffect, useRef } from 'react';

/** Distância mínima na horizontal para valer como troca de aba. */
const DISTANCIA = 70;
/** Toques que começam colados na borda ficam para o "voltar" do sistema (iOS/Android). */
const BORDA = 24;
/** Quanto andar antes de decidir se o gesto é horizontal ou vertical. */
const DECIDIR = 10;
/** Quanto o conteúdo acompanha o dedo (fração do arrasto) e o máximo, em px. */
const ACOMPANHA = 0.35;
const ACOMPANHA_MAX = 80;

/**
 * Marca uma área que troca as próprias abas pelo arrasto: quem estiver por fora
 * (ex.: a barra de baixo) não reage a toques que começam dentro dela.
 */
export const ATRIBUTO_ARRASTO = 'data-abas-arrasto';

const reduzirMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** O toque começou em algo que já usa o arrasto lateral (carrossel, tabela larga, campo, controle)? */
function temArrastoProprio(alvo: EventTarget | null, limite: HTMLElement) {
  for (let el = alvo instanceof Element ? alvo : null; el && el !== limite; el = el.parentElement) {
    if (el.closest('input, textarea, select, [contenteditable="true"], [data-sem-arrasto]')) return true;
    if (el.hasAttribute(ATRIBUTO_ARRASTO)) return true;
    if (el.scrollWidth > el.clientWidth + 1) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

/**
 * Celular: arrastar a área para o lado troca de aba (para a esquerda → próxima;
 * para a direita → anterior). O conteúdo acompanha um pouco o dedo e, depois da
 * troca, entra deslizando do lado certo. `indice` negativo desliga o gesto.
 * Uso: `<div ref={useArrastarLateral({ total, indice, ir, ativo })}>…</div>`.
 */
export function useArrastarLateral({
  total,
  indice,
  ir,
  ativo = true,
}: {
  total: number;
  indice: number;
  ir: (i: number) => void;
  ativo?: boolean;
}) {
  const elRef = useRef<HTMLElement | null>(null);
  const limpar = useRef<(() => void) | null>(null);
  /** Direção da última troca por arrasto, para a animação de entrada. */
  const entrada = useRef<1 | -1 | 0>(0);

  // Estado que o listener lê sem precisar ser recriado a cada render.
  const atual = useRef({ total, indice, ir, ativo });
  atual.current = { total, indice, ir, ativo };

  useEffect(() => {
    const el = elRef.current;
    const dir = entrada.current;
    entrada.current = 0;
    if (!el || !dir || reduzirMovimento() || typeof el.animate !== 'function') return;
    el.animate(
      [
        { transform: `translateX(${dir * 48}px)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [indice]);

  return useCallback((el: HTMLElement | null) => {
    limpar.current?.();
    limpar.current = null;
    elRef.current = el;
    if (!el) return;

    let x0 = 0;
    let y0 = 0;
    let dx = 0;
    /** null = ainda decidindo; true = arrasto lateral nosso; false = ignorar este toque. */
    let lateral: boolean | null = null;

    const soltar = (animado: boolean) => {
      if (!animado || reduzirMovimento()) {
        el.style.transform = '';
        el.style.opacity = '';
        el.style.transition = '';
        return;
      }
      el.style.transition = 'transform 200ms ease-out, opacity 200ms ease-out';
      el.style.transform = '';
      el.style.opacity = '';
      el.addEventListener('transitionend', () => (el.style.transition = ''), { once: true });
    };

    const inicio = (e: TouchEvent) => {
      lateral = false;
      dx = 0;
      if (e.touches.length !== 1 || !atual.current.ativo) return;
      if (window.matchMedia('(min-width: 768px)').matches) return;
      if (atual.current.indice < 0) return;
      const t = e.touches[0];
      if (t.clientX < BORDA || t.clientX > window.innerWidth - BORDA) return;
      if (temArrastoProprio(e.target, el)) return;
      // Com um modal aberto (dentro da página ou num portal), o arrasto não troca a aba:
      // a tela de trás sairia e levaria o modal junto.
      if (document.querySelector('[aria-modal="true"]')) return;
      x0 = t.clientX;
      y0 = t.clientY;
      lateral = null;
    };

    const mover = (e: TouchEvent) => {
      if (lateral === false) return;
      const t = e.touches[0];
      dx = t.clientX - x0;
      const dy = t.clientY - y0;
      if (lateral === null) {
        if (Math.abs(dx) < DECIDIR && Math.abs(dy) < DECIDIR) return;
        lateral = Math.abs(dx) > Math.abs(dy) * 1.5;
        if (!lateral) return;
      }
      if (reduzirMovimento()) return;
      // Sem aba daquele lado: resiste mais, para mostrar que acabou.
      const { indice: i, total: n } = atual.current;
      const temDestino = dx < 0 ? i < n - 1 : i > 0;
      const desloc = Math.max(-ACOMPANHA_MAX, Math.min(ACOMPANHA_MAX, dx * (temDestino ? ACOMPANHA : 0.1)));
      el.style.transition = 'none';
      el.style.transform = `translateX(${desloc}px)`;
      el.style.opacity = temDestino ? String(1 - Math.abs(desloc) / (ACOMPANHA_MAX * 3)) : '';
    };

    const fim = () => {
      if (!lateral) {
        lateral = false;
        return;
      }
      lateral = false;
      const { indice: i, total: n, ir: trocar } = atual.current;
      const destino = dx < 0 ? i + 1 : i - 1;
      if (Math.abs(dx) < DISTANCIA || destino < 0 || destino >= n) return soltar(true);
      soltar(false);
      entrada.current = dx < 0 ? 1 : -1;
      trocar(destino);
    };

    const cancelar = () => {
      if (lateral) soltar(true);
      lateral = false;
    };

    el.addEventListener('touchstart', inicio, { passive: true });
    el.addEventListener('touchmove', mover, { passive: true });
    el.addEventListener('touchend', fim);
    el.addEventListener('touchcancel', cancelar);
    limpar.current = () => {
      el.removeEventListener('touchstart', inicio);
      el.removeEventListener('touchmove', mover);
      el.removeEventListener('touchend', fim);
      el.removeEventListener('touchcancel', cancelar);
    };
  }, []);
}
