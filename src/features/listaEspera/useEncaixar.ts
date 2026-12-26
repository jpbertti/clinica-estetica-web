import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useT } from '@/i18n';

export interface ItemEncaixe {
  id: string;
  clienteId: string;
  clienteNome?: string | null;
  servicoId?: string | null;
  profissionalId?: string | null;
}

/**
 * Encaixar alguém da lista de espera: leva para criar o agendamento já com
 * cliente, serviço e profissional. Ela só sai da fila (e só é avisada) quando o
 * horário é marcado, na confirmação (T-24); desistir no caminho não muda nada.
 * Usado na Lista de espera e no Liberar horário (13.6).
 */
export function useEncaixar() {
  const t = useT();
  const navigate = useNavigate();
  const isProf = useLocation().pathname.startsWith('/profissional');

  return (item: ItemEncaixe) => {
    toast(t('listaEspera.escolhaHorario'));
    navigate(isProf ? '/profissional/novo-agendamento' : '/admin/agendamentos/novo', {
      state: {
        waitlist: {
          esperaId: item.id,
          clienteId: item.clienteId,
          clienteNome: item.clienteNome,
          servicoId: item.servicoId,
          profissionalId: item.profissionalId,
        },
      },
    });
  };
}
