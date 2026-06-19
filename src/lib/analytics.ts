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
import posthog from 'posthog-js';
import { env } from '@/lib/env';

let enabled = false;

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
  if (enabled || !env.posthogKey) return;
  posthog.init(env.posthogKey, {
    api_host: env.posthogHost,
    person_profiles: 'identified_only',
    capture_pageview: false, // controlamos manualmente via trackPageView
    autocapture: true,
    loaded: () => {
      enabled = true;
    },
  });
  enabled = true;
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
  if (enabled) {
    try {
      posthog.opt_out_capturing();
      posthog.reset();
    } catch {
      /* ignore */
    }
    enabled = false;
  }
}

/** Identifica o usuário logado (chamar no login). */
export function identifyUser(
  id: string,
  props?: { email?: string | null; nome?: string | null; tipo?: string | null; clinicaId?: string | null }
): void {
  if (!enabled) return;
  posthog.identify(id, {
    email: props?.email ?? undefined,
    name: props?.nome ?? undefined,
    tipo: props?.tipo ?? undefined,
    clinica_id: props?.clinicaId ?? undefined,
  });
}

/** Limpa a identidade (chamar no logout). */
export function resetAnalytics(): void {
  if (!enabled) return;
  posthog.reset();
}

/** Dispara um evento de produto. */
export function track(event: string, props?: Record<string, unknown>): void {
  if (env.isDev) {
    console.debug('[track]', event, props ?? '');
  }
  if (!enabled) return;
  posthog.capture(event, props);
}

/** Pageview manual (chamar quando a rota muda). */
export function trackPageView(path: string): void {
  if (!enabled) return;
  posthog.capture('$pageview', { $current_url: path });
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
  if (!enabled) return undefined;
  try {
    return posthog.isFeatureEnabled(key);
  } catch {
    return undefined;
  }
}

/** Assina mudanças nas flags do PostHog. Retorna função para cancelar. */
export function onFeatureFlags(cb: () => void): () => void {
  if (!enabled) return () => {};
  try {
    const unsub = posthog.onFeatureFlags(cb);
    return typeof unsub === 'function' ? unsub : () => {};
  } catch {
    return () => {};
  }
}
