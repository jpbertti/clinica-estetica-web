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

export function initAnalytics(): void {
  if (!env.posthogKey) {
    if (env.isDev) {
      console.info('[analytics] PostHog desligado (VITE_POSTHOG_KEY ausente).');
    }
    return;
  }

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
