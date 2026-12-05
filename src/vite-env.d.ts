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
  // Documentos legais (termos para clínicas, DPA e privacidade). Vazias, o
  // texto omite o dado. Ver src/config/empresa.ts.
  readonly VITE_EMPRESA_RAZAO_SOCIAL?: string;
  readonly VITE_EMPRESA_CNPJ?: string;
  readonly VITE_EMPRESA_ENDERECO?: string;
  readonly VITE_EMPRESA_FORO?: string;
  readonly VITE_DPO_NOME?: string;
  readonly VITE_DPO_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
