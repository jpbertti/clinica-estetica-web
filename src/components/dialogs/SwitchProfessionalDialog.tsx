import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Users } from 'lucide-react';
import { Modal } from './Modal';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/Button';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import type { AppointmentModel, ProfessionalModel } from '@/types/models';
import { useT } from '@/i18n';
import { EmptyState } from '@/components/common/EmptyState';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioProfissionais = iconeSistema('vazio-profissionais');

interface Props {
  open: boolean;
  appointment: AppointmentModel | null;
  onClose: () => void;
  onSwitched?: () => void;
}

export function SwitchProfessionalDialog({ open, appointment, onClose, onSwitched }: Props) {
  const t = useT();
  const [loading, setLoading] = useState(true);
  const [profs, setProfs] = useState<ProfessionalModel[]>([]);
  const [selected, setSelected] = useState<ProfessionalModel | null>(null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [saving, setSaving] = useState(false);

  const carregar = useEvento(() => {
    if (!open || !appointment?.servicoId) return;
    setStep('pick');
    setSelected(null);
    setLoading(true);
    (async () => {
      try {
        const all = await professionalsRepo.listByService(appointment.servicoId);
        setProfs(all.filter((p) => p.id !== appointment.profissionalId));
      } catch (e) {
        toast.error(humanizeError(e, t('trocarProfissional.loadError')));
      } finally {
        setLoading(false);
      }
    })();
  });
  useEffect(() => {
    carregar();
  }, [open, appointment?.servicoId, appointment?.profissionalId, carregar]);

  const handlePick = async (prof: ProfessionalModel) => {
    if (!appointment) return;
    setSelected(prof);
    setSaving(true);
    try {
      const startDateTime = new Date(appointment.dataHora);
      const duration = appointment.servicoDuracao ?? 60;
      const available = await professionalsRepo.checkProfessionalAvailability(
        prof.id,
        startDateTime,
        duration
      );
      if (!available) {
        toast.error(`${prof.nomeCompleto} ${t('trocarProfissional.noFreeSlot')}`);
        setSelected(null);
        return;
      }
      setStep('confirm');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!selected || !appointment) return;
    setSaving(true);
    try {
      await appointmentsRepo.switchProfessional(appointment.id, selected.id);
      toast.success(t('trocarProfissional.switched'));
      onSwitched?.();
      onClose();
    } catch (e) {
      toast.error(humanizeError(e, t('trocarProfissional.switchError')));
    } finally {
      setSaving(false);
    }
  };

  if (step === 'confirm' && selected) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={t('trocarProfissional.confirmTitle')}
        icon={<Users className="h-6 w-6" />}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setStep('pick')} disabled={saving}>
              {t('comum.voltar')}
            </Button>
            <Button onClick={handleConfirm} loading={saving}>
              {t('trocarProfissional.confirmYes')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink">
          {t('trocarProfissional.confirmQuestionPrefix')}<strong>{selected.nomeCompleto}</strong>?
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('agendaVisao.switchProf')}
      icon={<Users className="h-6 w-6" />}
      size="md"
    >
      {loading ? (
        <p className="text-sm text-ink-muted">{t('trocarProfissional.loading')}</p>
      ) : profs.length === 0 ? (
        <EmptyState variant="compact" icon={<VazioProfissionais />} title={t('trocarProfissional.empty')} />
      ) : (
        <ul className="-mx-2 divide-y divide-divider">
          {profs.map((p) => (
            <li key={p.id}>
              <button type="button"
                onClick={() => handlePick(p)}
                disabled={saving}
                className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-bg disabled:opacity-50"
              >
                <Avatar src={p.avatarUrl} name={p.nomeCompleto} size={40} />
                <div className="flex-1">
                  <p className="font-semibold text-ink">{p.nomeCompleto}</p>
                  {p.cargo && <p className="text-xs text-ink-muted">{p.cargo}</p>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
