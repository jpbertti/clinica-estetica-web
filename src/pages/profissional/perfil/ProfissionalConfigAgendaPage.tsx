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

const DIAS_FULL = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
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
        toast.error(`A clínica não funciona ${DIAS_FULL[w.diaSemana].toLowerCase()}.`);
        return;
      }
      if (!w.fechado && timeToMin(w.horaFim) <= timeToMin(w.horaInicio)) {
        toast.error(`Horário inválido em ${DIAS_FULL[w.diaSemana]}.`);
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
        .map((w) => DIAS_FULL[w.diaSemana].slice(0, 3))
        .join(', ');
      try {
        await notificationsRepo.create({
          userId,
          titulo: 'Agenda Atualizada',
          mensagem: ativos
            ? `Você atualizou seus horários de trabalho (${ativos}).`
            : 'Você marcou todos os dias como fechados.',
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success('Horários de trabalho salvos!');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSavingWork(false);
    }
  };

  const saveLunch = async () => {
    if (!userId || !clinicaAtivaId) return;
    for (const l of lunch) {
      if (l.ativo && clinicDays.size > 0 && !clinicDays.has(l.diaSemana)) {
        toast.error(`A clínica não funciona ${DIAS_FULL[l.diaSemana].toLowerCase()}.`);
        return;
      }
      if (l.ativo && timeToMin(l.horaFim) <= timeToMin(l.horaInicio)) {
        toast.error(`Horário de almoço inválido em ${DIAS_FULL[l.diaSemana]}.`);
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
      const ativos = lunch.filter((l) => l.ativo).map((l) => DIAS_FULL[l.diaSemana].slice(0, 3));
      try {
        await notificationsRepo.create({
          userId,
          titulo: 'Intervalos Atualizados',
          mensagem: ativos.length
            ? `Você atualizou seus horários de almoço (${ativos.join(', ')}).`
            : 'Você removeu todos os horários de almoço.',
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success('Horários de almoço salvos!');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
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
      toast.success('Bloqueio removido.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao remover.');
    }
  };

  const reloadBlocks = async () => {
    if (!userId) return;
    const list = await professionalsRepo.listAgendaBlocks(userId, today());
    setBlocks(list as BlockRow[]);
  };

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 0, label: 'Horário de Trabalho', icon: <Clock className="h-4 w-4" /> },
    { id: 1, label: 'Horário de Almoço', icon: <Utensils className="h-4 w-4" /> },
    { id: 2, label: 'Bloqueio de Agenda', icon: <Lock className="h-4 w-4" /> },
  ];

  return (
    <div>
      <PageHeader
        title="Configurações da Agenda"
        subtitle="Defina sua disponibilidade"
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/profissional/perfil')}
          >
            Voltar
          </Button>
        }
      />

      <div className="mb-4 flex gap-2 overflow-x-auto rounded-lg border border-divider bg-white p-1 shadow-card">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition',
              tab === t.id ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg'
            )}
          >
            {t.icon}
            <span className="whitespace-nowrap">{t.label}</span>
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
        title="Remover bloqueio?"
        message="Esta ação não pode ser desfeita."
        confirmLabel="Remover"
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
  return (
    <Card>
      <ul className="divide-y divide-divider">
        {rows.map((r) => {
          const isClinicClosed = clinicDays.size > 0 && !clinicDays.has(r.diaSemana);
          return (
            <li key={r.diaSemana} className="flex flex-wrap items-center gap-3 py-3">
              <div className="w-32 shrink-0">
                <p className="font-semibold text-primary">{DIAS_FULL[r.diaSemana]}</p>
                {isClinicClosed && <p className="text-[11px] text-status-error">Clínica fechada</p>}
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
                <span className="text-ink-muted">até</span>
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
                  {isClinicClosed ? 'Fechado' : r.fechado ? 'Não trabalha' : 'Trabalha'}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={onSave}>
          Salvar horários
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
                <p className="font-semibold text-primary">{DIAS_FULL[r.diaSemana]}</p>
                {notWorking && (
                  <p className="text-[11px] text-ink-muted">
                    {isClinicClosed ? 'Clínica fechada' : 'Sem expediente'}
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
                <span className="text-ink-muted">até</span>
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
                  {notWorking ? 'Indisponível' : r.ativo ? 'Com pausa' : 'Sem pausa'}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={onSave}>
          Salvar almoço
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
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={onRequestNew}>
          Novo bloqueio
        </Button>
      </div>
      {blocks.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-10 w-10" />}
          title="Nenhum bloqueio cadastrado"
          description="Você ainda não bloqueou nenhuma data ou horário futuro."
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
                      ? 'Dia todo'
                      : `${trimSeconds(b.hora_inicio ?? '')} - ${trimSeconds(b.hora_fim ?? '')}`}
                    {b.motivo ? ` · ${b.motivo}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => onRequestDelete(b.id)}
                  className="rounded-md p-2 text-status-error hover:bg-status-error-light"
                  title="Remover"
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
      toast.error('Escolha uma data.');
      return;
    }
    if (!diaTodo) {
      if (!horaInicio || !horaFim) {
        toast.error('Escolha o horário de início e fim.');
        return;
      }
      if (timeToMin(horaFim) <= timeToMin(horaInicio)) {
        toast.error('O horário final precisa ser após o inicial.');
        return;
      }
    }
    if (!clinicaAtivaId) {
      toast.error('Selecione uma clínica antes de bloquear.');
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
          titulo: 'Agenda Bloqueada',
          mensagem: motivo
            ? `Você bloqueou ${formatDateBR(data)}: ${motivo}.`
            : `Você bloqueou ${formatDateBR(data)}.`,
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success('Bloqueio criado.');
      onCreated();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao criar bloqueio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo bloqueio"
      icon={<Lock className="h-5 w-5" />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="text" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSave} loading={saving}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input
          type="date"
          label="Data"
          value={data}
          min={today()}
          onChange={(e) => setData(e.target.value)}
        />
        <label className="inline-flex items-center gap-2 text-sm">
          <Switch checked={diaTodo} onChange={setDiaTodo} />
          <span className="font-semibold text-primary">Dia inteiro</span>
        </label>
        {!diaTodo && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="time"
              label="Início"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
            />
            <Input
              type="time"
              label="Fim"
              value={horaFim}
              onChange={(e) => setHoraFim(e.target.value)}
            />
          </div>
        )}
        <Input
          label="Motivo (opcional)"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex: Compromisso pessoal, treinamento..."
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
