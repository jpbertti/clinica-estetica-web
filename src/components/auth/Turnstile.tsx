import { useEffect, useRef } from 'react';
import { useI18n } from '@/i18n';
import { TURNSTILE_SITE_KEY } from '@/lib/turnstile';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let carregando: Promise<TurnstileApi> | null = null;
function carregarScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!carregando) {
    carregando = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = SCRIPT_URL;
      s.async = true;
      s.onload = () => (window.turnstile ? ok(window.turnstile) : falha(new Error('turnstile')));
      s.onerror = () => {
        carregando = null;
        falha(new Error('turnstile'));
      };
      document.head.appendChild(s);
    });
  }
  return carregando;
}

/**
 * Verificação "não sou um robô" (Cloudflare Turnstile). Chama `onToken` com o
 * token quando a verificação passa e com `null` quando expira ou falha. Quem
 * confere o token: a Edge Function cadastrar-clinica e o Supabase Auth (login,
 * cadastro, recuperação de senha). Nas telas, use pelo hook `useCaptcha`.
 */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const lang = useI18n((s) => s.lang);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !ref.current) return;
    let id: string | null = null;
    let ativo = true;
    carregarScript()
      .then((api) => {
        if (!ativo || !ref.current) return;
        id = api.render(ref.current, {
          sitekey: TURNSTILE_SITE_KEY,
          language: lang === 'en-US' ? 'en' : 'pt-br',
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      ativo = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [lang]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={ref} className="min-h-[65px]" />;
}
