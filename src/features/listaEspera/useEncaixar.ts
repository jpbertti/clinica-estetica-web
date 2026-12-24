import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { notificationsRepo, waitlistRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export interface ItemEncaixe {
  id: string;
  clienteId: string;
  clienteNome?: string | null;
  servicoId?: string | null;
  servicoNome?: string | null;
  profissionalId?: string | null;
}

/**
 * Encaixar alguém da lista de espera: marca como encaixado, avisa a cliente e
 * leva para criar o agendamento já com cliente, serviço e profissional.
 * Usado na Lista de espera e no Liberar horário (13.6).
 */
export function useEncaixar() {
  const t = useT();
  const navigate = useNavigate();
  const isProf = useLocation().pathname.startsWith('/profissional');
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  return async (item: ItemEncaixe): Promise<boolean> => {
    try {
      await waitlistRepo.updateStatus(item.id, 'encaixado');
      if (clinicaAtivaId) {
        notificationsRepo
          .create({
            userId: item.clienteId,
            clinicaId: clinicaAtivaId,
            titulo: t('listaEspera.slotTitle'),
            mensagem: `${t('listaEspera.slotMsgA')}${item.servicoNome ? ` ${t('listaEspera.slotMsgFor')} ${item.servicoNome}` : ''}${t('listaEspera.slotMsgB')}`,
            tipo: 'agendamento',
            metadata: { listaEsperaId: item.id },
          })
          .catch(() => { /* best-effort */ });
      }
      toast.success(t('listaEspera.fitted'));
      navigate(isProf ? '/profissional/novo-agendamento' : '/admin/agendamentos/novo', {
        state: {
          waitlist: {
            clienteId: item.clienteId,
            clienteNome: item.clienteNome,
            servicoId: item.servicoId,
            profissionalId: item.profissionalId,
          },
        },
      });
      return true;
    } catch (e) {
      toast.error(humanizeError(e, t('listaEspera.fitError')));
      return false;
    }
  };
}
