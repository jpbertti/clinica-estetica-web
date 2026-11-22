/**
 * Checagens de saúde usadas pela página pública /status.
 *
 * São probes *do lado do cliente* — honestas mas limitadas: se o app cair, a
 * página cai junto. Para histórico de uptime independente, configure um monitor
 * externo apontando para a Edge Function `health` (ver FEATURES.md).
 */
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';

export type HealthState = 'ok' | 'degraded' | 'down' | 'unknown';

export interface CheckResult {
  state: HealthState;
  /** Latência em ms (quando aplicável). */
  ms?: number;
  /** Detalhe técnico opcional (mensagem de erro). */
  detail?: string;
}

const FN_URL = env.supabaseUrl ? `${env.supabaseUrl}/functions/v1/health` : null;

/** Banco / API (REST) — leitura mínima direta via cliente Supabase. */
export async function checkDatabase(): Promise<CheckResult> {
  const t0 = performance.now();
  try {
    const { error } = await supabase
      .from('planos_assinatura')
      .select('id', { count: 'exact', head: true });
    const ms = Math.round(performance.now() - t0);
    if (error) return { state: 'down', ms, detail: error.message };
    return { state: 'ok', ms };
  } catch (e) {
    return { state: 'down', detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Edge Functions — chama a função `health` (que também checa o banco). */
export async function checkEdgeFunctions(): Promise<CheckResult> {
  if (!FN_URL) return { state: 'unknown', detail: 'SUPABASE_URL ausente' };
  const t0 = performance.now();
  try {
    const headers: Record<string, string> = {};
    if (env.supabaseAnonKey) {
      headers.apikey = env.supabaseAnonKey;
      headers.Authorization = `Bearer ${env.supabaseAnonKey}`;
    }
    const res = await fetch(FN_URL, { method: 'GET', headers, signal: AbortSignal.timeout(8_000) });
    const ms = Math.round(performance.now() - t0);
    if (res.ok) return { state: 'ok', ms };
    if (res.status === 503) return { state: 'degraded', ms, detail: 'health 503' };
    return { state: 'down', ms, detail: `HTTP ${res.status}` };
  } catch (e) {
    return { state: 'down', detail: e instanceof Error ? e.message : String(e) };
  }
}

/** App web — se este código rodou, o front está servindo. */
export function checkApp(): CheckResult {
  return { state: 'ok' };
}

export interface ComponentHealth {
  key: 'app' | 'db' | 'edge';
  result: CheckResult;
}

/** Roda todas as checagens em paralelo. */
export async function runAllChecks(): Promise<ComponentHealth[]> {
  const [db, edge] = await Promise.all([checkDatabase(), checkEdgeFunctions()]);
  return [
    { key: 'app', result: checkApp() },
    { key: 'db', result: db },
    { key: 'edge', result: edge },
  ];
}

/** Estado consolidado (pior caso entre os componentes). */
export function overallState(items: ComponentHealth[]): HealthState {
  const states = items.map((i) => i.result.state);
  if (states.includes('down')) return 'down';
  if (states.includes('degraded')) return 'degraded';
  if (states.every((s) => s === 'ok')) return 'ok';
  return 'unknown';
}
