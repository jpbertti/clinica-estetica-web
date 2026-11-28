// Regras do pagamento online do cliente (process-payment), fora do Deno.serve
// para poderem ser testadas no vitest (src/security/pagamentoPush.test.ts).

export type MetodoCliente = 'pix' | 'cartao_credito';

export type ConfigMetodos = {
  aceita_pix?: boolean | null;
  aceita_cartao?: boolean | null;
};

/** Máximo de parcelas no cartão (limite do Asaas para cobrança parcelada). */
export const MAX_PARCELAS_CARTAO = 12;

/** A clínica aceita este método? Sem configuração, nada é aceito (C14). */
export function metodoAceito(cfg: ConfigMetodos | null, metodo: MetodoCliente): boolean {
  if (!cfg) return false;
  if (metodo === 'pix') return cfg.aceita_pix === true;
  if (metodo === 'cartao_credito') return cfg.aceita_cartao === true;
  return false;
}

/** PIX é sempre à vista; cartão fica entre 1 e 12 parcelas inteiras (C14). */
export function parcelasDaCobranca(metodo: MetodoCliente, parcelas: unknown): number {
  if (metodo !== 'cartao_credito') return 1;
  const n = Math.trunc(Number(parcelas));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_PARCELAS_CARTAO);
}
