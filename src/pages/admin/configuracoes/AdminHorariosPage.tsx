import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CalendarOff,
  Clock,
  Lock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const DIA_KEYS = [
  'day.full.0', 'day.full.1', 'day.full.2', 'day.full.3',
  'day.full.4', 'day.full.5', 'day.full.6',
];

interface ClinicHour {
  id?: string;
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
  fechado: boolean;
}

interface ClinicBlock {
  id: string;
  data: string;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  dia_todo: boolean;
  motivo?: string | null;
  usuario_id?: string | null;
}

const trimSec = (t: string) => (t ?? '').slice(0, 5);
const toMin = (t: string) => {
  if (!t) return 0;
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
};

export default function AdminHorariosPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId } = useAuth();
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState<ClinicHour[]>([]);
  const [blocks, setBlocks] = useState<ClinicBlock[]>([]);
  const [savingHours, setSavingHours] = useState(false);
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [deleteBlockId, setDeleteBlockId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [hRes, bRes] = await Promise.all([
        supabase.from('horarios_clinica').select('*').order('dia_semana'),
        supabase
          .from('bloqueios_agenda')
          .select('*')
          .is('profissional_id', null)
          .order('data', { ascending: true }),
      ]);
      if (hRes.error) throw hRes.error;
      if (bRes.error) throw bRes.error;

      const map = new Map<number, any>();
      (hRes.data ?? []).forEach((r: any) => map.set(r.dia_semana, r));
      const filled: ClinicHour[] = Array.from({ length: 7 }, (_, d) => {
        const r = map.get(d);
        return {
          id: r?.id,
          diaSemana: d,
          horaInicio: trimSec(r?.hora_inicio ?? '08:00'),
          horaFim: trimSec(r?.hora_fim ?? '18:00'),
          fechado: r?.fechado ?? d === 0,
        };
      });
      setHours(filled);
      setBlocks(bRes.data as ClinicBlock[]);
    } catch (e: any) {
      toast.error(e?.message ?? t('chr.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveHours = async () => {
    for (const h of hours) {
      if (!h.fechado && toMin(h.horaFim) <= toMin(h.horaInicio)) {
        toast.error(`${t('prof.config.invalidHourPrefix')} ${t(DIA_KEYS[h.diaSemana])}.`);
        return;
      }
    }
    setSavingHours(true);
    try {
      for (const h of hours) {
        if (h.id) {
          await supabase
            .from('horarios_clinica')
            .update({
              hora_inicio: h.horaInicio,
              hora_fim: h.horaFim,
              fechado: h.fechado,
            })
            .eq('id', h.id);
        } else {
          await supabase.from('horarios_clinica').insert({
            dia_semana: h.diaSemana,
            hora_inicio: h.horaInicio,
            hora_fim: h.horaFim,
            fechado: h.fechado,
          });
        }
      }
      toast.success(t('chr.saved'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSavingHours(false);
    }
  };

  const removeBlock = async () => {
    if (!deleteBlockId) return;
    try {
      const { error } = await supabase
        .from('bloqueios_agenda')
        .delete()
        .eq('id', deleteBlockId);
      if (error) throw error;
      setBlocks((b) => b.filter((x) => x.id !== deleteBlockId));
      setDeleteBlockId(null);
      toast.success(t('prof.config.blockRemoved'));
    } catch (e: any) {
      toast.error(e?.message ?? t('prof.config.removeError'));
    }
  };

  return (
    <div>
      <PageHeader
        title={t('chr.title')}
        subtitle={t('chr.subtitle')}
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/admin/configuracoes')}
          >
            {t('common.voltar')}
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : (
        <>
          <Card className="mb-6">
            <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
              <Clock className="h-5 w-5" /> {t('chr.hoursSection')}
            </h3>
            <ul className="divide-y divide-divider">
              {hours.map((h) => (
                <li key={h.diaSemana} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="w-32 shrink-0">
                    <p className="font-semibold text-primary">{t(DIA_KEYS[h.diaSemana])}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={h.horaInicio}
                      disabled={h.fechado}
                      onChange={(e) =>
                        setHours(
                          hours.map((x) =>
                            x.diaSemana === h.diaSemana ? { ...x, horaInicio: e.target.value } : x
                          )
                        )
                      }
                      className="input-field !py-2"
                    />
                    <span className="text-ink-muted">{t('common.to')}</span>
                    <input
                      type="time"
                      value={h.horaFim}
                      disabled={h.fechado}
                      onChange={(e) =>
                        setHours(
                          hours.map((x) =>
                            x.diaSemana === h.diaSemana ? { ...x, horaFim: e.target.value } : x
                          )
                        )
                      }
                      className="input-field !py-2"
                    />
                  </div>
                  <label className="ml-auto inline-flex items-center gap-2 text-sm">
                    <Switch
                      checked={!h.fechado}
                      onChange={(v) =>
                        setHours(
                          hours.map((x) =>
                            x.diaSemana === h.diaSemana ? { ...x, fechado: !v } : x
                          )
                        )
                      }
                    />
                    <span className={cn('font-semibold', h.fechado ? 'text-ink-muted' : 'text-primary')}>
                      {h.fechado ? t('prof.config.closed') : t('chr.open')}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end">
              <Button leftIcon={<Save className="h-4 w-4" />} loading={savingHours} onClick={saveHours}>
                {t('prof.config.saveHours')}
              </Button>
            </div>
          </Card>

          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-primary">
              {t('chr.blocksTitle')}
            </h2>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setNewBlockOpen(true)}>
              {t('prof.config.newBlock')}
            </Button>
          </div>

          {blocks.length === 0 ? (
            <EmptyState
              icon={<CalendarOff className="h-10 w-10" />}
              title={t('chr.noBlocks')}
            />
          ) : (
            <Card className="!p-0">
              <ul className="divide-y divide-divider">
                {blocks.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="rounded-md bg-status-error-light p-2 text-status-error">
                      <Lock className="h-4 w-4" />
                    </span>
                    <div className="flex-1">
                      <p className="font-display text-base font-bold text-primary">
                        {formatDateBR(b.data)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {b.dia_todo
                          ? t('prof.config.allDay')
                          : `${trimSec(b.hora_inicio ?? '')} - ${trimSec(b.hora_fim ?? '')}`}
                        {b.motivo ? ` · ${b.motivo}` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => setDeleteBlockId(b.id)}
                      className="rounded-md p-2 text-status-error hover:bg-status-error-light"
                      title={t('common.remover')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <NewBlockModal
        open={newBlockOpen}
        onClose={() => setNewBlockOpen(false)}
        onCreated={async () => {
          setNewBlockOpen(false);
          await load();
        }}
        userId={userId}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={t('prof.config.removeBlockTitle')}
        message={t('prof.config.cannotUndo')}
        confirmLabel={t('common.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}

function NewBlockModal({
  open,
  onClose,
  onCreated,
  userId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  userId: string | null;
}) {
  const t = useT();
  const [data, setData] = useState(today());
  const [diaTodo, setDiaTodo] = useState(true);
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFim, setHoraFim] = useState('18:00');
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setData(today());
    setDiaTodo(true);
    setHoraInicio('08:00');
    setHoraFim('18:00');
    setMotivo('');
    setSaving(false);
  }, [open]);

  const handleSave = async () => {
    if (!data) {
      toast.error(t('prof.config.chooseDate'));
      return;
    }
    if (!diaTodo && toMin(horaFim) <= toMin(horaInicio)) {
      toast.error(t('prof.config.endAfterStart'));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('bloqueios_agenda').insert({
        data,
        dia_todo: diaTodo,
        hora_inicio: diaTodo ? null : horaInicio,
        hora_fim: diaTodo ? null : horaFim,
        motivo: motivo.trim() || 'Bloqueio administrativo (Clínica)',
        profissional_id: null,
        usuario_id: userId,
      });
      if (error) throw error;
      toast.success(t('prof.config.blockCreated'));
      onCreated();
    } catch (e: any) {
      toast.error(e?.message ?? t('prof.config.createBlockError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('chr.newBlockTitle')}
      icon={<Lock className="h-5 w-5" />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="text" onClick={onClose} disabled={saving}>
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {t('common.salvar')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input type="date" label={t('prof.config.fieldDate')} value={data} min={today()} onChange={(e) => setData(e.target.value)} />
        <label className="inline-flex items-center gap-2 text-sm">
          <Switch checked={diaTodo} onChange={setDiaTodo} />
          <span className="font-semibold text-primary">{t('prof.config.allDayField')}</span>
        </label>
        {!diaTodo && (
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" label={t('prof.config.start')} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            <Input type="time" label={t('prof.config.end')} value={horaFim} onChange={(e) => setHoraFim(e.target.value)} />
          </div>
        )}
        <Input
          label={t('prof.config.reason')}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={t('chr.reasonPlaceholder')}
        />
      </div>
    </Modal>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-divider'
      )}
      aria-pressed={checked}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
          checked ? 'translate-x-4' : 'translate-x-1'
        )}
      />
    </button>
  );
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function formatDateBR(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
