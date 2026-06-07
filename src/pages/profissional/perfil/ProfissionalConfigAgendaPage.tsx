import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CalendarOff,
  Clock,
  Lock,
  Plus,
  Save,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { professionalsRepo } from '@/repositories/professionals';
import { notificationsRepo } from '@/repositories/notifications';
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

interface WorkingHour {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
  fechado: boolean;
}
interface LunchHour {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
  ativo: boolean;
}
interface BlockRow {
  id: string;
  data: string;
  dia_todo: boolean;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  motivo?: string | null;
}

type Tab = 0 | 1 | 2;

export default function ProfissionalConfigAgendaPage() {
  const navigate = useNavigate();
  const tr = useT();
  const [searchParams] = useSearchParams();
  const initialTab = (Number(searchParams.get('tab') ?? '0') || 0) as Tab;
  const { userId, clinicaAtivaId } = useAuth();

  const [tab, setTab] = useState<Tab>(initialTab);
  const [clinicDays, setClinicDays] = useState<Set<number>>(new Set());

  const [working, setWorking] = useState<WorkingHour[]>([]);
  const [savingWork, setSavingWork] = useState(false);

  const [lunch, setLunch] = useState<LunchHour[]>([]);
  const [savingLunch, setSavingLunch] = useState(false);

  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [deleteBlockId, setDeleteBlockId] = useState<string | null>(null);

  const { data: cfgData, isLoading: loading } = useQuery({
    queryKey: ['prof', 'config-agenda', userId, clinicaAtivaId],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const uId = userId as string;
      const [days, workRows, lunchRows, blockRows] = await Promise.all([
        professionalsRepo.getClinicAvailabilityDays(cId),
        professionalsRepo.getWorkingHours(uId, cId),
        professionalsRepo.getLunchHours(uId, cId),
        professionalsRepo.listAgendaBlocks(cId, uId, today()),
      ]);
      const workMap = new Map<number, any>();
      workRows.forEach((r: any) => workMap.set(r.dia_semana, r));
      const work: WorkingHour[] = Array.from({ length: 7 }, (_, d) => {
        const r = workMap.get(d);
        return {
          diaSemana: d,
          horaInicio: trimSeconds(r?.hora_inicio ?? '08:00'),
          horaFim: trimSeconds(r?.hora_fim ?? '18:00'),
          fechado: r?.fechado ?? false,
        };
      });
      const lunchMap = new Map<number, any>();
      lunchRows.forEach((r: any) => lunchMap.set(r.dia_semana, r));
      const lunchArr: LunchHour[] = Array.from({ length: 7 }, (_, d) => {
        const r = lunchMap.get(d);
        return {
          diaSemana: d,
          horaInicio: trimSeconds(r?.hora_inicio ?? '12:00'),
          horaFim: trimSeconds(r?.hora_fim ?? '13:00'),
          ativo: r?.ativo ?? d !== 0,
        };
      });
      return { days, work, lunchArr, blocks: blockRows as BlockRow[] };
    },
  });

  // Semeia o estado editável quando os dados chegam (ou mudam de clínica).
  useEffect(() => {
    if (!cfgData) return;
    setClinicDays(cfgData.days);
    setWorking(cfgData.work);
    setLunch(cfgData.lunchArr);
    setBlocks(cfgData.blocks);
  }, [cfgData]);

  const saveWorking = async () => {
    if (!userId || !clinicaAtivaId) return;
    for (const w of working) {
      if (!w.fechado && clinicDays.size > 0 && !clinicDays.has(w.diaSemana)) {
        toast.error(`${tr('prof.config.clinicNotOpenPrefix')} ${tr(DIA_KEYS[w.diaSemana]).toLowerCase()}.`);
        return;
      }
      if (!w.fechado && timeToMin(w.horaFim) <= timeToMin(w.horaInicio)) {
        toast.error(`${tr('prof.config.invalidHourPrefix')} ${tr(DIA_KEYS[w.diaSemana])}.`);
        return;
      }
    }
    setSavingWork(true);
    try {
      for (const w of working) {
        await professionalsRepo.upsertWorkingHour(
          userId,
          clinicaAtivaId,
          w.diaSemana,
          w.horaInicio,
          w.horaFim,
          w.fechado
        );
      }
      const ativos = working
        .filter((w) => !w.fechado && (clinicDays.size === 0 || clinicDays.has(w.diaSemana)))
        .map((w) => tr(DIA_KEYS[w.diaSemana]).slice(0, 3))
        .join(', ');
      try {
        await notificationsRepo.create({
          userId,
          titulo: tr('prof.config.notifHoursTitle'),
          mensagem: ativos
            ? `${tr('prof.config.notifHoursMsgA')} (${ativos}).`
            : tr('prof.config.notifHoursAllClosed'),
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success(tr('prof.config.hoursSaved'));
    } catch (e: any) {
      toast.error(e?.message ?? tr('common.saveError'));
    } finally {
      setSavingWork(false);
    }
  };

  const saveLunch = async () => {
    if (!userId || !clinicaAtivaId) return;
    for (const l of lunch) {
      if (l.ativo && clinicDays.size > 0 && !clinicDays.has(l.diaSemana)) {
        toast.error(`${tr('prof.config.clinicNotOpenPrefix')} ${tr(DIA_KEYS[l.diaSemana]).toLowerCase()}.`);
        return;
      }
      if (l.ativo && timeToMin(l.horaFim) <= timeToMin(l.horaInicio)) {
        toast.error(`${tr('prof.config.invalidLunchPrefix')} ${tr(DIA_KEYS[l.diaSemana])}.`);
        return;
      }
    }
    setSavingLunch(true);
    try {
      for (const l of lunch) {
        await professionalsRepo.upsertLunchHour(
          userId,
          clinicaAtivaId,
          l.diaSemana,
          l.horaInicio,
          l.horaFim,
          l.ativo
        );
      }
      const ativos = lunch.filter((l) => l.ativo).map((l) => tr(DIA_KEYS[l.diaSemana]).slice(0, 3));
      try {
        await notificationsRepo.create({
          userId,
          titulo: tr('prof.config.notifLunchTitle'),
          mensagem: ativos.length
            ? `${tr('prof.config.notifLunchMsgA')} (${ativos.join(', ')}).`
            : tr('prof.config.notifLunchAllRemoved'),
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success(tr('prof.config.lunchSaved'));
    } catch (e: any) {
      toast.error(e?.message ?? tr('common.saveError'));
    } finally {
      setSavingLunch(false);
    }
  };

  const removeBlock = async () => {
    if (!deleteBlockId) return;
    try {
      await professionalsRepo.removeAgendaBlock(deleteBlockId);
      setBlocks((b) => b.filter((x) => x.id !== deleteBlockId));
      setDeleteBlockId(null);
      toast.success(tr('prof.config.blockRemoved'));
    } catch (e: any) {
      toast.error(e?.message ?? tr('prof.config.removeError'));
    }
  };

  const reloadBlocks = async () => {
    if (!userId) return;
    const list = await professionalsRepo.listAgendaBlocks(userId, today());
    setBlocks(list as BlockRow[]);
  };

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 0, label: tr('prof.perfil.workHours'), icon: <Clock className="h-4 w-4" /> },
    { id: 1, label: tr('prof.perfil.lunch'), icon: <Utensils className="h-4 w-4" /> },
    { id: 2, label: tr('prof.perfil.block'), icon: <Lock className="h-4 w-4" /> },
  ];

  return (
    <div>
      <PageHeader
        title={tr('prof.config.title')}
        subtitle={tr('prof.config.subtitle')}
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/profissional/perfil')}
          >
            {tr('common.voltar')}
          </Button>
        }
      />

      <div className="mb-4 flex gap-2 overflow-x-auto rounded-lg border border-divider bg-white p-1 shadow-card">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition',
              tab === tb.id ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg'
            )}
          >
            {tb.icon}
            <span className="whitespace-nowrap">{tb.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <Loading />
      ) : tab === 0 ? (
        <WorkingTab
          rows={working}
          onChange={setWorking}
          clinicDays={clinicDays}
          onSave={saveWorking}
          saving={savingWork}
        />
      ) : tab === 1 ? (
        <LunchTab
          rows={lunch}
          working={working}
          onChange={setLunch}
          clinicDays={clinicDays}
          onSave={saveLunch}
          saving={savingLunch}
        />
      ) : (
        <BlocksTab
          blocks={blocks}
          onRequestDelete={(id) => setDeleteBlockId(id)}
          onRequestNew={() => setNewBlockOpen(true)}
        />
      )}

      <NewBlockModal
        open={newBlockOpen}
        profissionalId={userId}
        onClose={() => setNewBlockOpen(false)}
        onCreated={async () => {
          setNewBlockOpen(false);
          await reloadBlocks();
        }}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={tr('prof.config.removeBlockTitle')}
        message={tr('prof.config.cannotUndo')}
        confirmLabel={tr('common.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}

function WorkingTab({
  rows,
  onChange,
  clinicDays,
  onSave,
  saving,
}: {
  rows: WorkingHour[];
  onChange: (r: WorkingHour[]) => void;
  clinicDays: Set<number>;
  onSave: () => void;
  saving: boolean;
}) {
  const t = useT();
  return (
    <Card>
      <ul className="divide-y divide-divider">
        {rows.map((r) => {
          const isClinicClosed = clinicDays.size > 0 && !clinicDays.has(r.diaSemana);
          return (
            <li key={r.diaSemana} className="flex flex-wrap items-center gap-3 py-3">
              <div className="w-32 shrink-0">
                <p className="font-semibold text-primary">{t(DIA_KEYS[r.diaSemana])}</p>
                {isClinicClosed && <p className="text-[11px] text-status-error">{t('prof.config.clinicClosed')}</p>}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={r.horaInicio}
                  disabled={r.fechado || isClinicClosed}
                  onChange={(e) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, horaInicio: e.target.value } : x)))
                  }
                  className="input-field !py-2"
                />
                <span className="text-ink-muted">{t('common.to')}</span>
                <input
                  type="time"
                  value={r.horaFim}
                  disabled={r.fechado || isClinicClosed}
                  onChange={(e) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, horaFim: e.target.value } : x)))
                  }
                  className="input-field !py-2"
                />
              </div>
              <label className="ml-auto inline-flex items-center gap-2 text-sm">
                <Switch
                  checked={!r.fechado && !isClinicClosed}
                  disabled={isClinicClosed}
                  onChange={(v) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, fechado: !v } : x)))
                  }
                />
                <span className={cn('font-semibold', r.fechado || isClinicClosed ? 'text-ink-muted' : 'text-primary')}>
                  {isClinicClosed ? t('prof.config.closed') : r.fechado ? t('prof.config.notWork') : t('prof.config.work')}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={onSave}>
          {t('prof.config.saveHours')}
        </Button>
      </div>
    </Card>
  );
}

function LunchTab({
  rows,
  working,
  onChange,
  clinicDays,
  onSave,
  saving,
}: {
  rows: LunchHour[];
  working: WorkingHour[];
  onChange: (r: LunchHour[]) => void;
  clinicDays: Set<number>;
  onSave: () => void;
  saving: boolean;
}) {
  const t = useT();
  return (
    <Card>
      <ul className="divide-y divide-divider">
        {rows.map((r) => {
          const isClinicClosed = clinicDays.size > 0 && !clinicDays.has(r.diaSemana);
          const work = working.find((w) => w.diaSemana === r.diaSemana);
          const notWorking = work?.fechado || isClinicClosed;
          return (
            <li key={r.diaSemana} className="flex flex-wrap items-center gap-3 py-3">
              <div className="w-32 shrink-0">
                <p className="font-semibold text-primary">{t(DIA_KEYS[r.diaSemana])}</p>
                {notWorking && (
                  <p className="text-[11px] text-ink-muted">
                    {isClinicClosed ? t('prof.config.clinicClosed') : t('prof.config.noExpedient')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={r.horaInicio}
                  disabled={!r.ativo || notWorking}
                  onChange={(e) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, horaInicio: e.target.value } : x)))
                  }
                  className="input-field !py-2"
                />
                <span className="text-ink-muted">{t('common.to')}</span>
                <input
                  type="time"
                  value={r.horaFim}
                  disabled={!r.ativo || notWorking}
                  onChange={(e) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, horaFim: e.target.value } : x)))
                  }
                  className="input-field !py-2"
                />
              </div>
              <label className="ml-auto inline-flex items-center gap-2 text-sm">
                <Switch
                  checked={r.ativo && !notWorking}
                  disabled={notWorking}
                  onChange={(v) =>
                    onChange(rows.map((x) => (x.diaSemana === r.diaSemana ? { ...x, ativo: v } : x)))
                  }
                />
                <span className={cn('font-semibold', r.ativo && !notWorking ? 'text-primary' : 'text-ink-muted')}>
                  {notWorking ? t('prof.config.unavailable') : r.ativo ? t('prof.config.withBreak') : t('prof.config.noBreak')}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={onSave}>
          {t('prof.config.saveLunch')}
        </Button>
      </div>
    </Card>
  );
}

function BlocksTab({
  blocks,
  onRequestDelete,
  onRequestNew,
}: {
  blocks: BlockRow[];
  onRequestDelete: (id: string) => void;
  onRequestNew: () => void;
}) {
  const t = useT();
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={onRequestNew}>
          {t('prof.config.newBlock')}
        </Button>
      </div>
      {blocks.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-10 w-10" />}
          title={t('prof.config.noBlocks')}
          description={t('prof.config.noBlocksDesc')}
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
                  <p className="font-display text-base font-bold text-primary">{formatDateBR(b.data)}</p>
                  <p className="text-xs text-ink-muted">
                    {b.dia_todo
                      ? t('prof.config.allDay')
                      : `${trimSeconds(b.hora_inicio ?? '')} - ${trimSeconds(b.hora_fim ?? '')}`}
                    {b.motivo ? ` · ${b.motivo}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => onRequestDelete(b.id)}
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
    </div>
  );
}

function NewBlockModal({
  open,
  profissionalId,
  onClose,
  onCreated,
}: {
  open: boolean;
  profissionalId: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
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
    if (!profissionalId) return;
    if (!data) {
      toast.error(t('prof.config.chooseDate'));
      return;
    }
    if (!diaTodo) {
      if (!horaInicio || !horaFim) {
        toast.error(t('prof.config.chooseTimes'));
        return;
      }
      if (timeToMin(horaFim) <= timeToMin(horaInicio)) {
        toast.error(t('prof.config.endAfterStart'));
        return;
      }
    }
    if (!clinicaAtivaId) {
      toast.error(t('prof.config.selectClinic'));
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.addAgendaBlock({
        clinicaId: clinicaAtivaId,
        profissionalId,
        data,
        diaTodo,
        horaInicio: diaTodo ? undefined : horaInicio,
        horaFim: diaTodo ? undefined : horaFim,
        motivo: motivo.trim() || undefined,
      });
      try {
        await notificationsRepo.create({
          userId: profissionalId,
          titulo: t('prof.config.notifBlockTitle'),
          mensagem: motivo
            ? `${t('prof.config.notifBlockMsg')} ${formatDateBR(data)}: ${motivo}.`
            : `${t('prof.config.notifBlockMsg')} ${formatDateBR(data)}.`,
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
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
      title={t('prof.config.newBlock')}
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
        <Input
          type="date"
          label={t('prof.config.fieldDate')}
          value={data}
          min={today()}
          onChange={(e) => setData(e.target.value)}
        />
        <label className="inline-flex items-center gap-2 text-sm">
          <Switch checked={diaTodo} onChange={setDiaTodo} />
          <span className="font-semibold text-primary">{t('prof.config.allDayField')}</span>
        </label>
        {!diaTodo && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="time"
              label={t('prof.config.start')}
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
            />
            <Input
              type="time"
              label={t('prof.config.end')}
              value={horaFim}
              onChange={(e) => setHoraFim(e.target.value)}
            />
          </div>
        )}
        <Input
          label={t('prof.config.reason')}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={t('prof.config.reasonPlaceholder')}
        />
      </div>
    </Modal>
  );
}

function Switch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-divider',
        disabled && 'opacity-40'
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
function trimSeconds(t: string) {
  return (t ?? '').slice(0, 5);
}
function timeToMin(t: string) {
  if (!t) return 0;
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
}
function formatDateBR(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
