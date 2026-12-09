import { useCallback, useRef, useState } from 'react';
import { Turnstile } from '@/components/auth/Turnstile';
import { TURNSTILE_SITE_KEY } from '@/lib/turnstile';

/**
 * CAPTCHA (Cloudflare Turnstile) das telas de entrada: login, cadastro,
 * recuperação e troca de senha. O Supabase Auth confere o token no servidor
 * quando a proteção por CAPTCHA está ligada no painel.
 *
 * Sem `VITE_TURNSTILE_SITE_KEY` não mostra nada e `usar()` devolve undefined.
 * Cada token vale uma vez: `usar()` entrega o atual e já monta um widget novo.
 */
export function useCaptcha() {
  const ativo = !!TURNSTILE_SITE_KEY;
  const [token, setToken] = useState<string | null>(null);
  const [chave, setChave] = useState(0);
  const atual = useRef<string | null>(null);
  const espera = useRef<Array<(t: string) => void>>([]);

  const receber = useCallback((t: string | null) => {
    atual.current = t;
    setToken(t);
    if (t) espera.current.splice(0).forEach((f) => f(t));
  }, []);

  const usar = useCallback((): string | undefined => {
    const t = atual.current ?? undefined;
    atual.current = null;
    setToken(null);
    setChave((k) => k + 1);
    return t;
  }, []);

  /** Espera o próximo token (até `ms`); undefined se não vier ou sem CAPTCHA. */
  const proximo = useCallback(
    (ms = 20000) =>
      new Promise<string | undefined>((ok) => {
        if (!ativo) return ok(undefined);
        if (atual.current) return ok(atual.current);
        const f = (t: string) => {
          clearTimeout(timer);
          ok(t);
        };
        const timer = setTimeout(() => {
          espera.current = espera.current.filter((x) => x !== f);
          ok(undefined);
        }, ms);
        espera.current.push(f);
      }),
    [ativo],
  );

  const widget = ativo ? <Turnstile key={chave} onToken={receber} /> : null;
  return { ativo, pronto: !ativo || !!token, widget, usar, proximo };
}
