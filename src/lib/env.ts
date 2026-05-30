/**
 * Acesso centralizado e tipado às variáveis de ambiente (Vite `import.meta.env`).
 *
 * Toda integração opcional (Sentry, PostHog) é *graceful*: se a env não estiver
 * definida, o recurso simplesmente não liga — nada quebra em dev nem em build.
 */

export const env = {
  /** Supabase — obrigatórias (o cliente em `lib/supabase.ts` valida). */
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,

  /** Sentry — opcional. Sem DSN, o monitoramento de erros fica desligado. */
  sentryDsn: import.meta.env.VITE_SENTRY_DSN as string | undefined,

  /** PostHog — opcional. Sem key, o analytics fica desligado. */
  posthogKey: import.meta.env.VITE_POSTHOG_KEY as string | undefined,
  posthogHost:
    (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ?? 'https://us.i.posthog.com',

  /** Ambiente lógico (development | staging | production). */
  appEnv:
    (import.meta.env.VITE_APP_ENV as string | undefined) ??
    (import.meta.env.MODE as string | undefined) ??
    'development',

  /** Versão da release (injetada no build/CI). Usada como release no Sentry. */
  appVersion: import.meta.env.VITE_APP_VERSION as string | undefined,

  /** Flags derivadas do Vite. */
  isProd: import.meta.env.PROD as boolean,
  isDev: import.meta.env.DEV as boolean,
} as const;
