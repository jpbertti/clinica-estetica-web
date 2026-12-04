/**
 * Monitoramento de erros (Sentry).
 *
 * Liga só se `VITE_SENTRY_DSN` estiver definido — em dev/local sem DSN tudo
 * vira no-op, então nada vaza para o Sentry durante desenvolvimento.
 *
 * O SDK é baixado depois que a página termina de carregar (import dinâmico),
 * para não pesar na abertura. Até lá, erros e o usuário ficam numa fila curta
 * e são enviados assim que ele chega.
 */
import { env } from '@/lib/env';

type SentryMod = typeof import('@sentry/react');

let sentry: SentryMod | null = null;
let ligado = false;
// Fila até o SDK chegar (limitada: um laço de erros não enche a memória).
const fila: ((s: SentryMod) => void)[] = [];
const MAX_FILA = 30;

function quandoPronto(fn: (s: SentryMod) => void): void {
  if (!ligado) return;
  if (sentry) fn(sentry);
  else if (fila.length < MAX_FILA) fila.push(fn);
}

/** Roda depois do `load` e num momento ocioso, para não competir com a abertura. */
export function depoisDaCarga(fn: () => void): void {
  const ocioso = () =>
    'requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1);
  if (document.readyState === 'complete') ocioso();
  else window.addEventListener('load', ocioso, { once: true });
}

export function initMonitoring(): void {
  if (!env.sentryDsn) {
    if (env.isDev) {
      console.debug('[monitoring] Sentry desligado (VITE_SENTRY_DSN ausente).');
    }
    return;
  }
  ligado = true;

  // Erros que acontecem antes do SDK chegar também entram na fila.
  const onErro = (e: ErrorEvent) => captureError(e.error ?? e.message);
  const onRejeicao = (e: PromiseRejectionEvent) => captureError(e.reason);
  window.addEventListener('error', onErro);
  window.addEventListener('unhandledrejection', onRejeicao);

  depoisDaCarga(() => {
    import('@sentry/react')
      .then((S) => {
        S.init({
          dsn: env.sentryDsn,
          environment: env.appEnv,
          release: env.appVersion,
          integrations: [S.browserTracingIntegration()],
          // Amostragem conservadora de performance em produção.
          tracesSampleRate: env.isProd ? 0.1 : 1.0,
          // Não enviar erros enquanto roda em localhost.
          enabled: env.isProd || env.appEnv === 'staging',
          // Sem IP, cookies e cabeçalhos do usuário (item 2.9).
          sendDefaultPii: false,
        });
        // Daqui em diante o próprio Sentry captura os erros globais.
        window.removeEventListener('error', onErro);
        window.removeEventListener('unhandledrejection', onRejeicao);
        sentry = S;
        fila.splice(0).forEach((fn) => fn(S));
      })
      .catch(() => {
        // Sem rede/bloqueador: segue sem monitoramento.
        ligado = false;
        fila.length = 0;
        window.removeEventListener('error', onErro);
        window.removeEventListener('unhandledrejection', onRejeicao);
      });
  });
}

/** Associa o usuário logado aos eventos (chamado no login). Só o id (item 2.9). */
export function setMonitoringUser(user: { id: string } | null): void {
  quandoPronto((S) => S.setUser(user ? { id: user.id } : null));
}

/** Captura manual de exceção (use em catches que você quer rastrear). */
export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (env.isDev) {
    console.error('[captureError]', error, context);
  }
  quandoPronto((S) => S.captureException(error, context ? { extra: context } : undefined));
}
