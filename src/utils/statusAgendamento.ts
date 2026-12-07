/**
 * Cor do selo de cada status de agendamento, igual em todas as telas:
 * pendente amarelo, confirmado verde, concluído azul, cancelado vermelho,
 * falta amarela. Status desconhecido sai como pendente.
 */
export type TomStatus = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const TOM: Record<string, TomStatus> = {
  pendente: 'warning',
  confirmado: 'success',
  concluido: 'info',
  cancelado: 'error',
  ausente: 'warning',
  no_show: 'warning',
};

export const tomStatusAgendamento = (status: string): TomStatus => TOM[status] ?? 'warning';

/** Classes de fundo e texto de cada tom (as mesmas do <Badge>). */
export const CLASSES_TOM: Record<TomStatus, string> = {
  success: 'bg-status-success-light text-status-success',
  warning: 'bg-status-warning-light text-status-warning',
  error: 'bg-status-error-light text-status-error',
  info: 'bg-status-info-light text-status-info',
  neutral: 'bg-divider/40 text-ink',
};
