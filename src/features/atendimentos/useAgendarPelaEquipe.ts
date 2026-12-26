import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { appointmentsRepo } from '@/repositories/appointments';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteContratadoModel, PacoteTemplateModel, ProfileModel, ServiceModel } from '@/types/models';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { proximaSessao } from './proximaSessao';

/**
 * Leva a equipe para escolher o horário de uma cliente, em /c/:slug/agendamento.
 * Um caminho só para o Novo agendamento (admin e profissional) e a ficha.
 * A profissional agenda para ela mesma; o admin escolhe quem atende. Em pacote já
 * contratado, segue da próxima sessão sem horário, com a profissional do contrato.
 */
export function useAgendarPelaEquipe() {
  const navigate = useNavigate();
  const t = useT();
  const auth = useAuth();

  return async (dados: {
    cliente: Pick<ProfileModel, 'id' | 'nomeCompleto'>;
    service?: ServiceModel | null;
    pacote?: PacoteTemplateModel | null;
    contrato?: PacoteContratadoModel | null;
    /** Pedido da lista de espera: sai da fila quando o horário for marcado. */
    esperaId?: string;
  }): Promise<void> => {
    const { cliente, service, pacote } = dados;
    const clinicaId = dados.contrato?.clinicaId ?? auth.clinicaAtivaId;
    // A página de agendamento vive sob /c/:slug: sem o slug não há para onde ir.
    const slug = auth.clinicasAcessiveis.find((c) => c.clinicaId === clinicaId)?.slug;
    if (!slug || !clinicaId) {
      toast.error(t('adminNovoAgendamento.noClinic'));
      return;
    }

    let contrato = dados.contrato ?? null;
    let sessao: ReturnType<typeof proximaSessao> | undefined;
    if (pacote) {
      try {
        contrato ??= await packagesRepo.contratoAtivo({ clinicaId, clienteId: cliente.id, templateId: pacote.id });
        if (contrato) sessao = proximaSessao(pacote, await appointmentsRepo.listByPackageContract(contrato.id));
      } catch (e) {
        toast.error(humanizeError(e, t('novoAgendamento.pkgLoadError')));
        return;
      }
      if (sessao === null) {
        toast.error(t('novoAgendamento.pkgAllBooked'));
        return;
      }
    }

    const euMesma =
      auth.isProfissional() && auth.userId
        ? {
            id: auth.userId,
            nomeCompleto: auth.userNome ?? '',
            email: auth.userEmail ?? '',
            tipo: 'profissional' as const,
            cargo: auth.userCargo,
            avatarUrl: auth.userAvatarUrl,
          }
        : undefined;

    navigate(`/c/${slug}/agendamento`, {
      state: {
        service: service ?? undefined,
        pacote: pacote ?? undefined,
        profissional: euMesma ?? contrato?.profissional ?? undefined,
        clientId: cliente.id,
        clientName: cliente.nomeCompleto,
        contratoId: contrato?.id,
        esperaId: dados.esperaId,
        ...sessao,
      },
    });
  };
}
