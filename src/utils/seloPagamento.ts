// ============================================================================
// Selo de pagamento do agendamento e do pacote, lido só dos registros que o
// servidor grava (valor_pago_online e pago_online). Nada do que a tela manda
// muda o selo: o banco trava esses campos (migration 20261225000000).
// ============================================================================

export type SeloPagamento =
  | { tipo: 'online' }
  | { tipo: 'parcial'; pct: number }
  | { tipo: 'pago' }
  | null;

/**
 * Agendamento:
 * - "Pago (online)": o online cobriu o total, ou é sessão de pacote pago online;
 * - "Pago": pago, com alguma parte recebida na clínica;
 * - "Pago (parcial - N%)": só parte entrou online e o resto está em aberto.
 */
export function seloAgendamento(a: {
  pago?: boolean | null;
  valorTotal?: number | null;
  valorPagoOnline?: number | null;
  pacotePagoOnline?: boolean;
}): SeloPagamento {
  if (a.pacotePagoOnline) return { tipo: 'online' };
  const online = Number(a.valorPagoOnline ?? 0);
  const total = Number(a.valorTotal ?? 0);
  if (online > 0 && online >= total) return { tipo: 'online' };
  if (a.pago) return { tipo: 'pago' };
  if (online > 0 && total > 0) {
    // Arredonda, mas nunca mostra 0% nem 100% num pagamento parcial.
    return { tipo: 'parcial', pct: Math.min(99, Math.max(1, Math.round((online / total) * 100))) };
  }
  return null;
}

export type SeloPacote = 'online' | 'clinica' | 'aguardando_online' | 'pagar_na_clinica';

/** Pacote: pago online, pago na clínica ou ainda em aberto (pela escolha feita). */
export function seloPacote(p: {
  pago?: boolean;
  pagoOnline?: boolean;
  pagamentoEscolha?: 'online' | 'clinica';
}): SeloPacote {
  if (p.pagoOnline) return 'online';
  if (p.pago) return 'clinica';
  return p.pagamentoEscolha === 'online' ? 'aguardando_online' : 'pagar_na_clinica';
}
