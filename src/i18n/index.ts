import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { translations, type Lang } from './translations';

interface I18nState {
  lang: Lang;
  setLang: (l: Lang) => void;
}

function applyHtmlLang(lang: Lang) {
  try {
    document.documentElement.lang = lang;
  } catch {
    /* SSR/no-dom */
  }
}

export const useI18n = create<I18nState>()(
  persist(
    (set) => ({
      lang: 'pt-BR',
      setLang: (lang) => {
        applyHtmlLang(lang);
        set({ lang });
      },
    }),
    {
      name: 'app-lang',
      onRehydrateStorage: () => (state) => {
        if (state) applyHtmlLang(state.lang);
      },
    },
  ),
);

/** Traduz uma chave usando o idioma atual (uso fora de componentes). */
export function t(key: string): string {
  const { lang } = useI18n.getState();
  return translations[lang]?.[key] ?? translations['pt-BR'][key] ?? key;
}

/** Hook que retorna uma função de tradução reativa ao idioma selecionado. */
export function useT() {
  const lang = useI18n((s) => s.lang);
  return (key: string): string => translations[lang]?.[key] ?? translations['pt-BR'][key] ?? key;
}

export { LANGS } from './translations';
export type { Lang } from './translations';
