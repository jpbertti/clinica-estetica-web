/**
 * Link da página de pagamento do Asaas (item 2.14). O checkout só abre
 * https em asaas.com ou num subdomínio dele (sandbox, www); o resto vira null.
 * A mesma regra roda no servidor (supabase/functions/_shared/pagamentoCliente.ts).
 */
export function linkPagamentoSeguro(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    return host === 'asaas.com' || host.endsWith('.asaas.com') ? u.toString() : null;
  } catch {
    return null;
  }
}
