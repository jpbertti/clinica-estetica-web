import { useCallback } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Dict, Lang } from './translations';
import { juntarResto, ptBR } from './dicionario';
import { rotaLeve } from './rotasLeves';

/**
 * pt-BR: a primeira carga traz só as chaves das telas leves (`ptBRInicial`); o
 * resto (`pt-BR-resto.ts`) é baixado à parte, por `textosCompletos` (10.25).
 * Os outros idiomas são baixados inteiros quando escolhidos (import dinâmico).
 * Enquanto baixam, as chaves caem no pt-BR.
 */
const dicionarios: Partial<Record<Exclude<Lang, 'pt-BR'>, Dict>> = {};
const carregadores: Record<Exclude<Lang, 'pt-BR'>, () => Promise<{ default: Dict }>> = {
  'en-US': () => import('./en-US'),
};
const emCurso = new Map<Lang, Promise<void>>();

function dicionarioDe(lang: Lang): Dict | undefined {
  return lang === 'pt-BR' ? ptBR.atual : dicionarios[lang];
}

function carregar(lang: Lang): Promise<void> {
  if (lang === 'pt-BR' || dicionarios[lang]) return Promise.resolve();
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

let restoEmCurso: Promise<void> | null = null;

/** Baixa o resto do pt-BR (uma vez só). Rejeita sem rede; a próxima chamada tenta de novo. */
export function textosCompletos(): Promise<void> {
  if (ptBR.completo) return Promise.resolve();
  if (!restoEmCurso) {
    restoEmCurso = import('./pt-BR-resto')
      .then((m) => {
        juntarResto(m.default);
        useI18n.setState((s) => ({ completos: true, versao: s.versao + 1 }));
      })
      .catch((e: unknown) => {
        restoEmCurso = null;
        throw e;
      });
  }
  return restoEmCurso;
}

/**
 * Numa tela leve, o resto do pt-BR baixa com folga depois do load. Num app de
 * página única o load vem antes das imagens da tela; sem a folga, o resto
 * disputava a rede com a landing e, ao chegar, redesenhava os textos antes do
 * título aparecer (auditoria 12/12, 10.26).
 */
function baixarRestoQuandoOcioso(): void {
  const baixar = () => void textosCompletos().catch(() => {});
  const ocioso = () =>
    setTimeout(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(baixar, { timeout: 4000 });
      else baixar();
    }, 3000);
  if (document.readyState === 'complete') ocioso();
  else window.addEventListener('load', ocioso, { once: true });
}

interface I18nState {
  lang: Lang;
  /** Muda quando um dicionário termina de baixar (re-renderiza quem traduz). */
  versao: number;
  /** O pt-BR inteiro já chegou (ver `textosCompletos`). */
  completos: boolean;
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
      completos: ptBR.completo,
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

/**
 * Promessa dos textos que a tela de abertura precisa (a abertura do app espera
 * por ela): o idioma escolhido e, fora das telas leves, o resto do pt-BR.
 */
export function idiomaPronto(pathname: string = window.location.pathname): Promise<void> {
  const idioma = carregar(useI18n.getState().lang);
  if (rotaLeve(pathname)) {
    baixarRestoQuandoOcioso();
    return idioma;
  }
  // Sem rede, a abertura segue; o RootLayout tenta de novo e mostra o aviso.
  return Promise.all([idioma, textosCompletos().catch(() => {})]).then(() => {});
}

let avisouChaveAusente = false;

/** Texto da chave. Sem o texto: vazio enquanto o resto do pt-BR baixa, a chave depois. */
function procurar(dicionario: Dict | undefined, key: string): string {
  const texto = dicionario?.[key] ?? ptBR.atual[key];
  if (texto != null) return texto;
  if (ptBR.completo) return key;
  // Chave de fora do ptBRInicial numa tela leve: baixa o resto e re-renderiza.
  if (!avisouChaveAusente) {
    avisouChaveAusente = true;
    if (import.meta.env.DEV) console.warn(`[i18n] "${key}" não está no ptBRInicial (src/i18n/translations.ts).`);
    void textosCompletos().catch(() => {});
  }
  return '';
}

export type TParams = Record<string, string | number>;

/** Substitui `{token}` pelos valores em `params`. Tokens sem valor são mantidos. */
function interpolate(s: string, params?: TParams): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? String(params[k]) : m));
}

function traduzir(lang: Lang, key: string, params?: TParams): string {
  return interpolate(procurar(dicionarioDe(lang), key), params);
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
  const dicionario = useI18n(() => dicionarioDe(lang));
  // Estável entre renders: muda só com o idioma ou o dicionário, então pode
  // entrar nas dependências de efeitos sem recarregar a cada render.
  return useCallback(
    (key: string, params?: TParams): string => interpolate(procurar(dicionario, key), params),
    [dicionario],
  );
}

export { LANGS } from './translations';
export type { Lang } from './translations';
