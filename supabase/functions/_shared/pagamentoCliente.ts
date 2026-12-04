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

// ----------------------------------------------------------------------------
// Pix sem duplicar (Fase 1, item 1.6; Banca 28/11, C1)
// ----------------------------------------------------------------------------
// Clicar duas vezes em "Pagar", voltar e pagar de novo, ou abrir o checkout em
// outra aba criava um Pix novo a cada vez. O cliente podia pagar dois e a
// clínica tinha de devolver um. Agora o Pix pendente do agendamento é
// reaproveitado enquanto vale para a mesma cobrança.

export type PixPendente = {
  tipo: string;
  valor: number | string;
  criado_em: string;
  pix_payload: string | null;
};

/** Data AAAA-MM-DD (UTC), a mesma usada como vencimento do Pix. */
export function diaUtc(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/**
 * O Pix pendente serve para esta cobrança? Precisa ser do mesmo tipo (total ou
 * sinal), do mesmo valor, ter QR e ter sido criado hoje (vence no dia).
 */
export function pixPendenteServe(
  tx: PixPendente | null | undefined,
  pedido: { tipo: string; valor: number; hoje: string },
): boolean {
  if (!tx || !tx.pix_payload) return false;
  if (tx.tipo !== pedido.tipo) return false;
  if (Math.round(Number(tx.valor) * 100) !== Math.round(pedido.valor * 100)) return false;
  const criado = new Date(tx.criado_em);
  return !Number.isNaN(criado.getTime()) && diaUtc(criado) === pedido.hoje;
}

/**
 * Status do Asaas em que o Pix antigo ainda vale: aguardando pagamento, ou já
 * pago e só falta o aviso (webhook) chegar. Vencido, removido ou estornado não.
 */
export function pixAindaVale(status: string | null | undefined): boolean {
  return (
    status === 'PENDING' ||
    status === 'CONFIRMED' ||
    status === 'RECEIVED' ||
    status === 'RECEIVED_IN_CASH'
  );
}
