import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { useAppConfig } from '@/stores/appConfig';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { captureError } from '@/lib/monitoring';
import { appointmentsRepo, clientApptErrorKey } from '@/repositories/appointments';
import { dataBR, horaBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { ReagendarModal } from './ReagendarModal';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';

interface Props {
  appointment: AppointmentModel;
  restricted: boolean;
  onClose: () => void;
}

/** Reagendar pela cliente. Com menos de 24h, a política da clínica manda falar pelo WhatsApp. */
export function RescheduleModal({ appointment, restricted, onClose }: Props) {
  const t = useT();
  const navigate = useNavigate();
  const whatsapp = useAppConfig((s) => s.whatsapp) ?? undefined;

  if (restricted) {
    return <RestrictedPanel appointment={appointment} whatsapp={whatsapp} onClose={onClose} />;
  }

  // Amanhã é o primeiro dia sugerido.
  const amanha = new Date();
  amanha.setDate(amanha.getDate() + 1);

  return (
    <ReagendarModal
      appointment={appointment}
      title={t('reagendar.newTime')}
      subtitle={t('reagendar.pickSub')}
      initialDate={amanha}
      onClose={onClose}
      onConfirm={async (nova) => {
        try {
          await appointmentsRepo.reagendarComoCliente(appointment.id, nova.toISOString());
        } catch (e) {
          const key = clientApptErrorKey(e);
          toast.error(key ? t(key) : humanizeError(e, t('reagendar.error')));
          throw e;
        }
        toast.success(t('reagendar.success'));
        onClose();
        navigate('/reagendamento-sucesso');
      }}
    />
  );
}

function RestrictedPanel({ appointment, whatsapp, onClose }: { appointment: AppointmentModel; whatsapp?: string; onClose: () => void }) {
  const t = useT();
  // O WhatsApp pode não estar carregado no appConfig (telas cross-clínica),
  // então buscamos direto pela clínica do agendamento, com fallback no prop.
  const [wpp, setWpp] = useState(whatsapp ?? '');
  const buscarWhatsapp = useEvento(() => {
    if (wpp || !appointment.clinicaId) return;
    configuracoesRepo
      .infoPublica(appointment.clinicaId)
      .then((data) => {
        if (data?.whatsapp) setWpp(data.whatsapp);
      })
      // Sem o WhatsApp o botão fica sem número, mas a falha fica registrada.
      .catch((e) => captureError(e, { onde: 'reagendar.whatsappClinica' }));
  });
  useEffect(() => {
    buscarWhatsapp();
  }, [appointment.clinicaId, buscarWhatsapp]);

  const phone = (wpp ?? '').replace(/\D/g, '');
  const prof = appointment.profissionalNome ? ` com ${appointment.profissionalNome}` : '';
  const msg =
    `Olá! Gostaria de cancelar/reagendar o agendamento de ${appointment.servicoNome ?? 'serviço'} ` +
    `no dia ${dataBR(appointment.dataHora)} às ${horaBR(appointment.dataHora)}${prof}.`;
  return (
    <Modal open onClose={onClose} size="sm" ariaLabel={t('reagendar.unavailableTitle')}>
      <div className="flex flex-col items-center pt-2 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-status-warning-light text-status-warning">
          <RefreshCw className="h-7 w-7" />
        </span>
        <h2 className="mt-4 font-display text-xl font-bold text-primary">{t('reagendar.unavailableTitle')}</h2>
        <p className="mt-2 text-sm text-ink-muted">{t('reagendar.unavailableDesc')}</p>
      </div>
      <div className="mt-6 space-y-3">
        {phone && (
          <a
            href={`https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`}
            target="_blank"
            rel="noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-white transition hover:bg-primary-600"
          >
            <WhatsAppIcon className="h-5 w-5" /> {t('reagendar.whatsapp')}
          </a>
        )}
        <Button variant="cancel" className="w-full" onClick={onClose}>
          {t('comum.voltar')}
        </Button>
      </div>
    </Modal>
  );
}
