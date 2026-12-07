// ============================================================================
// Helper compartilhado: aplica no agendamento o resultado de uma transação de
// pagamento (pagamentos_transacoes). Usado pelo process-payment (cartão,
// síncrono) e pelo asaas-webhook (PIX e estornos, assíncrono).
//
// A regra fica no banco, numa transação só:
// - fn_pagamento_confirmar: confirma só agendamento pendente ou confirmado.
//   Se o agendamento já foi cancelado ou encerrado, não volta a confirmar e
//   fica marcado para a clínica devolver o valor (reembolso_pendente).
// - fn_pagamento_estornar: desfaz o pagamento do agendamento, lança o estorno
//   no caixa e tira os pontos de fidelidade do atendimento.
// Desconto de fidelidade não vem daqui: o RPC fidelidade_resgatar já gravou
// valor_total/desconto no agendamento antes da cobrança.
// ============================================================================

import type { SupabaseClient } from './tipos.ts';

/** Devolve true se o agendamento ficou com o pagamento. */
export async function markAppointmentPaid(svc: SupabaseClient, transacaoId: string): Promise<boolean> {
  const { data, error } = await svc.rpc('fn_pagamento_confirmar', { p_transacao: transacaoId });
  if (error) throw error;
  return data === true;
}

/** Estorno ou chargeback: desfaz o pagamento do agendamento. */
export async function markAppointmentRefunded(svc: SupabaseClient, transacaoId: string): Promise<void> {
  const { error } = await svc.rpc('fn_pagamento_estornar', { p_transacao: transacaoId });
  if (error) throw error;
}
