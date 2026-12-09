/**
 * Acesso centralizado e tipado às variáveis de ambiente (Vite `import.meta.env`).
 *
 * Toda integração opcional (Sentry, PostHog) é *graceful*: se a env não estiver
 * definida, o recurso simplesmente não liga — nada quebra em dev nem em build.
 */

type Vars = Record<string, string | undefined>;

/**
 * Ambiente lógico: VITE_APP_ENV, senão o ambiente do deploy na Vercel
 * (production | preview | development: a Vercel entrega VITE_VERCEL_ENV ao
 * build), senão o MODE do Vite. O MODE sozinho não serve na Vercel: ele é
 * 'production' também nos previews.
 */
export function ambienteDoApp(v: Vars): string {
  return v.VITE_APP_ENV || v.VITE_VERCEL_ENV || v.MODE || 'development';
}

/** Versão da release: VITE_APP_VERSION, senão o commit do deploy na Vercel (7 caracteres). */
export function versaoDoApp(v: Vars): string | undefined {
  return v.VITE_APP_VERSION || v.VITE_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || undefined;
}

const vars = import.meta.env as unknown as Vars;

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

  /** Ambiente lógico (development | preview | staging | production). Vai como environment no Sentry. */
  appEnv: ambienteDoApp(vars),

  /** Versão da release (commit do deploy). Vai como release no Sentry. */
  appVersion: versaoDoApp(vars),

  /** Flags derivadas do Vite. */
  isProd: import.meta.env.PROD as boolean,
  isDev: import.meta.env.DEV as boolean,
} as const;
