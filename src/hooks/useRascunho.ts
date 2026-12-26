import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useT } from '@/i18n';
import { apagarRascunho, chaveRascunho, guardarRascunho, lerRascunho } from '@/lib/rascunho';
import { useAuth } from '@/stores/auth';
import { useEvento } from './useEvento';

const ESPERA_MS = 400;

export interface Rascunho {
  /** Há algo digitado que ainda não foi salvo. */
  sujo: boolean;
  /** O formulário abriu com o que tinha ficado sem salvar. */
  recuperado: boolean;
  /** Volta ao que está salvo e esquece o rascunho. */
  descartar: () => void;
  /** Chame assim que salvar (antes de navegar) ou ao cancelar a edição. */
  concluir: () => void;
  /** Dá para sair agora sem perder nada? Lido na hora de navegar. */
  podeSair: () => boolean;
}

/**
 * Guarda sozinho o que a pessoa digita e devolve ao abrir de novo (T-29).
 * `tela` nula: o formulário não está pronto ou não está em edição.
 * `base` é o que está salvo; `valor`, o que está na tela.
 */
export function useRascunho<T>({ tela, base, valor, aplicar }: {
  tela: string | null;
  base: T;
  valor: T;
  aplicar: (v: T) => void;
}): Rascunho {
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const chave = tela && userId ? chaveRascunho(userId, clinicaId, tela) : null;
  const baseTxt = JSON.stringify(base);
  const valorTxt = JSON.stringify(valor);
  const sujo = !!chave && baseTxt !== valorTxt;

  const aberto = useRef<string | null>(null);
  const espera = useRef<number | undefined>(undefined);
  const liberado = useRef(false);
  const [recuperado, setRecuperado] = useState(false);

  const gravar = useEvento(() => {
    window.clearTimeout(espera.current);
    if (chave && sujo && !liberado.current) guardarRascunho(chave, baseTxt, valor);
  });

  const sincronizar = useEvento(() => {
    if (!chave) return;
    liberado.current = false;
    if (aberto.current !== chave) {
      aberto.current = chave;
      const r = lerRascunho(chave, baseTxt);
      if (r === 'mudou') toast(t('rascunho.mudou'));
      else if (r) {
        aplicar(r.valor as T);
        setRecuperado(true);
        return;
      }
      setRecuperado(false);
    }
    if (sujo) espera.current = window.setTimeout(gravar, ESPERA_MS);
    else apagarRascunho(chave);
  });
  useEffect(() => {
    sincronizar();
    return () => window.clearTimeout(espera.current);
  }, [chave, baseTxt, valorTxt, sincronizar]);

  // Recarregar ou fechar: o navegador pergunta, e o que foi digitado já fica guardado.
  useEffect(() => {
    if (!sujo) return;
    const aoSair = (e: BeforeUnloadEvent) => {
      if (liberado.current) return;
      gravar();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', aoSair);
    window.addEventListener('pagehide', gravar);
    return () => {
      window.removeEventListener('beforeunload', aoSair);
      window.removeEventListener('pagehide', gravar);
    };
  }, [sujo, gravar]);

  const concluir = useEvento(() => {
    liberado.current = true;
    window.clearTimeout(espera.current);
    if (chave) apagarRascunho(chave);
    setRecuperado(false);
  });
  const descartar = useEvento(() => {
    concluir();
    aplicar(base);
  });
  const podeSair = useCallback(() => liberado.current, []);

  return { sujo, recuperado, descartar, concluir, podeSair };
}
