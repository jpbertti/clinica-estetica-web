/**
 * Componentes de visualização da agenda compartilhados entre admin e profissional.
 * Mantém um único ponto de verdade pra: lista, grid (timeline), monthly view,
 * action menu e badge de status — ambas as páginas só diferem no carregamento
 * de dados e no escopo de ações.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarDays,
  Clock,
  DollarSign,
  FileSignature,
  FileText,
  Images,
  Lock,
  MoreVertical,
  Printer,
  Receipt,
  RefreshCcw,
  User,
  Utensils,
  XCircle,
} from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/common/Avatar';
import { cn } from '@/lib/cn';
import { currency } from '@/utils/format';
import { getPaymentInfo } from '@/utils/formaPagamento';
import { useT, useI18n } from '@/i18n';

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
export const DIAS_LONG = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
];
export const DIAS_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
export const GRID_START_HOUR = 8;
export const GRID_END_HOUR = 21;

export interface LunchTime {
  inicio: { h: number; m: number };
  fim: { h: number; m: number };
}

export interface AgendaBlock {
  dia_todo: boolean;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  motivo?: string | null;
}

export type ActionId =
  | 'concluido'
  | 'confirmado'
  | 'cancelado'
  | 'no_show'
  | 'pagar'
  | 'pendente'
  | 'alterar'
  | 'trocar_profissional'
  | 'nao_pago'
  | 'alterar_status_concluido'
  | 'ver_cliente'
  | 'nova_ficha'
  | 'coletar_termo'
  | 'nova_foto'
  | 'imprimir_recibo'
  | 'nfse';

const STATUS_TONE: Record<string, { bg: string; text: string }> = {
  pendente: { bg: 'bg-status-warning-light', text: 'text-status-warning' },
  confirmado: { bg: 'bg-status-success-light', text: 'text-status-success' },
  concluido: { bg: 'bg-status-info-light', text: 'text-status-info' },
  cancelado: { bg: 'bg-status-error-light', text: 'text-status-error' },
  no_show: { bg: 'bg-status-warning-light', text: 'text-status-warning' },
  ausente: { bg: 'bg-status-warning-light', text: 'text-status-warning' },
};

export function StatusBadge({ appt }: { appt: AppointmentModel }) {
  const t = useT();
  const tone = STATUS_TONE[appt.status] ?? STATUS_TONE.pendente;
  const pi = getPaymentInfo(appt);
  const statusLabel = t(`status.${appt.status}`).toUpperCase();
  const label =
    appt.status === 'no_show'
      ? t('av.noShow')
      : pi.isPaid
        ? `${t('av.paid')} – ${statusLabel}`
        : pi.isSinal
          ? `${t('av.deposit')} – ${statusLabel}`
          : statusLabel;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide',
        tone.bg,
        tone.text
      )}
    >
      {label}
    </span>
  );
}

export function ActionMenu({
  appt,
  onAction,
  activeCaixaId,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const right = Math.max(8, window.innerWidth - r.right);
      const spaceBelow = window.innerHeight - r.bottom;
      // Abre para cima quando há pouco espaço abaixo (evita sair da tela).
      if (spaceBelow < 340 && r.top > spaceBelow) {
        setPos({ bottom: window.innerHeight - r.top + 4, right });
      } else {
        setPos({ top: r.bottom + 4, right });
      }
    };
    update();
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  const status = appt.status;
  const isEditablePayment = appt.caixaId === activeCaixaId;

  const handle = (a: ActionId) => {
    setOpen(false);
    onAction(a);
  };

  return (
    <>
      <button
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full p-1.5 text-ink-muted hover:bg-bg"
        aria-label={t('av.actions')}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
          className="fixed z-50 max-h-[80vh] w-56 overflow-y-auto rounded-lg border border-divider bg-white py-1 shadow-elev"
        >
          {/* Todas as mudanças de status ficam dentro de "Alterar status". */}
          <MenuItem icon={<RefreshCcw className="h-4 w-4 text-accent" />} onClick={() => handle('alterar_status_concluido')}>
            {t('agenda.changeStatus')}
          </MenuItem>
          {/* Reagendar/Trocar profissional fora do submenu — bloqueados quando concluído. */}
          {status !== 'concluido' && (
            <>
              <MenuItem icon={<CalendarDays className="h-4 w-4" />} onClick={() => handle('alterar')}>
                {t('av.reschedule')}
              </MenuItem>
              <MenuItem icon={<User className="h-4 w-4" />} onClick={() => handle('trocar_profissional')}>
                {t('av.switchProf')}
              </MenuItem>
            </>
          )}
          {!appt.pago && status !== 'cancelado' && status !== 'no_show' && (
            <>
              <div className="my-1 border-t border-divider" />
              <MenuItem icon={<DollarSign className="h-4 w-4 text-primary" />} onClick={() => handle('pagar')}>
                {t('av.addPayment')}
              </MenuItem>
            </>
          )}
          {appt.pago && isEditablePayment && (
            <>
              <div className="my-1 border-t border-divider" />
              <MenuItem icon={<DollarSign className="h-4 w-4 text-accent" />} onClick={() => handle('pagar')}>
                {t('av.editPayment')}
              </MenuItem>
              <MenuItem icon={<XCircle className="h-4 w-4 text-status-error" />} onClick={() => handle('nao_pago')}>
                {t('av.unpaidDelete')}
              </MenuItem>
            </>
          )}
          <div className="my-1 border-t border-divider" />
          <MenuItem icon={<FileText className="h-4 w-4 text-primary" />} onClick={() => handle('nova_ficha')}>
            {t('av.newRecord')}
          </MenuItem>
          <MenuItem icon={<FileSignature className="h-4 w-4 text-primary" />} onClick={() => handle('coletar_termo')}>
            {t('av.collectTerm')}
          </MenuItem>
          <MenuItem icon={<Images className="h-4 w-4 text-primary" />} onClick={() => handle('nova_foto')}>
            {t('av.beforeAfter')}
          </MenuItem>
          <div className="my-1 border-t border-divider" />
          {appt.pago && (
            <MenuItem icon={<Printer className="h-4 w-4 text-primary" />} onClick={() => handle('imprimir_recibo')}>
              {t('av.printReceipt')}
            </MenuItem>
          )}
          <MenuItem icon={<Receipt className="h-4 w-4 text-primary" />} onClick={() => handle('nfse')}>
            {t('av.nfse')}
          </MenuItem>
          <div className="my-1 border-t border-divider" />
          <MenuItem icon={<User className="h-4 w-4" />} onClick={() => handle('ver_cliente')}>
            {t('av.viewClient')}
          </MenuItem>
        </div>,
        document.body,
      )}
    </>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-bg"
    >
      {icon}
      {children}
    </button>
  );
}

export function AppointmentRow({
  appt,
  onAction,
  activeCaixaId,
  compact,
  showProfessional,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
  compact?: boolean;
  /** Se true, exibe nome do profissional abaixo do cliente (usado no admin). */
  showProfessional?: boolean;
}) {
  const t = useT();
  const date = new Date(appt.dataHora);
  const duration = appt.servicoDuracao ?? 60;
  const endDate = new Date(date.getTime() + duration * 60_000);
  const fmt = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  return (
    <div className={cn('flex items-center gap-2 md:gap-4', compact && 'gap-2')}>
      <div className="flex shrink-0 flex-col items-center">
        <span className="font-display text-base font-bold text-primary md:text-lg">{fmt(date)}</span>
        <span className="text-[11px] text-ink-muted md:text-xs">{fmt(endDate)}</span>
      </div>
      <Avatar src={appt.clienteAvatar} name={appt.clienteNome} size={compact ? 32 : 40} />
      <div className="flex-1 min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <StatusBadge appt={appt} />
          {appt.pacoteNome && (
            <span className="rounded-md bg-soft-gold px-2 py-0.5 text-[10px] font-bold text-accent">
              {appt.pacoteNome}
              {appt.sessaoNumero ? ` · ${t('av.session')} ${appt.sessaoNumero}` : ''}
            </span>
          )}
        </div>
        <p className="truncate font-display text-sm font-bold uppercase tracking-wide text-primary">
          {appt.servicoNome ?? t('common.servico')}
        </p>
        <p className="truncate text-xs text-ink">{appt.clienteNome ?? '—'}</p>
        {showProfessional && appt.profissionalNome && (
          <p className="truncate text-[11px] text-ink-muted">
            {t('av.with')} <span className="font-semibold">{appt.profissionalNome}</span>
          </p>
        )}
        {!compact && appt.valorTotal != null && (
          <p className="mt-1 text-xs text-ink-muted">{currency(appt.valorTotal)}</p>
        )}
      </div>
      <ActionMenu appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />
    </div>
  );
}

export function MonthlyView({
  grouped,
  onAction,
  activeCaixaId,
  showProfessional,
}: {
  grouped: [string, AppointmentModel[]][];
  onAction: (a: ActionId, appt: AppointmentModel) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
}) {
  const lang = useI18n((s) => s.lang);
  return (
    <div className="space-y-6">
      {grouped.map(([key, list]) => {
        const [y, m, d] = key.split('-').map((n) => parseInt(n, 10));
        const date = new Date(y, m - 1, d);
        const header = new Intl.DateTimeFormat(lang, {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        }).format(date);
        return (
          <div key={key}>
            <p className="mb-2 font-display text-sm font-bold uppercase tracking-wide text-primary">
              {header}
            </p>
            <Card className="!p-0">
              <ul className="divide-y divide-divider">
                {list.map((a) => (
                  <li key={a.id} className="px-4 py-3">
                    <AppointmentRow
                      appt={a}
                      onAction={(action) => onAction(action, a)}
                      activeCaixaId={activeCaixaId}
                      showProfessional={showProfessional}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}
    </div>
  );
}

interface PlacedCard {
  appt: AppointmentModel;
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
}

function GridCard({
  appt,
  onAction,
  activeCaixaId,
  showProfessional,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
}) {
  const t = useT();
  const date = new Date(appt.dataHora);
  const duration = appt.servicoDuracao ?? 60;
  const endDate = new Date(date.getTime() + duration * 60_000);
  const fmt = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-primary/10 bg-white px-3 py-2.5 shadow-card">
      <div className="flex items-start justify-between gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-primary">
            <Clock className="h-3 w-3" />
            {fmt(date)}–{fmt(endDate)}
          </span>
          <StatusBadge appt={appt} />
        </div>
        <div className="-mr-1.5 shrink-0">
          <ActionMenu appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />
        </div>
      </div>
      <p className="mt-1.5 line-clamp-2 font-display text-sm font-bold uppercase leading-tight tracking-wide text-primary">
        {appt.servicoNome ?? t('common.servico')}
      </p>
      {appt.pacoteNome && (
        <p className="mt-1 truncate text-[10px] font-bold text-accent">
          {appt.pacoteNome}
          {appt.sessaoNumero ? ` · ${t('av.session')} ${appt.sessaoNumero}` : ''}
        </p>
      )}
      <div className="mt-auto flex items-center gap-2 pt-2">
        <Avatar src={appt.clienteAvatar} name={appt.clienteNome} size={22} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink">{appt.clienteNome ?? '—'}</p>
          {showProfessional && appt.profissionalNome && (
            <p className="truncate text-[10px] text-ink-muted">{t('av.with')} {appt.profissionalNome}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function GridView({
  appointments,
  lunch,
  blocks,
  onAction,
  activeCaixaId,
  showProfessional,
}: {
  appointments: AppointmentModel[];
  lunch: LunchTime | null;
  blocks: AgendaBlock[];
  onAction: (a: ActionId, appt: AppointmentModel) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
}) {
  const t = useT();
  const hourHeight = useMemo(() => {
    if (appointments.length === 0) return 120;
    const counts = new Map<number, number>();
    for (const a of appointments) {
      const h = new Date(a.dataHora).getHours();
      counts.set(h, (counts.get(h) ?? 0) + 1);
    }
    const max = Math.max(...counts.values());
    if (max >= 3) return 250;
    if (max >= 2) return 185;
    return 140;
  }, [appointments]);

  const totalHours = GRID_END_HOUR - GRID_START_HOUR;

  const placedCards = useMemo<PlacedCard[]>(() => {
    if (appointments.length === 0) return [];
    const sorted = [...appointments].sort((a, b) => {
      const sa = new Date(a.dataHora).getTime();
      const sb = new Date(b.dataHora).getTime();
      if (sa !== sb) return sa - sb;
      return (b.servicoDuracao ?? 60) - (a.servicoDuracao ?? 60);
    });
    const endOf = (x: AppointmentModel) =>
      new Date(x.dataHora).getTime() + (x.servicoDuracao ?? 60) * 60_000;

    const clusters: AppointmentModel[][] = [];
    let current: AppointmentModel[] = [];
    let clusterEnd = -Infinity;
    for (const a of sorted) {
      const start = new Date(a.dataHora).getTime();
      if (start < clusterEnd + 5 * 60_000) {
        current.push(a);
        clusterEnd = Math.max(clusterEnd, endOf(a));
      } else {
        if (current.length) clusters.push(current);
        current = [a];
        clusterEnd = endOf(a);
      }
    }
    if (current.length) clusters.push(current);

    const result: PlacedCard[] = [];
    for (const cluster of clusters) {
      const columns: AppointmentModel[][] = [];
      const colOf = new Map<string, number>();
      for (const a of cluster) {
        const start = new Date(a.dataHora).getTime();
        let placed = false;
        for (let c = 0; c < columns.length; c++) {
          const last = columns[c][columns[c].length - 1];
          if (endOf(last) <= start) {
            columns[c].push(a);
            colOf.set(a.id, c);
            placed = true;
            break;
          }
        }
        if (!placed) {
          columns.push([a]);
          colOf.set(a.id, columns.length - 1);
        }
      }
      const cols = columns.length;
      for (const a of cluster) {
        const start = new Date(a.dataHora);
        const minutesFromTop = (start.getHours() - GRID_START_HOUR) * 60 + start.getMinutes();
        const top = (minutesFromTop / 60) * hourHeight;
        const height = Math.max(140, ((a.servicoDuracao ?? 60) / 60) * hourHeight);
        const idx = colOf.get(a.id) ?? 0;
        const widthPct = 100 / cols;
        const leftPct = idx * widthPct;
        result.push({ appt: a, top, height, leftPct, widthPct });
      }
    }
    return result;
  }, [appointments, hourHeight]);

  const lunchSlot = useMemo(() => {
    if (!lunch) return null;
    const startMinutes = (lunch.inicio.h - GRID_START_HOUR) * 60 + lunch.inicio.m;
    const endMinutes = (lunch.fim.h - GRID_START_HOUR) * 60 + lunch.fim.m;
    if (startMinutes < 0 || endMinutes <= startMinutes) return null;
    return {
      top: (startMinutes / 60) * hourHeight,
      height: ((endMinutes - startMinutes) / 60) * hourHeight,
    };
  }, [lunch, hourHeight]);

  return (
    <Card className="!p-0 overflow-hidden">
      <div className="flex">
        <div className="w-12 flex-shrink-0 border-r border-divider md:w-16">
          {Array.from({ length: totalHours + 1 }, (_, i) => (
            <div
              key={i}
              style={{ height: hourHeight }}
              className="px-1.5 pt-1 text-right text-[10px] font-bold text-primary md:px-2 md:text-xs"
            >
              {String(GRID_START_HOUR + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        <div
          className="relative min-w-0 flex-1"
          style={{ height: (totalHours + 1) * hourHeight }}
        >
          {Array.from({ length: totalHours + 1 }, (_, i) => (
            <div
              key={i}
              className="absolute left-0 right-0 border-t border-divider/60"
              style={{ top: i * hourHeight }}
            />
          ))}

          {lunchSlot && (
            <div
              className="absolute inset-x-2 flex items-center justify-center gap-2 rounded-xl bg-divider/40 text-ink-muted"
              style={{ top: lunchSlot.top, height: lunchSlot.height }}
            >
              <Utensils className="h-4 w-4" />
              <span className="text-xs font-bold uppercase tracking-wider">{t('av.lunch')}</span>
            </div>
          )}

          {blocks.map((b, i) => {
            let top = 0;
            let height = totalHours * hourHeight;
            if (!b.dia_todo && b.hora_inicio && b.hora_fim) {
              const [sh, sm] = b.hora_inicio.split(':').map((n) => parseInt(n, 10));
              const [eh, em] = b.hora_fim.split(':').map((n) => parseInt(n, 10));
              const s = (sh - GRID_START_HOUR) * 60 + sm;
              const e = (eh - GRID_START_HOUR) * 60 + em;
              if (e <= s) return null;
              top = (s / 60) * hourHeight;
              height = ((e - s) / 60) * hourHeight;
            }
            return (
              <div
                key={i}
                className="absolute inset-x-2 flex flex-col items-center justify-center gap-1 rounded-xl border border-status-error/30 bg-status-error-light text-status-error"
                style={{ top, height }}
              >
                <Lock className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">{t('av.closed')}</span>
                {b.motivo && <span className="px-3 text-center text-[11px]">{b.motivo}</span>}
              </div>
            );
          })}

          {placedCards.map(({ appt, top, height, leftPct, widthPct }) => (
            <div
              key={appt.id}
              className="absolute p-1"
              style={{ top, height, left: `${leftPct}%`, width: `${widthPct}%` }}
            >
              <GridCard
                appt={appt}
                onAction={(a) => onAction(a, appt)}
                activeCaixaId={activeCaixaId}
                showProfessional={showProfessional}
              />
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** Agrupa lista de agendamentos por dia (`yyyy-mm-dd`) já ordenada por data. */
export function groupByDay(appointments: AppointmentModel[]): [string, AppointmentModel[]][] {
  const map = new Map<string, AppointmentModel[]>();
  for (const a of appointments) {
    const d = new Date(a.dataHora);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(a);
  }
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
}
