import { useEffect, useState } from 'react';
import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger as ScrollTriggerT } from 'gsap/ScrollTrigger';
import { captureError } from '@/lib/monitoring';

/** GSAP com o ScrollTrigger já registrado. */
export interface Movimento {
  gsap: typeof Gsap;
  ScrollTrigger: typeof ScrollTriggerT;
}

let carga: Promise<Movimento> | null = null;

/** Baixa o GSAP e o ScrollTrigger uma vez só (auditoria 12/12, 10.26). */
export function carregarMovimento(): Promise<Movimento> {
  carga ??= Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([g, s]) => {
    g.gsap.registerPlugin(s.ScrollTrigger);
    return { gsap: g.gsap, ScrollTrigger: s.ScrollTrigger };
  });
  return carga;
}

/**
 * Roda `fn` depois que a página foi desenhada e o quadro chegou à tela: dois
 * quadros e uma folga curta. Sem a folga, um trabalho longo logo em seguida
 * segurava a apresentação do primeiro quadro (e o LCP) até terminar.
 * Devolve o cancelamento.
 */
export function depoisDoDesenho(fn: () => void, folgaMs = 150): () => void {
  let quadro = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  quadro = requestAnimationFrame(() => {
    quadro = requestAnimationFrame(() => {
      timer = setTimeout(fn, folgaMs);
    });
  });
  return () => {
    cancelAnimationFrame(quadro);
    clearTimeout(timer);
  };
}

/**
 * O GSAP para os efeitos da landing, ou null enquanto não chegou.
 *
 * A página é desenhada primeiro, sem efeito nenhum; só então o GSAP baixa e os
 * efeitos de rolagem são montados. Antes, montar os ScrollTriggers no primeiro
 * desenho forçava o layout da página inteira e segurava o título por segundos
 * num celular lento. Quem usa: `useLayoutEffect(() => { if (!mov) return; ... }, [mov])`.
 */
export function useMovimento(): Movimento | null {
  const [mov, setMov] = useState<Movimento | null>(null);
  useEffect(() => {
    let vivo = true;
    const cancelar = depoisDoDesenho(() => {
      carregarMovimento()
        .then((m) => {
          if (vivo) setMov(m);
        })
        // Sem o GSAP a página fica parada, mas inteira: só registra.
        .catch((e) => captureError(e, { onde: 'landing.movimento' }));
    });
    return () => {
      vivo = false;
      cancelar();
    };
  }, []);
  return mov;
}
