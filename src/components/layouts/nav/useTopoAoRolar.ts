import { useEffect, useState } from 'react';

/** Até onde o topo fica sempre à vista (px rolados). */
const PERTO_DO_TOPO = 64;
/** Quanto precisa rolar numa direção para trocar (evita piscar com o dedo parado). */
const LIMIAR = 8;
const CELULAR = '(max-width: 767px)';

/**
 * Topo do celular que some ao deslizar para baixo e volta ao deslizar para cima
 * (pedido do usuário, 24/12). No tablet e no computador o topo fica sempre.
 * Publica `--topo-visivel` no <html> (0px escondido; sem a variável, 4rem), para as
 * barras grudadas logo abaixo do topo subirem junto.
 */
export function useTopoAoRolar(): boolean {
  const [oculto, setOculto] = useState(false);

  useEffect(() => {
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia(CELULAR) : null;
    let ultimo = window.scrollY;
    let atual = false;
    const aplicar = (v: boolean) => {
      if (v === atual) return;
      atual = v;
      setOculto(v);
    };
    const medir = () => {
      const y = window.scrollY;
      if (!mq?.matches || y <= PERTO_DO_TOPO) {
        aplicar(false);
      } else if (y - ultimo > LIMIAR) {
        aplicar(true);
      } else if (ultimo - y > LIMIAR) {
        aplicar(false);
      } else {
        return; // movimento pequeno: guarda o ponto de partida
      }
      ultimo = y;
    };
    window.addEventListener('scroll', medir, { passive: true });
    mq?.addEventListener?.('change', medir);
    return () => {
      window.removeEventListener('scroll', medir);
      mq?.removeEventListener?.('change', medir);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (oculto) root.style.setProperty('--topo-visivel', '0px');
    else root.style.removeProperty('--topo-visivel');
    return () => {
      root.style.removeProperty('--topo-visivel');
    };
  }, [oculto]);

  return oculto;
}
