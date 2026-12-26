// Avisa a cliente da mudança de status (ou do pagamento) e deixa o registro
// para quem fez. Usado pela agenda e pela ficha da cliente. Nunca derruba a
// ação: a mudança já foi gravada quando isto roda.
import { notificationsRepo } from '@/repositories/notifications';
import type { AppointmentModel } from '@/types/models';
import { avisoDeStatus, type NovoStatus } from './notificacaoStatus';

export async function avisarStatus(
  appt: AppointmentModel,
  novo: NovoStatus,
  autorId: string,
  valorPago?: number | null,
): Promise<void> {
  const servico = appt.servicoNome ?? 'procedimento';
  try {
    await notificationsRepo.create({
      userId: appt.clienteId,
      clinicaId: appt.clinicaId ?? null,
      ...avisoDeStatus(appt, novo, valorPago),
    });
    await notificationsRepo.create({
      userId: autorId,
      titulo: 'Alteração Realizada',
      mensagem: `Você alterou o status do agendamento de ${servico} (${appt.clienteNome ?? 'cliente'}) para ${String(novo).replace(/_/g, ' ')}.`,
      tipo: 'logger',
    });
  } catch (e) {
    console.warn('Falha ao notificar:', e);
  }
}
