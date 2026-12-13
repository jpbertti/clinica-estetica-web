// Respostas HTTP das Edge Functions: CORS, JSON e erro no mesmo formato.
// Sem Deno nem import remoto, para os testes (vitest) importarem direto.

/**
 * Origem que os helpers abaixo põem no CORS. As funções chamadas pelo navegador
 * passam por `comCors`, que troca o '*' pela origem do pedido quando ela é do app
 * (`origemDoApp`) e tira o cabeçalho quando não é.
 */
export const ORIGEM_PERMITIDA = '*';

const ORIGENS_DO_APP = new Set(['https://lembre.app.br', 'https://www.lembre.app.br']);
// Previews da Vercel do projeto lembre (lembre-<hash|git-branch>-<time>.vercel.app).
const PREVIEW_VERCEL = /^https:\/\/lembre-[a-z0-9-]+-emporium-da-arte-s-projects\.vercel\.app$/;
// Desenvolvimento local (vite dev e vite preview).
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/** A origem é o próprio app (produção, preview ou máquina local)? */
export function origemDoApp(origem: string | null | undefined): boolean {
  if (!origem) return false;
  return ORIGENS_DO_APP.has(origem) || PREVIEW_VERCEL.test(origem) || LOCAL.test(origem);
}

/**
 * Envolve o handler do `Deno.serve`: a resposta só libera o CORS para o app.
 * Pedido de outro site fica sem `Access-Control-Allow-Origin` e o navegador o
 * bloqueia. Pedido sem Origin (servidor, cron) não depende de CORS.
 */
export function comCors(
  handler: (req: Request) => Response | Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const res = await handler(req);
    if (!res.headers.has('Access-Control-Allow-Origin')) return res;
    const headers = new Headers(res.headers);
    const origem = req.headers.get('Origin');
    if (origemDoApp(origem)) {
      headers.set('Access-Control-Allow-Origin', origem!);
      headers.append('Vary', 'Origin');
    } else {
      headers.delete('Access-Control-Allow-Origin');
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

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

/**
 * IP de quem chamou, para limites por IP. Nas funções hospedadas, todo pedido
 * passa pelo Cloudflare, que grava o `cf-connecting-ip` com o IP da conexão
 * (um valor enviado por quem chama é sobrescrito). Sem ele (ex.: local), vale
 * o último salto do `x-forwarded-for`: o primeiro é quem chama que escolhe.
 */
export function ipDoCliente(headers: Pick<Headers, 'get'>): string | null {
  const cf = headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const saltos = (headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return saltos.at(-1) ?? null;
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
