import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Função estável que sempre chama a versão mais nova de `fn` (o `useEffectEvent`
 * do React 19, para o React 18). Serve para um efeito chamar `load()` e afins
 * sem disparar de novo a cada render: o efeito lista só o que deve fazê-lo rodar.
 *
 *   const carregar = useEvento(async () => { ...usa clinicaId, t, filtros... });
 *   useEffect(() => { carregar(); }, [clinicaId, carregar]);
 *
 * Não chame durante o render: a versão nova só vale depois do commit.
 */
export function useEvento<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
