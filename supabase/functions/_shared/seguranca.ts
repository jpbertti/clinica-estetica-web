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

/**
 * Erro com mensagem pensada para quem usa o app: pode ir ao navegador como
 * está. Qualquer outro erro (Asaas, banco, rede) vai genérico (item 2.14).
 */
export class ErroParaUsuario extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErroParaUsuario';
  }
}

export const MENSAGEM_ERRO_GATEWAY =
  'Não foi possível concluir com o meio de pagamento agora. Confira os dados e tente de novo; se continuar, use outra forma de pagamento.';

/**
 * Mensagem que pode ir ao navegador. O detalhe (texto do Asaas, etapa e
 * status) fica só no log da função.
 */
export function mensagemPublica(e: unknown, contexto: string): string {
  if (e instanceof ErroParaUsuario) return e.message;
  console.error(`[${contexto}]`, e instanceof Error ? e.message : String(e));
  return MENSAGEM_ERRO_GATEWAY;
}
