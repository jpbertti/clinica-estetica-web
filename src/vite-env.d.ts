/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  // Opcionais (observabilidade) — sem elas, os recursos ficam desligados.
  readonly VITE_SENTRY_DSN?: string;
  /** Chave pública do Cloudflare Turnstile (CAPTCHA do cadastro de clínica). */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_HOST?: string;
  readonly VITE_APP_ENV?: string;
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
