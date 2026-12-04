// Utilitários de segurança sem dependência de Deno (testados pelo vitest em
// src/security/chamadaInterna.test.ts).

/** Comparação de strings em tempo constante (segredos e tokens). */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/**
 * Chamada interna (cron ou trigger do banco): header `x-cron-secret` igual ao
 * CRON_SECRET, ou `Authorization: Bearer <service_role>`. Compara em tempo
 * constante (item 2.10).
 */
export function chamadaInterna(
  headers: Pick<Headers, 'get'>,
  segredos: { cronSecret?: string | null; serviceKey?: string | null },
): boolean {
  if (segredos.cronSecret && safeEqual(headers.get('x-cron-secret'), segredos.cronSecret)) return true;
  if (segredos.serviceKey && safeEqual(headers.get('Authorization'), `Bearer ${segredos.serviceKey}`)) return true;
  return false;
}
