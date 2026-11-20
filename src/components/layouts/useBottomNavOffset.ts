import { useCallback, useRef } from 'react';

/**
 * Publica a altura da navegação inferior em `--bottom-nav-h` (no <html>),
 * para a <StickyActionBar> parar logo acima dela em vez de ficar por baixo.
 * Uso: `<nav ref={useBottomNavOffset()} …>`.
 */
export function useBottomNavOffset() {
  const obs = useRef<ResizeObserver | null>(null);
  return useCallback((el: HTMLElement | null) => {
    const root = document.documentElement;
    obs.current?.disconnect();
    obs.current = null;
    if (!el) {
      root.style.removeProperty('--bottom-nav-h');
      return;
    }
    const publish = () => root.style.setProperty('--bottom-nav-h', `${el.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver !== 'undefined') {
      obs.current = new ResizeObserver(publish);
      obs.current.observe(el);
    }
  }, []);
}
