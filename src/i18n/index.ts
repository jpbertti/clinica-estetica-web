import { useCallback } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ptBR, type Dict, type Lang } from './translations';

/**
 * pt-BR vem na primeira carga; os outros idiomas são baixados quando escolhidos
 * (import dinâmico). Enquanto baixam, as chaves caem no pt-BR.
 */
const dicionarios: Partial<Record<Lang, Dict>> = { 'pt-BR': ptBR };
const carregadores: Record<Exclude<Lang, 'pt-BR'>, () => Promise<{ default: Dict }>> = {
  'en-US': () => import('./en-US'),
};
const emCurso = new Map<Lang, Promise<void>>();

function carregar(lang: Lang): Promise<void> {
  if (dicionarios[lang] || lang === 'pt-BR') return Promise.resolve();
  let p = emCurso.get(lang);
  if (!p) {
    p = carregadores[lang]()
      .then((m) => {
        dicionarios[lang] = m.default;
        // Avisa os componentes que o dicionário chegou.
        useI18n.setState((s) => ({ versao: s.versao + 1 }));
      })
      .catch(() => {
        // Sem rede: fica no pt-BR e tenta de novo na próxima vez.
        emCurso.delete(lang);
      });
    emCurso.set(lang, p);
  }
  return p;
}

interface I18nState {
  lang: Lang;
  /** Muda quando um dicionário termina de baixar (re-renderiza quem traduz). */
  versao: number;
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
      versao: 0,
      setLang: (lang) => {
        // Troca só com o dicionário pronto, para a tela não piscar em pt-BR.
        void carregar(lang).then(() => {
          applyHtmlLang(lang);
          set({ lang });
        });
      },
    }),
    {
      name: 'app-lang',
      partialize: (s) => ({ lang: s.lang }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyHtmlLang(state.lang);
          void carregar(state.lang);
        }
      },
    },
  ),
);

/** Promessa do dicionário do idioma atual (a abertura do app espera por ela). */
export function idiomaPronto(): Promise<void> {
  return carregar(useI18n.getState().lang);
}

export type TParams = Record<string, string | number>;

/** Substitui `{token}` pelos valores em `params`. Tokens sem valor são mantidos. */
function interpolate(s: string, params?: TParams): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? String(params[k]) : m));
}

function traduzir(lang: Lang, key: string, params?: TParams): string {
  return interpolate(dicionarios[lang]?.[key] ?? ptBR[key] ?? key, params);
}

/** Traduz uma chave usando o idioma atual (uso fora de componentes). */
export function t(key: string, params?: TParams): string {
  return traduzir(useI18n.getState().lang, key, params);
}

/** Hook que retorna uma função de tradução reativa ao idioma selecionado. */
export function useT() {
  const lang = useI18n((s) => s.lang);
  // O dicionário do idioma (ou undefined enquanto baixa): quando chega, o
  // `versao` do store muda, este seletor devolve o objeto e a tela re-renderiza.
  const dicionario = useI18n(() => dicionarios[lang]);
  // Estável entre renders: muda só com o idioma ou o dicionário, então pode
  // entrar nas dependências de efeitos sem recarregar a cada render.
  return useCallback(
    (key: string, params?: TParams): string => interpolate(dicionario?.[key] ?? ptBR[key] ?? key, params),
    [dicionario],
  );
}

export { LANGS } from './translations';
export type { Lang } from './translations';
