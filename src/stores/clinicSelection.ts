import { create } from 'zustand';
import { clinicasRepo } from '@/repositories/clinicas';
import type { ClinicaModel } from '@/types/models';

const STORAGE_KEY = 'selected_clinic_slug';

interface ClinicSelectionState {
  /** ID da clínica selecionada (UUID). null se nenhuma. */
  id: string | null;
  /** Slug usado em URLs públicas (/c/:slug). */
  slug: string | null;
  /** Cópia em memória da clínica (para branding rápido). */
  clinica: ClinicaModel | null;
  loading: boolean;
  /** Resultado da última busca por slug (item 2.19): a tela usa para avisar
   *  "Clínica não encontrada ou indisponível" ou oferecer tentar de novo. */
  status: 'ok' | 'nao_encontrada' | 'erro' | null;
  /** Slug da última busca (o status vale para ele). */
  slugPedido: string | null;
  /** Resolve o slug da URL → carrega a clínica do BD e persiste em localStorage.
   *  Idempotente: se a clínica selecionada já bate com o slug, faz nada. */
  setFromSlug: (slug: string) => Promise<ClinicaModel | null>;
  /** Limpa a seleção (volta ao seletor `/`). */
  clear: () => void;
  /** Carrega o slug salvo em localStorage (chamado no init). */
  restoreFromStorage: () => Promise<void>;
}

export const useClinicSelection = create<ClinicSelectionState>((set, get) => ({
  id: null,
  slug: null,
  clinica: null,
  loading: false,
  status: null,
  slugPedido: null,

  setFromSlug: async (slug) => {
    if (!slug) return null;
    if (get().slug === slug && get().clinica) {
      set({ status: 'ok', slugPedido: slug });
      return get().clinica;
    }
    set({ loading: true, slugPedido: slug });
    try {
      const clinica = await clinicasRepo.getBySlug(slug);
      if (!clinica || !clinica.ativo) {
        set({ id: null, slug: null, clinica: null, loading: false, status: 'nao_encontrada' });
        try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
        return null;
      }
      set({ id: clinica.id, slug: clinica.slug, clinica, loading: false, status: 'ok' });
      try { window.localStorage.setItem(STORAGE_KEY, clinica.slug); } catch { /* ignore */ }
      return clinica;
    } catch (e) {
      console.warn('clinicSelection.setFromSlug:', e);
      set({ loading: false, status: 'erro' });
      return null;
    }
  },

  clear: () => {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    set({ id: null, slug: null, clinica: null, status: null, slugPedido: null });
  },

  restoreFromStorage: async () => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
    if (!saved) return;
    await get().setFromSlug(saved);
  },
}));
