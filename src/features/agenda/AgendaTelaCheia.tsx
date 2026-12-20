// Agenda em tela cheia (admin e profissional): só a grade do dia, do
// funcionamento da clínica até o fechamento, sem rolar nem para baixo nem para o
// lado. Ficam o filtro de profissional (admin), a escolha do dia e o botão de
// fechar. A altura de cada hora é a altura da tela dividida pelas horas do dia.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Minimize2, Utensils } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { DayStrip } from '@/components/agenda/DayStrip';
import { ActionMenu, type ActionId } from '@/components/agenda/AgendaViews';
import {
  alturaDaHora,
  faixaDeHoras,
  lunchSlotOf,
  placeAppointments,
  professionalColor,
  tamanhoDoCartao,
  type AgendaBlock,
  type LunchTime,
  type ProfColumn,
  type ProfTone,
} from '@/components/agenda/gridLayout';
import type { AppointmentModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { capitalizar, horaMin } from '@/utils/format';
import { tomStatusAgendamento, type TomStatus } from '@/utils/statusAgendamento';
import { useI18n, useT } from '@/i18n';
import { SeletorProfissional } from './AgendaControles';
import type { Agenda } from './useAgenda';

type OnAction = (action: ActionId, appt: AppointmentModel) => void;

const PONTO_STATUS: Record<TomStatus, string> = {
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  error: 'bg-status-error',
  info: 'bg-status-info',
  neutral: 'bg-ink-muted',
};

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
  const totalHoras = endHour - startHour;
  const hh = alturaDaHora(alturaCorpo, totalHoras);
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

      <div ref={corpoRef} className="relative flex min-h-0 flex-1">
        {/* Horas */}
        <div className="relative w-10 shrink-0 border-r border-divider md:w-14">
          {Array.from({ length: totalHoras }, (_, i) => (
            <div
              key={i}
              className="absolute inset-x-0 px-1 pt-0.5 text-right text-xs font-bold leading-none text-primary md:px-2"
              style={{ top: i * hh }}
            >
              {String(startHour + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        {colunas.map((col, idx) => (
          <ColunaTelaCheia
            key={col.id}
            tone={professionalColor(todos ? idx : 0)}
            appts={porProf.get(col.id) ?? []}
            lunch={todos ? (agenda.lunchByProf[col.id] ?? null) : agenda.lunch}
            blocks={todos ? (agenda.blocksByProf[col.id] ?? []) : agenda.agendaBlocks}
            hh={hh}
            startHour={startHour}
            totalHoras={totalHoras}
            onAction={onAction}
            activeCaixaId={activeCaixaId}
          />
        ))}
      </div>
    </div>
  );
}

function ColunaTelaCheia({
  tone,
  appts,
  lunch,
  blocks,
  hh,
  startHour,
  totalHoras,
  onAction,
  activeCaixaId,
}: {
  tone: ProfTone;
  appts: AppointmentModel[];
  lunch: LunchTime | null;
  blocks: AgendaBlock[];
  hh: number;
  startHour: number;
  totalHoras: number;
  onAction: OnAction;
  activeCaixaId: string | null;
}) {
  const tr = useT();
  const placed = placeAppointments(appts, hh, startHour, 0);
  const almoco = lunchSlotOf(lunch, hh, startHour);
  return (
    <div data-coluna-tela-cheia className="relative min-w-0 flex-1 basis-0 border-r border-divider/60 last:border-r-0">
      {Array.from({ length: totalHoras }, (_, i) => (
        <div key={i} className="absolute inset-x-0 border-t border-divider/60" style={{ top: i * hh }} />
      ))}

      {almoco && (
        <div
          className="absolute inset-x-0.5 flex items-center justify-center gap-1 overflow-hidden rounded-xl bg-divider/40 text-ink-muted"
          style={{ top: almoco.top, height: almoco.height }}
        >
          <Utensils className="h-3 w-3 shrink-0" />
          <span className="truncate text-xs font-semibold">{tr('agendaVisao.lunch')}</span>
        </div>
      )}

      {blocks.map((b, i) => {
        let top = 0;
        let height = totalHoras * hh;
        if (!b.dia_todo && b.hora_inicio && b.hora_fim) {
          const [sh, sm] = b.hora_inicio.split(':').map((n) => parseInt(n, 10));
          const [eh, em] = b.hora_fim.split(':').map((n) => parseInt(n, 10));
          const s = (sh - startHour) * 60 + sm;
          const e = (eh - startHour) * 60 + em;
          if (e <= s) return null;
          top = (s / 60) * hh;
          height = ((e - s) / 60) * hh;
        }
        return (
          <div
            key={i}
            className="absolute inset-x-0.5 flex items-center justify-center gap-1 overflow-hidden rounded-xl border border-status-error/30 bg-status-error-light text-status-error"
            style={{ top, height }}
          >
            <Lock className="h-3 w-3 shrink-0" />
            <span className="truncate text-xs font-semibold">{tr('agendaVisao.closed')}</span>
          </div>
        );
      })}

      {placed.map(({ appt, top, height, leftPct, widthPct }) => (
        <div
          key={appt.id}
          className="absolute p-px"
          style={{ top, height, left: `${leftPct}%`, width: `${widthPct}%` }}
        >
          <CartaoTelaCheia
            appt={appt}
            altura={height}
            tone={tone}
            onAction={(a) => onAction(a, appt)}
            activeCaixaId={activeCaixaId}
          />
        </div>
      ))}
    </div>
  );
}

/** Cartão compacto: uma linha, duas ou três, conforme a altura (a duração). Tocar abre as ações. */
function CartaoTelaCheia({
  appt,
  altura,
  tone,
  onAction,
  activeCaixaId,
}: {
  appt: AppointmentModel;
  altura: number;
  tone: ProfTone;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
}) {
  const tr = useT();
  const inicio = new Date(appt.dataHora);
  const fim = new Date(inicio.getTime() + (appt.servicoDuracao ?? 60) * 60_000);
  const servico = appt.servicoNome ?? tr('comum.servico');
  const cliente = appt.clienteNome ?? tr('comum.cliente');
  const status = tr(`status.${appt.status}`);
  const tamanho = tamanhoDoCartao(altura);
  const ponto = <span aria-hidden className={cn('inline-block h-2 w-2 shrink-0 rounded-full', PONTO_STATUS[tomStatusAgendamento(appt.status)])} />;
  const cancelado = appt.status === 'cancelado' || appt.status === 'no_show';

  return (
    <div
      className={cn('relative h-full overflow-hidden rounded-xl px-1.5 text-xs leading-tight', tamanho === 'linha' ? 'flex items-center' : 'py-0.5', cancelado && 'opacity-60')}
      style={{ backgroundColor: tone.bg, borderLeft: `3px solid ${tone.bar}`, color: tone.text }}
    >
      {tamanho === 'linha' ? (
        <p className="flex min-w-0 items-center gap-1">
          {ponto}
          <span className="shrink-0 font-bold">{horaMin(inicio)}</span>
          <span className={cn('truncate font-semibold', cancelado && 'line-through')}>{servico}</span>
        </p>
      ) : (
        <>
          <p className="flex min-w-0 items-center gap-1 font-bold">
            {ponto}
            <span className="truncate">
              {horaMin(inicio)}–{horaMin(fim)}
            </span>
          </p>
          <p className={cn('truncate font-semibold', cancelado && 'line-through')}>{servico}</p>
          {tamanho === 'cheio' && <p className="truncate text-ink-muted">{cliente}</p>}
        </>
      )}
      <ActionMenu
        appt={appt}
        onAction={onAction}
        activeCaixaId={activeCaixaId}
        cobrir={`${horaMin(inicio)} ${servico} · ${cliente} · ${status}`}
      />
    </div>
  );
}
