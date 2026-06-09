// ============================================================================
// Helper compartilhado: marca um agendamento como pago a partir de uma
// transação de pagamento (pagamentos_transacoes). Usado pelo process-payment
// (cartão, síncrono) e pelo asaas-webhook (PIX, assíncrono).
// ============================================================================

export interface TransacaoLike {
  agendamento_id: string | null;
  metodo: 'pix' | 'cartao_credito';
  tipo: 'total' | 'sinal';
  parcelas: number | null;
  valor: number;
  desconto?: {
    valorOriginal: number;
    descontoValor: number;
    descontoTipo: 'reais' | 'percentual';
    descontoMotivo: string;
    valorTotal: number;
  } | null;
}

// deno-lint-ignore no-explicit-any
export async function markAppointmentPaid(svc: any, tx: TransacaoLike): Promise<void> {
  if (!tx.agendamento_id) return;

  // deno-lint-ignore no-explicit-any
  const updates: Record<string, any> = {
    forma_pagamento: tx.metodo,
    parcelas: tx.metodo === 'cartao_credito' ? tx.parcelas ?? 1 : 1,
    data_pagamento: new Date().toISOString(),
    valor_pago: tx.valor,
    pagamento_tipo: tx.tipo,
  };

  if (tx.desconto) {
    updates.valor_original = tx.desconto.valorOriginal;
    updates.desconto_valor = tx.desconto.descontoValor;
    updates.desconto_tipo = tx.desconto.descontoTipo;
    updates.desconto_motivo = tx.desconto.descontoMotivo;
    updates.valor_total = tx.desconto.valorTotal;
  }

  // Pagamento integral confirma o agendamento; sinal mantém pendente.
  if (tx.tipo === 'total') {
    updates.pago = true;
    updates.status = 'confirmado';
  }

  await svc.from('agendamentos').update(updates).eq('id', tx.agendamento_id);
}
