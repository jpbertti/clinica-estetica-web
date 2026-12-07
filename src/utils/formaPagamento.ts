/** Rótulos legíveis das formas de pagamento (chaves cruas do banco → exibição). */
const FORMA_PAGAMENTO_LABEL: Record<string, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  convenio: 'Convênio',
  outros: 'Outros',
  outro: 'Outros',
};

export function formaPagamentoLabel(key: string | null | undefined): string {
  if (!key) return 'Outros';
  return FORMA_PAGAMENTO_LABEL[key] ?? key;
}

/** Situação de pagamento de um agendamento (cobre pago total, sinal e não pago). */
export interface PaymentInfo {
  /** Pago integralmente. */
  isPaid: boolean;
  /** Sinal pago (parcial) — ainda não quitado. */
  isSinal: boolean;
  /** Valor já recebido (total quando pago; sinal quando parcial; 0 caso contrário). */
  paidAmount: number;
  /** Valor que ainda falta receber. */
  remaining: number;
  /** Rótulo legível da forma de pagamento usada (ou null). */
  formaLabel: string | null;
  /** Rótulo de status: "Pago" | "Sinal pago" | "Não pago". */
  statusLabel: string;
}

export function getPaymentInfo(a: {
  pago?: boolean | null;
  valorTotal?: number | null;
  valorPago?: number | null;
  pagamentoTipo?: string | null;
  formaPagamento?: string | null;
}): PaymentInfo {
  const total = Number(a.valorTotal ?? 0);
  const isPaid = !!a.pago;
  const sinalValor = Number(a.valorPago ?? 0);
  const isSinal = !isPaid && a.pagamentoTipo === 'sinal' && sinalValor > 0;
  const paidAmount = isPaid ? total : isSinal ? sinalValor : 0;
  const remaining = isPaid ? 0 : Math.max(total - (isSinal ? sinalValor : 0), 0);
  return {
    isPaid,
    isSinal,
    paidAmount,
    remaining,
    formaLabel: a.formaPagamento ? formaPagamentoLabel(a.formaPagamento) : null,
    statusLabel: isPaid ? 'Pago' : isSinal ? 'Sinal pago' : 'Não pago',
  };
}

/** Reescreve as chaves de um mapa { forma_crua: valor } para os rótulos legíveis. */
export function relabelFormasPagamento(rec: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) {
    const label = formaPagamentoLabel(k);
    out[label] = (out[label] ?? 0) + v;
  }
  return out;
}
