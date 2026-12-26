import { useCallback, useState } from 'react';
import { FalhaAoCarregar } from '@/lib/falhaAoCarregar';

/**
 * Para telas que leem num `useEffect`: `catch (e) { falhou(e) }` troca a tela pelo
 * aviso com "Tentar de novo" (LimiteDaPagina), em vez de um formulário vazio que,
 * salvo, apagaria o que está gravado.
 */
export function useFalhaAoCarregar(): (e: unknown) => void {
  const [, lancar] = useState<null>(null);
  return useCallback((e: unknown) => {
    lancar(() => {
      throw new FalhaAoCarregar(e);
    });
  }, []);
}
