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

  // Desconto de fidelidade não vem daqui: o RPC fidelidade_resgatar já gravou
  // valor_total/desconto no agendamento antes da cobrança.

  // Pagamento integral confirma o agendamento; sinal mantém pendente.
  if (tx.tipo === 'total') {
    updates.pago = true;
    updates.status = 'confirmado';
  }

  await svc.from('agendamentos').update(updates).eq('id', tx.agendamento_id);
}
