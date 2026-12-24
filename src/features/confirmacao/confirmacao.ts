// Confirmação inteligente (item 13.6): regras puras das telas.
import type { AppointmentModel } from '@/types/models';

/** Prazos que a clínica escolhe na tela Lembretes (o banco aceita de 1 a 48 h). */
export const PRAZOS_CONFIRMACAO = [2, 4, 6, 12, 24] as const;

export type SituacaoPresenca = 'confirmou' | 'sem_resposta' | null;

const ABERTO = new Set(['pendente', 'confirmado']);

/** Atendimento ainda por acontecer, pendente ou confirmado. */
export function emAberto(ag: Pick<AppointmentModel, 'status' | 'dataHora'>, agora = new Date()): boolean {
  return ABERTO.has(ag.status) && new Date(ag.dataHora).getTime() > agora.getTime();
}

/**
 * Selo da agenda da clínica: "Confirmou" quando a presença foi confirmada;
 * "Sem resposta" quando a clínica já foi avisada e a cliente não respondeu.
 * Atendimento encerrado não mostra selo.
 */
export function situacaoPresenca(
  ag: Pick<AppointmentModel, 'status' | 'dataHora' | 'presencaConfirmadaEm' | 'presencaAvisoEm'>,
  agora = new Date(),
): SituacaoPresenca {
  if (!emAberto(ag, agora)) return null;
  if (ag.presencaConfirmadaEm) return 'confirmou';
  if (ag.presencaAvisoEm) return 'sem_resposta';
  return null;
}

/** A cliente pode tocar em "Confirmar presença" no cartão da agenda dela. */
export function podeConfirmarPresenca(
  ag: Pick<AppointmentModel, 'status' | 'dataHora' | 'presencaConfirmadaEm'>,
  agora = new Date(),
): boolean {
  return emAberto(ag, agora) && !ag.presencaConfirmadaEm;
}

/** O id do agendamento numa notificação de lembrete (snake_case) ou de sem confirmação. */
export function agendamentoDaNotificacao(metadata: Record<string, unknown> | null | undefined): string | null {
  const v = metadata?.agendamentoId ?? metadata?.agendamento_id;
  return typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
}

/** Link "Ligar" (tel:) com só os dígitos; null sem telefone. */
export function linkLigar(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '');
  return d.length >= 8 ? `tel:${d}` : null;
}

/** "24/12 · 14:00": dia e hora do atendimento no cartão e nas mensagens. */
export function quandoCurto(dataHora: string | Date): string {
  const d = new Date(dataHora);
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} · ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}
