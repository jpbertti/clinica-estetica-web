/**
 * Product analytics (PostHog).
 *
 * Liga só se `VITE_POSTHOG_KEY` estiver definido. Sem key, todas as funções
 * viram no-op seguro — você pode chamar `track(...)` em qualquer lugar do código
 * sem se preocupar se o PostHog está configurado.
 *
 * Eventos sugeridos (use nomes em snake_case e no passado):
 *   - login, logout
 *   - agendamento_criado, agendamento_cancelado, agendamento_concluido
 *   - caixa_aberto, caixa_fechado
 *   - venda_registrada
 *   - servico_criado, produto_criado, profissional_criado
 */
import type { PostHog } from 'posthog-js';
import { env } from '@/lib/env';
import { depoisDaCarga } from '@/lib/monitoring';

// O SDK é baixado só com consentimento e depois que a página carrega
// (import dinâmico). Até lá, as chamadas ficam numa fila curta.
let posthog: PostHog | null = null;
let ligado = false;
const fila: ((ph: PostHog) => void)[] = [];
const MAX_FILA = 50;
// Avisados quando o SDK chega (para assinar as flags).
const aoCarregar = new Set<() => void>();

function quandoPronto(fn: (ph: PostHog) => void): void {
  if (!ligado) return;
  if (posthog) fn(posthog);
  else if (fila.length < MAX_FILA) fila.push(fn);
}

/* ===== Consentimento de cookies (LGPD) ===== */
const CONSENT_KEY = 'cookie_consent';
export type CookieConsent = 'accepted' | 'rejected';

export function getCookieConsent(): CookieConsent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'accepted' || v === 'rejected' ? v : null;
  } catch {
    return null;
  }
}

function setCookieConsent(v: CookieConsent): void {
  try {
    localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* ignore */
  }
}

function doInit(): void {
  if (ligado || !env.posthogKey) return;
  ligado = true;
  depoisDaCarga(() => {
    import('posthog-js')
      .then(({ default: ph }) => {
        // Recusou os cookies enquanto o SDK baixava: não inicia.
        if (!ligado) return;
        ph.init(env.posthogKey!, {
          api_host: env.posthogHost,
          person_profiles: 'identified_only',
          capture_pageview: false, // controlamos manualmente via trackPageView
          // Cliques sim, mas sem o texto nem os atributos dos elementos: na
          // tela há nome, telefone e prontuário de cliente (item 2.9).
          autocapture: true,
          mask_all_text: true,
          mask_all_element_attributes: true,
          disable_session_recording: true,
        });
        posthog = ph;
        fila.splice(0).forEach((fn) => fn(ph));
        aoCarregar.forEach((cb) => cb());
      })
      .catch(() => {
        ligado = false;
        fila.length = 0;
      });
  });
}

/**
 * Inicializa o analytics SOMENTE se o usuário já consentiu com cookies.
 * Sem key configurada ou sem consentimento → no-op (nenhum cookie é criado).
 */
export function initAnalytics(): void {
  if (!env.posthogKey) {
    if (env.isDev) {
      console.debug('[analytics] PostHog desligado (VITE_POSTHOG_KEY ausente).');
    }
    return;
  }
  if (getCookieConsent() === 'accepted') doInit();
}

/** Usuário aceitou os cookies — passa a rastrear a partir de agora. */
export function enableAnalytics(): void {
  setCookieConsent('accepted');
  doInit();
}

/** Usuário recusou os cookies — não rastreia (e desliga se estava ligado). */
export function disableAnalytics(): void {
  setCookieConsent('rejected');
  if (posthog) {
    try {
      posthog.opt_out_capturing();
      posthog.reset();
    } catch {
      /* ignore */
    }
    posthog = null;
  }
  ligado = false;
  fila.length = 0;
}

/** Identifica o usuário logado (chamar no login). Só o id: sem e-mail nem nome (item 2.9). */
export function identifyUser(id: string): void {
  quandoPronto((ph) => ph.identify(id));
}

/** Limpa a identidade (chamar no logout). */
export function resetAnalytics(): void {
  quandoPronto((ph) => ph.reset());
}

/** Dispara um evento de produto. */
export function track(event: string, props?: Record<string, unknown>): void {
  if (env.isDev) {
    console.debug('[track]', event, props ?? '');
  }
  quandoPronto((ph) => ph.capture(event, props));
}

/** Pageview manual (chamar quando a rota muda). */
export function trackPageView(path: string): void {
  quandoPronto((ph) => ph.capture('$pageview', { $current_url: path }));
}

/* ===== Feature flags (rollout / kill-switch por cima do plano) ===== */

/**
 * Override remoto de uma feature via PostHog.
 *   true      → força LIGADO  (ex.: beta gradual)
 *   false     → força DESLIGADO (ex.: kill-switch em incidente)
 *   undefined → sem override (decide pelo plano/banco)
 *
 * Sem PostHog configurado/consentido, retorna sempre `undefined` (no-op seguro).
 */
export function featureOverride(key: string): boolean | undefined {
  if (!posthog) return undefined;
  try {
    return posthog.isFeatureEnabled(key);
  } catch {
    return undefined;
  }
}

/** Assina mudanças nas flags do PostHog. Retorna função para cancelar. */
export function onFeatureFlags(cb: () => void): () => void {
  if (!ligado) return () => {};
  let cancelar = () => {};
  const assinar = () => {
    try {
      const unsub = posthog?.onFeatureFlags(cb);
      if (typeof unsub === 'function') cancelar = unsub;
    } catch {
      /* ignore */
    }
  };
  if (posthog) {
    assinar();
    return () => cancelar();
  }
  // SDK ainda baixando: assina quando chegar.
  const pendente = () => {
    aoCarregar.delete(pendente);
    assinar();
  };
  aoCarregar.add(pendente);
  return () => {
    aoCarregar.delete(pendente);
    cancelar();
  };
}
