import { useSyncExternalStore } from 'react';

function assinar(avisar: () => void) {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

/** O aparelho está conectado? Muda sozinho quando a internet cai ou volta. */
export const useOnline = () => useSyncExternalStore(assinar, () => navigator.onLine !== false, () => true);
