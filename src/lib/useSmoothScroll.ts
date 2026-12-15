import { useEffect } from 'react';
import type { Movimento } from '@/lib/movimento';
import { captureError } from '@/lib/monitoring';

/**
 * Scroll suave (Lenis) dirigido pelo ticker do GSAP — para páginas que rolam na
 * janela (ex.: landing). NÃO ativa no mobile/toque (lá o scroll nativo é
 * melhor). É desligado no unmount.
 *
 * Recebe o GSAP de `useMovimento` e só baixa o Lenis depois que ele chegou,
 * ou seja, depois do primeiro desenho (auditoria 12/12, 10.26).
 *
 * Obs.: não usar nos shells do app (admin/profissional/cliente), que rolam em
 * contêineres internos — o Lenis controla a rolagem da janela.
 */
export function useSmoothScroll(mov: Movimento | null) {
  useEffect(() => {
    if (!mov || typeof window === 'undefined') return;
    const skip =
      window.matchMedia('(max-width: 767px)').matches ||
      window.matchMedia('(pointer: coarse)').matches;
    if (skip) return;

    const { gsap, ScrollTrigger } = mov;
    let desligar: (() => void) | null = null;
    let vivo = true;
    Promise.all([import('lenis'), import('lenis/dist/lenis.css')])
      .then(([{ default: Lenis }]) => {
        if (!vivo) return;
        const lenis = new Lenis({
          duration: 1.6,
          smoothWheel: true,
          // rola suavemente ao clicar em âncoras (#recursos, #planos, ...)
          anchors: true,
          // deixa gestos horizontais chegarem a scrollers aninhados
          // (ex.: carrossel de recursos entre 768-1023px) em vez de engoli-los
          allowNestedScroll: true,
        });

        // Mantém o ScrollTrigger em sincronia com o scroll suavizado do Lenis
        // (pin/scrub da landing dependem disso).
        lenis.on('scroll', ScrollTrigger.update);

        const onTick = (time: number) => lenis.raf(time * 1000);
        gsap.ticker.add(onTick);
        gsap.ticker.lagSmoothing(0);

        desligar = () => {
          gsap.ticker.remove(onTick);
          // lagSmoothing(0) é global e só faz sentido enquanto o Lenis dirige o
          // ticker; restaura o padrão documentado do gsap ao sair.
          gsap.ticker.lagSmoothing(500, 33);
          lenis.destroy();
        };
      })
      // Sem o Lenis a rolagem fica a nativa: só registra.
      .catch((e) => captureError(e, { onde: 'landing.lenis' }));

    return () => {
      vivo = false;
      desligar?.();
    };
  }, [mov]);
}
