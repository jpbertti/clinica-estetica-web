// Respostas HTTP das Edge Functions: CORS, JSON e erro no mesmo formato.
// Sem Deno nem import remoto, para os testes (vitest) importarem direto.

/**
 * Origem liberada no CORS. Hoje é '*' porque o app ainda não tem domínio
 * próprio; quando tiver, a troca é só aqui (item V2 da auditoria).
 */
export const ORIGEM_PERMITIDA = '*';

/** Cabeçalhos de CORS para os métodos aceitos (OPTIONS entra sempre). */
export function cors(metodos: readonly string[] = ['POST']): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': ORIGEM_PERMITIDA,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': [...metodos, 'OPTIONS'].join(', '),
  };
}

/** Resposta JSON com CORS. */
export function json(body: unknown, status = 200, metodos?: readonly string[]): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors(metodos) },
  });
}

/** Erro de regra no formato que o app lê: 200 com `{ ok: false, code, message }`. */
export function fail(code: string, message?: string): Response {
  return json({ ok: false, code, message });
}

/**
 * Responde o preflight (OPTIONS) e recusa método fora da lista com 405.
 * Devolve null quando a requisição segue para a função.
 */
export function preflight(req: Request, metodos: readonly string[] = ['POST']): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(metodos) });
  if (!metodos.includes(req.method)) return json({ error: 'method_not_allowed' }, 405, metodos);
  return null;
}

/** Corpo JSON como objeto; null se não for JSON ou não for um objeto. */
export async function lerCorpo<T extends object = Record<string, unknown>>(req: Request): Promise<Partial<T> | null> {
  try {
    const corpo: unknown = await req.json();
    return corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? (corpo as Partial<T>) : null;
  } catch {
    return null;
  }
}
