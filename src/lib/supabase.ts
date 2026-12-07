import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY não configurados. ' +
      'Copie .env.example para .env e preencha as credenciais.'
  );
}

/** Tempo máximo de uma chamada antes de desistir (a tela mostra erro em vez de carregar para sempre). */
const TIMEOUT_MS = 30_000;
/** Funções (pagamento, assinatura) encadeiam chamadas ao Asaas: limite maior. */
const TIMEOUT_FUNCOES_MS = 60_000;

/**
 * fetch com limite de tempo. Uploads e downloads do Storage ficam de fora (arquivo
 * grande em rede lenta pode passar disso). Se quem chamou já mandou um signal,
 * os dois valem juntos quando o navegador tem AbortSignal.any; senão vale o dele.
 */
const fetchComTimeout: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.includes('/storage/v1/')) return fetch(input, init);
  const limite = AbortSignal.timeout(url.includes('/functions/v1/') ? TIMEOUT_FUNCOES_MS : TIMEOUT_MS);
  const signal = init?.signal
    ? typeof AbortSignal.any === 'function'
      ? AbortSignal.any([init.signal, limite])
      : init.signal
    : limite;
  return fetch(input, { ...init, signal });
};

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchComTimeout },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
