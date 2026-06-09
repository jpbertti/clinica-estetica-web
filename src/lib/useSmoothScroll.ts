import { useEffect } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import 'lenis/dist/lenis.css';

/**
 * Scroll suave (Lenis) dirigido pelo ticker do GSAP — para páginas que rolam na
 * janela (ex.: landing). NÃO ativa no mobile/toque nem com `prefers-reduced-motion`
 * (lá o scroll nativo é melhor). É desligado no unmount.
 *
 * Obs.: não usar nos shells do app (admin/profissional/cliente), que rolam em
 * contêineres internos — o Lenis controla a rolagem da janela.
 */
export function useSmoothScroll() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const skip =
      window.matchMedia('(max-width: 767px)').matches ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (skip) return;

    const lenis = new Lenis({
      duration: 1.6,
      smoothWheel: true,
      // rola suavemente ao clicar em âncoras (#recursos, #planos, ...)
      anchors: true,
    });

    const onTick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
    };
  }, []);
}
