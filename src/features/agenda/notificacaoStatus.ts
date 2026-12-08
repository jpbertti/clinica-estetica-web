// Aviso para a cliente quando a equipe muda o status ou lança o pagamento de
// um atendimento pela agenda. O texto em português fica como reserva; a tela
// da cliente traduz pelas chaves de `metadata.i18n`.
import type { AppointmentModel, AppointmentStatus } from '@/types/models';
import type { Json } from '@/types/database';
import { moeda, diaMes, horaMin } from '@/utils/format';

export type NovoStatus = AppointmentStatus | 'pagar';

export interface AvisoStatus {
  titulo: string;
  mensagem: string;
  tipo: string;
  metadata?: Json;
}

type ComAviso = 'concluido' | 'confirmado' | 'cancelado' | 'no_show' | 'pagar';

const BASE: Record<ComAviso, { titulo: string; tipo: string; i18n: string }> = {
  concluido: { titulo: 'Atendimento Finalizado', tipo: 'concluido', i18n: 'completed' },
  confirmado: { titulo: 'Agendamento Confirmado', tipo: 'confirmado', i18n: 'confirmed' },
  cancelado: { titulo: 'Agendamento Cancelado', tipo: 'cancelamento', i18n: 'cancelled' },
  no_show: { titulo: 'No-show Registrado', tipo: 'no_show', i18n: 'noshow' },
  pagar: { titulo: 'Pagamento Lançado', tipo: 'pagamento', i18n: 'payment' },
};

const temAviso = (s: NovoStatus): s is ComAviso => s in BASE;

/** Aviso da cliente para o novo status. `valorPago` só vale no lançamento de pagamento. */
export function avisoDeStatus(
  appt: Pick<AppointmentModel, 'dataHora' | 'servicoNome'>,
  novo: NovoStatus,
  valorPago?: number | null,
): AvisoStatus {
  const servico = appt.servicoNome ?? 'procedimento';
  const quando = `${diaMes(appt.dataHora)} às ${horaMin(appt.dataHora)}`;
  if (!temAviso(novo)) {
    return {
      titulo: 'Status de Agendamento',
      mensagem: `O status do seu agendamento de ${servico} foi atualizado.`,
      tipo: 'status_change',
    };
  }
  const base = BASE[novo];
  const valor = novo === 'pagar' && valorPago != null ? valorPago : undefined;
  const textos: Record<ComAviso, string> = {
    concluido: `Seu atendimento de ${servico} em ${quando} foi finalizado.`,
    confirmado: `Seu agendamento de ${servico} foi confirmado para ${quando}.`,
    cancelado: `Seu agendamento de ${servico} para ${quando} foi cancelado.`,
    no_show: `Registramos sua ausência em ${servico} em ${quando}.`,
    pagar: `Pagamento do atendimento de ${servico} em ${quando} registrado${valor != null ? `. Valor: ${moeda(valor)}` : ''}.`,
  };
  const mensagem = textos[novo];
  return {
    titulo: base.titulo,
    mensagem,
    tipo: base.tipo,
    metadata: {
      ...(valor != null ? { valor } : {}),
      i18n: {
        titleKey: `notificacoes.${base.i18n}.title`,
        msgKey: base.i18n === 'payment' && valor == null ? 'notificacoes.payment.msgNoValue' : `notificacoes.${base.i18n}.msg`,
        params: { servico },
        dt: appt.dataHora,
        ...(valor != null ? { valor } : {}),
      },
    },
  };
}
