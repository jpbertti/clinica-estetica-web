// Controles do topo da agenda: profissional (só admin), vista + filtro de
// status e o mês com a faixa de dias.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle, ChevronLeft, ChevronRight, Filter } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { Tabs } from '@/components/ui/Tabs';
import { usePilulaDeslizante } from '@/components/ui/PilulaDeslizante';
import { Avatar } from '@/components/common/Avatar';
import { DayStrip } from '@/components/agenda/DayStrip';
import type { ProfessionalModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { capitalizar } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { ALL_PROFS, type StatusFilter, type ViewMode } from './useAgenda';

const Equipe = iconeSistema('equipe');

const STATUS_OPCOES: { value: StatusFilter; labelKey: string; dot: string }[] = [
  { value: 'todos', labelKey: 'comum.todos', dot: 'bg-primary' },
  { value: 'confirmado', labelKey: 'status.confirmado', dot: 'bg-status-success' },
  { value: 'pendente', labelKey: 'status.pendente', dot: 'bg-status-warning' },
  { value: 'concluido', labelKey: 'status.concluido', dot: 'bg-status-info' },
  { value: 'cancelado', labelKey: 'status.cancelado', dot: 'bg-status-error' },
  { value: 'no_show', labelKey: 'notificacoes.cat.noShow', dot: 'bg-status-warning' },
];

/** Fila de pílulas: "Todos" e cada profissional da clínica. */
export function SeletorProfissional({
  professionals,
  value,
  onChange,
}: {
  professionals: ProfessionalModel[];
  value: string;
  onChange: (id: string) => void;
}) {
  const tr = useT();
  const { ref, pilula, grupo } = usePilulaDeslizante<HTMLDivElement>(value);
  return (
    <div ref={ref} {...grupo} className="no-scrollbar fade-x relative -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {pilula}
      <ProfessionalPill
        label={tr('comum.todos')}
        avatar={null}
        icon={<Equipe className="h-4 w-4" />}
        selected={value === ALL_PROFS}
        onClick={() => onChange(ALL_PROFS)}
      />
      {professionals.map((p) => (
        <ProfessionalPill
          key={p.id}
          label={p.nomeCompleto.split(' ')[0]}
          avatar={p.avatarUrl ?? null}
          icon={null}
          selected={value === p.id}
          onClick={() => onChange(p.id)}
        />
      ))}
    </div>
  );
}

function ProfessionalPill({
  label,
  avatar,
  icon,
  selected,
  onClick,
}: {
  label: string;
  avatar: string | null;
  icon: ReactNode;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-10 shrink-0 items-center rounded-full border py-1 pl-1 pr-4 text-sm font-semibold transition duration-base',
        selected ? 'border-primary bg-primary text-white shadow-card' : 'border-divider bg-bg-card text-primary hover:bg-bg'
      )}
    >
      <span className="relative inline-flex items-center gap-2">
        {icon ? (
          <span className={cn('grid h-8 w-8 place-items-center rounded-full', selected ? 'bg-white/15' : 'bg-primary/10')}>{icon}</span>
        ) : (
          <Avatar src={avatar} name={label} size={32} />
        )}
        {label}
      </span>
    </button>
  );
}

/** Abas Lista/Grade/Mês e o botão de filtro por status. */
export function VistaEFiltro({
  viewMode,
  onViewMode,
  statusFilter,
  onStatusFilter,
}: {
  viewMode: ViewMode;
  onViewMode: (v: ViewMode) => void;
  statusFilter: StatusFilter;
  onStatusFilter: (s: StatusFilter) => void;
}) {
  const tr = useT();
  const [aberto, setAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const atual = STATUS_OPCOES.find((o) => o.value === statusFilter) ?? STATUS_OPCOES[0];

  // Clique fora fecha o menu.
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className="flex items-center gap-2">
      <Tabs<ViewMode>
        className="min-w-0 flex-1"
        value={viewMode}
        onChange={onViewMode}
        items={[
          { id: 'list', label: tr('agenda.viewList') },
          { id: 'grid', label: tr('agenda.viewGrid') },
          { id: 'monthly', label: tr('agenda.viewMonth') },
        ]}
      />
      <div ref={menuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-label={`${tr('agenda.filterStatus')}: ${tr(atual.labelKey)}`}
          aria-expanded={aberto}
          className={cn(
            'relative grid h-12 w-12 place-items-center rounded-2xl border shadow-card transition',
            statusFilter === 'todos' ? 'border-divider bg-bg-card text-primary hover:bg-bg' : 'border-primary bg-primary/10 text-primary',
          )}
        >
          <Filter className="h-5 w-5" />
          {statusFilter !== 'todos' && (
            <span className={cn('absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-bg-card', atual.dot)} />
          )}
        </button>
        {aberto && (
          <div className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
            {STATUS_OPCOES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onStatusFilter(opt.value);
                  setAberto(false);
                }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg',
                  statusFilter === opt.value && 'font-bold text-primary'
                )}
              >
                <span className={cn('inline-block h-2 w-2 rounded-full', opt.dot)} />
                {tr(opt.labelKey)}
                {statusFilter === opt.value && <CheckCircle className="ml-auto h-4 w-4 text-primary" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Mês centralizado com setas e, fora da vista mensal, a faixa de dias. */
export function MesEDias({
  selectedDate,
  onSelect,
  onChangeMonth,
  isUnavailable,
  mostrarDias,
}: {
  selectedDate: Date;
  onSelect: (d: Date) => void;
  onChangeMonth: (offset: number) => void;
  isUnavailable: (d: Date) => boolean;
  mostrarDias: boolean;
}) {
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  return (
    <>
      <div className="flex items-center justify-center gap-2">
        <button type="button" onClick={() => onChangeMonth(-1)} className="icon-btn" aria-label={tr('agenda.prevMonth')}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h2
          key={`${selectedDate.getFullYear()}-${selectedDate.getMonth()}`}
          className="anim-swap min-w-0 text-center font-display text-xl font-bold text-primary md:text-2xl"
        >
          {capitalizar(selectedDate.toLocaleDateString(lang, { month: 'long', year: 'numeric' }))}
        </h2>
        <button type="button" onClick={() => onChangeMonth(1)} className="icon-btn" aria-label={tr('agenda.nextMonth')}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      {mostrarDias && <DayStrip value={selectedDate} onChange={onSelect} isUnavailable={isUnavailable} />}
    </>
  );
}
