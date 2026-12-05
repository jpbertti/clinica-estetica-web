import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { appointmentsRepo } from '@/repositories/appointments';
import { notificationsRepo } from '@/repositories/notifications';
import { useT } from '@/i18n';
import { ReagendarModal } from '@/components/agenda/ReagendarModal';
import { humanizeError } from '@/lib/errors';

interface Props {
  appointment: AppointmentModel;
  /** Quem está executando (usado para mensagem de log no histórico). */
  actorId: string | null;
  onClose: () => void;
  onRescheduled?: () => void;
}

/** Reagendar pelo admin ou pela profissional: mesmo modal da cliente, avisando a cliente da troca. */
export function AdminRescheduleSheet({ appointment, actorId, onClose, onRescheduled }: Props) {
  const t = useT();

  const confirmar = async (nova: Date) => {
    try {
      await appointmentsRepo.reschedule(appointment.id, nova.toISOString());
    } catch (e: any) {
      toast.error(humanizeError(e, t('resch.error')));
      throw e;
    }

    const dateStr = `${String(nova.getDate()).padStart(2, '0')}/${String(nova.getMonth() + 1).padStart(2, '0')}`;
    const timeStr = `${String(nova.getHours()).padStart(2, '0')}:${String(nova.getMinutes()).padStart(2, '0')}`;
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
            titleKey: 'notif.reschedule.title',
            msgKey: 'notif.reschedule.msg',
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

    toast.success(t('resch.success'));
    onRescheduled?.();
    onClose();
  };

  return (
    <ReagendarModal
      appointment={appointment}
      title={t('resch.adminTitle')}
      subtitle={`${t('resch.adminPickPrefix')}${appointment.clienteNome ?? t('resch.theClient')}.`}
      initialDate={new Date(appointment.dataHora)}
      onClose={onClose}
      onConfirm={confirmar}
    />
  );
}
