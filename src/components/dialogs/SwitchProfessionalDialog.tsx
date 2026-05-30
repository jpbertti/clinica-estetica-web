import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Users } from 'lucide-react';
import { Modal } from './Modal';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/Button';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import type { AppointmentModel, ProfessionalModel } from '@/types/models';

interface Props {
  open: boolean;
  appointment: AppointmentModel | null;
  onClose: () => void;
  onSwitched?: () => void;
}

export function SwitchProfessionalDialog({ open, appointment, onClose, onSwitched }: Props) {
  const [loading, setLoading] = useState(true);
  const [profs, setProfs] = useState<ProfessionalModel[]>([]);
  const [selected, setSelected] = useState<ProfessionalModel | null>(null);
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !appointment?.servicoId) return;
    setStep('pick');
    setSelected(null);
    setLoading(true);
    (async () => {
      try {
        const all = await professionalsRepo.listByService(appointment.servicoId);
        setProfs(all.filter((p) => p.id !== appointment.profissionalId));
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar profissionais.');
      } finally {
        setLoading(false);
      }
    })();
  }, [open, appointment?.servicoId, appointment?.profissionalId]);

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
        toast.error(`${prof.nomeCompleto} não tem agenda livre neste horário.`);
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
      toast.success('Profissional alterado com sucesso!');
      onSwitched?.();
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao trocar profissional.');
    } finally {
      setSaving(false);
    }
  };

  if (step === 'confirm' && selected) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Confirmar Troca"
        icon={<Users className="h-6 w-6" />}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setStep('pick')} disabled={saving}>
              Voltar
            </Button>
            <Button onClick={handleConfirm} loading={saving}>
              Sim, trocar
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink">
          Deseja realmente trocar para o profissional <strong>{selected.nomeCompleto}</strong>?
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Trocar Profissional"
      icon={<Users className="h-6 w-6" />}
      size="md"
    >
      {loading ? (
        <p className="text-sm text-ink-muted">Carregando profissionais...</p>
      ) : profs.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Não há outros profissionais cadastrados para este serviço.
        </p>
      ) : (
        <ul className="-mx-2 divide-y divide-divider">
          {profs.map((p) => (
            <li key={p.id}>
              <button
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
