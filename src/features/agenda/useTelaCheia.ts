// Abre e fecha a agenda em tela cheia. Ao abrir, a vista vira Grade e o filtro
// de status volta a "Todos" (a tela cheia não tem esses controles); ao fechar,
// os dois voltam como estavam. Onde o navegador deixa, pede também a tela cheia
// de verdade (some a barra do navegador); sair dela pelo navegador fecha a nossa.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Agenda, StatusFilter, ViewMode } from './useAgenda';

export function useTelaCheia(agenda: Pick<Agenda, 'viewMode' | 'setViewMode' | 'statusFilter' | 'setStatusFilter'>) {
  const [aberta, setAberta] = useState(false);
  const antes = useRef<{ vista: ViewMode; status: StatusFilter } | null>(null);
  const { viewMode, setViewMode, statusFilter, setStatusFilter } = agenda;

  const abrir = useCallback(() => {
    antes.current = { vista: viewMode, status: statusFilter };
    setViewMode('grid');
    setStatusFilter('todos');
    setAberta(true);
    const raiz = document.documentElement;
    if (raiz.requestFullscreen && !document.fullscreenElement) {
      raiz.requestFullscreen().catch(() => undefined);
    }
  }, [viewMode, statusFilter, setViewMode, setStatusFilter]);

  const fechar = useCallback(() => {
    setAberta(false);
    if (antes.current) {
      setViewMode(antes.current.vista);
      setStatusFilter(antes.current.status);
      antes.current = null;
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => undefined);
    }
  }, [setViewMode, setStatusFilter]);

  // Esc do navegador (ou o gesto de sair) encerra a tela cheia de verdade: fecha a nossa junto.
  useEffect(() => {
    if (!aberta) return;
    let entrou = !!document.fullscreenElement;
    const onMuda = () => {
      if (document.fullscreenElement) entrou = true;
      else if (entrou) fechar();
    };
    document.addEventListener('fullscreenchange', onMuda);
    return () => document.removeEventListener('fullscreenchange', onMuda);
  }, [aberta, fechar]);

  return { aberta, abrir, fechar };
}
