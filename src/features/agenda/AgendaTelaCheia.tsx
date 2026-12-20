// Agenda em tela cheia (admin e profissional): só a grade do dia, do
// funcionamento da clínica até o fechamento, sem rolar para o lado. Ficam o filtro de profissional (admin), a escolha do dia e o botão de
// fechar. O cartão é o da grade (compacto); as horas dividem a altura da tela e,
// se o dia não couber, a hora vazia encolhe e só então a grade rola para baixo.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Minimize2, Utensils } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { DayStrip } from '@/components/agenda/DayStrip';
import { GridCard, type ActionId } from '@/components/agenda/AgendaViews';
import {
  eixoDasHoras,
  faixaDeHoras,
  posicionarNoEixo,
  professionalColor,
  type AgendaBlock,
  type EixoHoras,
  type LunchTime,
  type ProfColumn,
  type ProfTone,
} from '@/components/agenda/gridLayout';
import type { AppointmentModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { capitalizar } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { SeletorProfissional } from './AgendaControles';
import type { Agenda } from './useAgenda';

type OnAction = (action: ActionId, appt: AppointmentModel) => void;

export function AgendaTelaCheia({
  agenda,
  ehAdmin,
  onAction,
  onFechar,
  children,
}: {
  agenda: Agenda;
  ehAdmin: boolean;
  onAction: OnAction;
  onFechar: () => void;
  /** Diálogos da agenda: abrem por cima da tela cheia. */
  children?: ReactNode;
}) {
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { selectedDate, appointments } = agenda;

  // Esc fecha (menos com um diálogo aberto: o Esc é dele). A página por baixo não rola.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-overlay')) onFechar();
    };
    window.addEventListener('keydown', onKey);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = antes;
    };
  }, [onFechar]);

  const contagem = tr(appointments.length === 1 ? 'agenda.countOne' : 'agenda.countMany', { n: appointments.length });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('agenda.telaCheia.titulo')}
      className="fixed inset-0 z-[45] flex h-dvh flex-col bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
    >
      <div className="flex shrink-0 flex-col gap-2 border-b border-divider bg-bg-card px-3 py-2 md:px-6 md:py-3">
        <div className="flex items-center gap-3">
          <div key={selectedDate.toDateString()} className="anim-swap min-w-0 flex-1">
            <p className="eyebrow truncate">
              {capitalizar(selectedDate.toLocaleDateString(lang, { weekday: 'long' }))}
              {' · '}
              {contagem}
            </p>
            <h2 className="truncate font-display text-lg font-bold text-primary md:text-xl">
              {selectedDate.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' })}
            </h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 px-3 sm:px-4"
            leftIcon={<Minimize2 className="h-4 w-4" />}
            onClick={onFechar}
            aria-label={tr('agenda.telaCheia.fechar')}
          >
            <span className="hidden sm:inline">{tr('agenda.telaCheia.fechar')}</span>
          </Button>
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
          {ehAdmin && (
            <div className="min-w-0 md:flex-1">
              <SeletorProfissional
                professionals={agenda.professionals}
                value={agenda.selectedProfId}
                onChange={agenda.setSelectedProfId}
              />
            </div>
          )}
          <DayStrip
            className={cn('min-w-0', ehAdmin ? 'md:w-96 md:shrink-0' : 'md:mx-auto md:w-full md:max-w-xl')}
            value={selectedDate}
            onChange={agenda.setSelectedDate}
            isUnavailable={agenda.isDayUnavailable}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 p-2 md:p-4">
        <GradeTelaCheia agenda={agenda} ehAdmin={ehAdmin} onAction={onAction} />
      </div>
      {children}
    </div>,
    document.body,
  );
}

/** As colunas da grade: todas as profissionais com "Todos", senão só a escolhida. */
function colunasDaGrade(agenda: Agenda, semNome: string): ProfColumn[] {
  const { professionals, appointments, todos, selectedProfId } = agenda;
  if (!todos) {
    const p = professionals.find((x) => x.id === selectedProfId);
    const a = appointments.find((x) => x.profissionalId === selectedProfId);
    return [{ id: selectedProfId, nome: p?.nomeCompleto ?? a?.profissionalNome ?? semNome, avatarUrl: p?.avatarUrl ?? null }];
  }
  const cols: ProfColumn[] = professionals.map((p) => ({ id: p.id, nome: p.nomeCompleto, avatarUrl: p.avatarUrl ?? null }));
  const conhecidas = new Set(cols.map((c) => c.id));
  for (const a of appointments) {
    if (a.profissionalId && !conhecidas.has(a.profissionalId)) {
      conhecidas.add(a.profissionalId);
      cols.push({ id: a.profissionalId, nome: a.profissionalNome ?? semNome, avatarUrl: a.profissionalAvatar ?? null });
    }
  }
  return cols;
}

function GradeTelaCheia({ agenda, ehAdmin, onAction }: { agenda: Agenda; ehAdmin: boolean; onAction: OnAction }) {
  const tr = useT();
  const corpoRef = useRef<HTMLDivElement>(null);
  const [alturaCorpo, setAlturaCorpo] = useState(0);
  const { appointments, todos, activeCaixaId } = agenda;

  // Mede a altura que sobra para as horas (muda ao girar o celular ou redimensionar).
  useEffect(() => {
    const el = corpoRef.current;
    if (!el) return;
    const medir = () => setAlturaCorpo(el.clientHeight);
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { startHour, endHour } = useMemo(
    () => faixaDeHoras(agenda.openHour, agenda.closeHour, appointments),
    [agenda.openHour, agenda.closeHour, appointments],
  );
  const eixo = useMemo(
    () => eixoDasHoras(startHour, endHour, appointments, alturaCorpo),
    [startHour, endHour, appointments, alturaCorpo],
  );
  const colunas = useMemo(() => colunasDaGrade(agenda, tr('agendaVisao.professional')), [agenda, tr]);
  const porProf = useMemo(() => {
    const m = new Map<string, AppointmentModel[]>();
    for (const a of appointments) {
      const k = todos ? (a.profissionalId ?? '') : agenda.selectedProfId;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [appointments, todos, agenda.selectedProfId]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-divider bg-bg-card shadow-card">
      {ehAdmin && (
        <div className="flex shrink-0 border-b border-divider">
          <div className="w-10 shrink-0 border-r border-divider md:w-14" />
          {colunas.map((col, idx) => {
            const tone = professionalColor(idx);
            return (
              <div
                key={col.id}
                className="flex h-10 min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 border-r border-divider/60 px-1 last:border-r-0"
                style={{ backgroundColor: tone.bg, borderTop: `3px solid ${tone.bar}` }}
              >
                <span className="hidden sm:inline-flex">
                  <Avatar src={col.avatarUrl} name={col.nome} size={24} />
                </span>
                <span className="truncate text-xs font-bold" style={{ color: tone.text }}>
                  {col.nome.split(' ')[0]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Só rola para baixo quando o dia não cabe (eixo.rola); para o lado, nunca. */}
      <div ref={corpoRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden" style={{ scrollbarWidth: 'thin' }}>
        <div className="relative flex" style={{ height: eixo.total }}>
          {/* Horas */}
          <div className="relative w-10 shrink-0 border-r border-divider md:w-14">
            {eixo.tops.map((top, i) => (
              <div
                key={i}
                className="absolute inset-x-0 px-1 pt-1 text-right text-xs font-bold leading-none text-primary md:px-2"
                style={{ top }}
              >
                {String(startHour + i).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {colunas.map((col, idx) => (
            <ColunaTelaCheia
              key={col.id}
              tone={todos ? professionalColor(idx) : undefined}
              appts={porProf.get(col.id) ?? []}
              lunch={todos ? (agenda.lunchByProf[col.id] ?? null) : agenda.lunch}
              blocks={todos ? (agenda.blocksByProf[col.id] ?? []) : agenda.agendaBlocks}
              eixo={eixo}
              onAction={onAction}
              activeCaixaId={activeCaixaId}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** "12:30" vira um horário do dia escolhido, para a régua. */
function horario(base: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
}

function ColunaTelaCheia({
  tone,
  appts,
  lunch,
  blocks,
  eixo,
  onAction,
  activeCaixaId,
}: {
  /** Com "Todos", a cor da profissional (como na grade de todos); uma só, o cartão normal. */
  tone?: ProfTone;
  appts: AppointmentModel[];
  lunch: LunchTime | null;
  blocks: AgendaBlock[];
  eixo: EixoHoras;
  onAction: OnAction;
  activeCaixaId: string | null;
}) {
  const tr = useT();
  const dia = useMemo(() => new Date(), []);
  const placed = useMemo(() => posicionarNoEixo(appts, eixo), [appts, eixo]);
  const faixa = (ini: Date, fim: Date) => ({ top: eixo.y(ini), height: Math.max(0, eixo.y(fim) - eixo.y(ini)) });
  const almoco = lunch
    ? faixa(
        new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), lunch.inicio.h, lunch.inicio.m),
        new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), lunch.fim.h, lunch.fim.m),
      )
    : null;
  return (
    <div data-coluna-tela-cheia className="relative min-w-0 flex-1 basis-0 border-r border-divider/60 last:border-r-0">
      {eixo.tops.map((top, i) => (
        <div key={i} className="absolute inset-x-0 border-t border-divider/60" style={{ top }} />
      ))}

      {almoco && almoco.height > 0 && (
        <div
          className="absolute inset-x-1 flex items-center justify-center gap-1 overflow-hidden rounded-xl bg-divider/40 text-ink-muted"
          style={almoco}
        >
          <Utensils className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate text-xs font-semibold">{tr('agendaVisao.lunch')}</span>
        </div>
      )}

      {blocks.map((b, i) => {
        const pos =
          !b.dia_todo && b.hora_inicio && b.hora_fim
            ? faixa(horario(dia, b.hora_inicio), horario(dia, b.hora_fim))
            : { top: 0, height: eixo.total };
        if (pos.height <= 0) return null;
        return (
          <div
            key={i}
            className="absolute inset-x-1 flex items-center justify-center gap-1 overflow-hidden rounded-xl border border-status-error/30 bg-status-error-light text-status-error"
            style={pos}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate text-xs font-semibold">{tr('agendaVisao.closed')}</span>
          </div>
        );
      })}

      {placed.map(({ appt, top, height, leftPct, widthPct }) => (
        <div
          key={appt.id}
          className="absolute p-0.5"
          style={{ top, height, left: `${leftPct}%`, width: `${widthPct}%` }}
        >
          <GridCard
            appt={appt}
            onAction={(a) => onAction(a, appt)}
            activeCaixaId={activeCaixaId}
            tone={tone}
            hideClient={!!tone}
            compacto
          />
        </div>
      ))}
    </div>
  );
}
