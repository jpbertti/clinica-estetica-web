/**
 * Monitoramento de erros (Sentry).
 *
 * Liga só se `VITE_SENTRY_DSN` estiver definido — em dev/local sem DSN tudo
 * vira no-op, então nada vaza para o Sentry durante desenvolvimento.
 */
import * as Sentry from '@sentry/react';
import { env } from '@/lib/env';

let enabled = false;

export function initMonitoring(): void {
  if (!env.sentryDsn) {
    if (env.isDev) {
      console.debug('[monitoring] Sentry desligado (VITE_SENTRY_DSN ausente).');
    }
    return;
  }

  Sentry.init({
    dsn: env.sentryDsn,
    environment: env.appEnv,
    release: env.appVersion,
    integrations: [Sentry.browserTracingIntegration()],
    // Amostragem conservadora de performance em produção.
    tracesSampleRate: env.isProd ? 0.1 : 1.0,
    // Não enviar erros enquanto roda em localhost.
    enabled: env.isProd || env.appEnv === 'staging',
  });

  enabled = true;
}

/** Associa o usuário logado aos eventos (chamado no login). */
export function setMonitoringUser(user: { id: string; email?: string | null } | null): void {
  if (!enabled) return;
  if (user) Sentry.setUser({ id: user.id, email: user.email ?? undefined });
  else Sentry.setUser(null);
}

/** Captura manual de exceção (use em catches que você quer rastrear). */
export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (env.isDev) {
    console.error('[captureError]', error, context);
  }
  if (!enabled) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}

export { Sentry };
