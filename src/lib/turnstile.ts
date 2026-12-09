/** Chave pública do Cloudflare Turnstile (CAPTCHA do cadastro de clínica, login, cadastro e senha). Vazia: sem CAPTCHA no navegador. */
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '';
