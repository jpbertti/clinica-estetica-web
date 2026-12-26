import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { appointmentsRepo } from '@/repositories/appointments';
import { notificationsRepo } from '@/repositories/notifications';
import { useT } from '@/i18n';
import { ReagendarModal } from './ReagendarModal';
import { humanizeError } from '@/lib/errors';
import { diaMes, horaMin } from '@/utils/format';

interface Props {
  appointment: AppointmentModel;
  /** Quem está executando (usado para mensagem de log no histórico). */
  actorId: string | null;
  onClose: () => void;
  onRescheduled?: () => void;
}

/** Reagendar pelo admin ou pela profissional: mesmo modal da cliente, avisando a cliente da troca. */
export function AdminRescheduleModal({ appointment, actorId, onClose, onRescheduled }: Props) {
  const t = useT();
  // Remarcar um cancelado faz o atendimento voltar como confirmado: diz antes (T-39).
  const cancelado = appointment.status === 'cancelado';

  const confirmar = async (nova: Date) => {
    try {
      await appointmentsRepo.reschedule(appointment.id, nova.toISOString());
    } catch (e) {
      toast.error(humanizeError(e, t('reagendar.error')));
      throw e;
    }

    const dateStr = diaMes(nova);
    const timeStr = horaMin(nova);
    const servico = appointment.servicoNome ?? 'procedimento';

    // Notifica cliente
    try {
      await notificationsRepo.create({
        userId: appointment.clienteId,
        clinicaId: appointment.clinicaId ?? null,
        titulo: 'Agendamento Reagendado',
        mensagem: `Seu agendamento de ${servico} foi alterado para ${dateStr} às ${timeStr}.`,
        tipo: 'reagendamento',
        metadata: {
          i18n: {
            titleKey: 'notificacoes.reschedule.title',
            msgKey: 'notificacoes.reschedule.msg',
            params: { servico },
            dt: nova.toISOString(),
          },
        },
      });
    } catch (e) {
      console.warn('Falha ao notificar cliente:', e);
    }
    // Log do executor
    if (actorId) {
      try {
        await notificationsRepo.create({
          userId: actorId,
          titulo: 'Alteração Realizada',
          mensagem: `Você reagendou o atendimento de ${servico} (${appointment.clienteNome ?? 'cliente'}) para ${dateStr} às ${timeStr}.`,
          tipo: 'logger',
        });
      } catch (e) {
        console.warn('Falha ao registrar log:', e);
      }
    }

    toast.success(t('reagendar.success'));
    onRescheduled?.();
    onClose();
  };

  return (
    <ReagendarModal
      appointment={appointment}
      title={t('reagendar.adminTitle')}
      subtitle={`${t('reagendar.adminPickPrefix')}${appointment.clienteNome ?? t('reagendar.theClient')}.`}
      initialDate={new Date(appointment.dataHora)}
      aviso={cancelado ? t(appointment.reembolsoPendente ? 'reagendar.voltaAValerDevolucao' : 'reagendar.voltaAValer') : undefined}
      confirmLabel={cancelado ? t('reagendar.confirmReativar') : undefined}
      onClose={onClose}
      onConfirm={confirmar}
    />
  );
}
