import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo, type OccupiedTime } from '@/repositories/professionals';
import { notificationsRepo } from '@/repositories/notifications';
import { cn } from '@/lib/cn';
import { dateBR, timeBR } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';

interface Props {
  appointment: AppointmentModel;
  /** Quem está executando (usado para mensagem de log no histórico). */
  actorId: string | null;
  onClose: () => void;
  onRescheduled?: () => void;
}

interface Slot { start: string; end: string; duration: number; }

export function AdminRescheduleSheet({ appointment, actorId, onClose, onRescheduled }: Props) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date(appointment.dataHora);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [selectedStartTime, setSelectedStartTime] = useState<string | null>(null);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [clinicMap, setClinicMap] = useState<Record<number, any>>({});
  const [blockedDates, setBlockedDates] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!appointment.clinicaId) return;
    professionalsRepo.getClinicHours(appointment.clinicaId).then(setClinicMap).catch(() => {});
  }, [appointment.clinicaId]);

  useEffect(() => {
    if (!appointment.clinicaId) return;
    (async () => {
      const blocks = await professionalsRepo.getMonthlyBlocks(
        appointment.clinicaId!,
        appointment.profissionalId,
        selectedDate.getFullYear(),
        selectedDate.getMonth() + 1
      );
      const set = new Set<string>();
      blocks.forEach((b: any) => {
        if (b.dia_todo || !b.hora_inicio) set.add(b.data);
      });
      setBlockedDates(set);
    })();
  }, [appointment.profissionalId, selectedDate.getFullYear(), selectedDate.getMonth()]);

  useEffect(() => {
    (async () => {
      setLoadingTimes(true);
      setSelectedStartTime(null);
      setSlots([]);
      try {
        const profId = appointment.profissionalId;
        const dow = selectedDate.getDay();
        const ch = clinicMap[dow];
        if (!ch || ch.fechado) return;

        // As três consultas saem juntas (antes, uma depois da outra).
        const [isBlocked, allOccupied, profData] = await Promise.all([
          professionalsRepo.isDateBlocked(profId, selectedDate),
          professionalsRepo.getAnyOccupiedTimes(selectedDate, appointment.id) as Promise<OccupiedTime[]>,
          professionalsRepo.getProfessionalBlocksAndLunch(appointment.clinicaId!, profId, selectedDate),
        ]);
        if (isBlocked) return;
        (profData.blocks as any[]).forEach((b) => {
          if (b.dia_todo) return;
          if (b.hora_inicio && b.hora_fim) {
            const s = professionalsRepo.parseTimeToDate(b.hora_inicio, selectedDate);
            const e = professionalsRepo.parseTimeToDate(b.hora_fim, selectedDate);
            allOccupied.push({
              dateTime: s,
              duration: (e.getTime() - s.getTime()) / 60000,
              type: 'block',
            });
          }
        });
        const lunch = profData.lunch as any;
        if (lunch?.hora_inicio && lunch?.hora_fim) {
          const s = professionalsRepo.parseTimeToDate(lunch.hora_inicio, selectedDate);
          const e = professionalsRepo.parseTimeToDate(lunch.hora_fim, selectedDate);
          allOccupied.push({
            dateTime: s,
            duration: (e.getTime() - s.getTime()) / 60000,
            type: 'lunch',
          });
        }

        const duration = appointment.servicoDuracao ?? 60;
        const workStart = (profData.work as any)?.hora_inicio ?? ch.hora_inicio;
        const workEnd = (profData.work as any)?.hora_fim ?? ch.hora_fim;
        const startTime = professionalsRepo.parseTimeToDate(workStart, selectedDate);
        const endTime = professionalsRepo.parseTimeToDate(workEnd, selectedDate);
        const now = new Date();
        const isToday =
          selectedDate.getFullYear() === now.getFullYear() &&
          selectedDate.getMonth() === now.getMonth() &&
          selectedDate.getDate() === now.getDate();

        const result: Slot[] = [];
        for (
          let cur = new Date(startTime);
          cur < endTime;
          cur = new Date(cur.getTime() + 30 * 60000)
        ) {
          const slotStart = new Date(cur);
          const slotEnd = new Date(slotStart.getTime() + duration * 60000);
          if (slotEnd > endTime) continue;
          if (isToday && slotStart < now) continue;
          let occupied = false;
          for (const occ of allOccupied) {
            const occEnd = new Date(occ.dateTime.getTime() + occ.duration * 60000);
            if (slotStart < occEnd && slotEnd > occ.dateTime) {
              occupied = true;
              break;
            }
          }
          if (!occupied) {
            const fmt = (d: Date) =>
              `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            result.push({ start: fmt(slotStart), end: fmt(slotEnd), duration });
          }
        }
        setSlots(result);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingTimes(false);
      }
    })();
  }, [selectedDate, clinicMap, appointment.id, appointment.profissionalId, appointment.servicoDuracao]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const lastDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0);
    const offset = firstDay.getDay();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      cells.push(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), d));
    }
    return cells;
  }, [selectedDate.getFullYear(), selectedDate.getMonth()]);

  const handleConfirm = async () => {
    if (!selectedStartTime) return;
    setUpdating(true);
    try {
      const [h, m] = selectedStartTime.split(':').map((x) => parseInt(x, 10));
      const newDateTime = new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        selectedDate.getDate(),
        h,
        m
      );
      await appointmentsRepo.reschedule(appointment.id, newDateTime.toISOString());

      const dateStr = `${String(newDateTime.getDate()).padStart(2, '0')}/${String(
        newDateTime.getMonth() + 1
      ).padStart(2, '0')}`;
      const timeStr = `${String(newDateTime.getHours()).padStart(2, '0')}:${String(
        newDateTime.getMinutes()
      ).padStart(2, '0')}`;
      const servico = appointment.servicoNome ?? 'procedimento';

      // Notifica cliente
      try {
        await notificationsRepo.create({
          userId: appointment.clienteId,
          clinicaId: appointment.clinicaId ?? null,
          titulo: 'Agendamento Reagendado',
          mensagem: `Seu agendamento de ${servico} foi alterado para ${dateStr} às ${timeStr}.`,
          tipo: 'reagendamento',
          metadata: {
            i18n: {
              titleKey: 'notif.reschedule.title',
              msgKey: 'notif.reschedule.msg',
              params: { servico },
              dt: newDateTime.toISOString(),
            },
          },
        });
      } catch (e) {
        console.warn('Falha ao notificar cliente:', e);
      }
      // Log do executor
      if (actorId) {
        try {
          await notificationsRepo.create({
            userId: actorId,
            titulo: 'Alteração Realizada',
            mensagem: `Você reagendou o atendimento de ${servico} (${
              appointment.clienteNome ?? 'cliente'
            }) para ${dateStr} às ${timeStr}.`,
            tipo: 'logger',
          });
        } catch (e) {
          console.warn('Falha ao registrar log:', e);
        }
      }

      toast.success(t('resch.success'));
      onRescheduled?.();
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? t('resch.error'));
    } finally {
      setUpdating(false);
    }
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const originalDate = new Date(appointment.dataHora);
  const newPreviewDate = selectedStartTime
    ? new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        selectedDate.getDate(),
        parseInt(selectedStartTime.split(':')[0], 10),
        parseInt(selectedStartTime.split(':')[1], 10)
      )
    : null;

  return (
    <div role="presentation"
      className="modal-overlay"
      onClick={onClose}
    >
      <div role="presentation"
        onClick={(e) => e.stopPropagation()}
        className="modal-panel max-w-2xl overflow-y-auto p-6"
      >
        {confirming && newPreviewDate ? (
          <div>
                        <div className="mt-2 mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-soft-green text-primary">
              <RefreshCw className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-center font-display text-xl font-bold text-primary">
              {t('resch.confirmTitle')}
            </h2>
            <p className="mt-2 text-center text-sm text-ink-muted">
              {t('resch.confirmSub')}
            </p>
            <div className="mt-6 flex items-center justify-between gap-2">
              <DateBlock label={t('resch.previous')} date={originalDate} muted />
              <ArrowRight className="h-4 w-4 text-primary" />
              <DateBlock label={t('resch.new')} date={newPreviewDate} />
            </div>
            <div className="mt-8 flex gap-3">
              <button type="button"
                onClick={() => setConfirming(false)}
                className="inline-flex items-center justify-center flex-1 h-11 text-sm font-semibold text-ink-muted"
              >
                {t('common.voltar')}
              </button>
              <button type="button"
                onClick={handleConfirm}
                disabled={updating}
                className="inline-flex flex-[2] rounded-xl bg-primary h-11 text-sm font-semibold text-white disabled:opacity-60 items-center justify-center"
              >
                {updating ? '...' : t('resch.confirmSwap')}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center">
              <div className="flex-1" />
                            <div className="flex flex-1 justify-end">
                <button type="button" onClick={onClose} className="text-ink-muted">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-primary">
              {t('resch.adminTitle')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t('resch.adminPickPrefix')}{appointment.clienteNome ?? t('resch.theClient')}.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <button type="button"
                    onClick={() =>
                      setSelectedDate(
                        new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1)
                      )
                    }
                    className="rounded-full p-1 text-primary hover:bg-primary-50"
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </button>
                  <p className="font-bold text-primary capitalize">
                    {new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(selectedDate)}
                  </p>
                  <button type="button"
                    onClick={() =>
                      setSelectedDate(
                        new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1)
                      )
                    }
                    className="rounded-full p-1 text-primary hover:bg-primary-50"
                  >
                    <ChevronRight className="h-6 w-6" />
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-7 gap-1">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                    <p
                      key={i}
                      className="text-center text-xs font-semibold text-ink-muted"
                    >
                      {t(`day.short.${i}`)}
                    </p>
                  ))}
                  {calendarDays.map((d, i) => {
                    if (!d) return <div key={i} />;
                    const isSel = d.toDateString() === selectedDate.toDateString();
                    const isPast = d < today;
                    const dow = d.getDay();
                    const ch = clinicMap[dow];
                    const isClosed = Object.keys(clinicMap).length > 0 && (!ch || ch.fechado);
                    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                      2,
                      '0'
                    )}-${String(d.getDate()).padStart(2, '0')}`;
                    const isBlocked = blockedDates.has(dateStr);
                    const isUnavailable = isPast || isClosed || isBlocked;
                    const isRed = isClosed || isBlocked;
                    return (
                      <button type="button"
                        key={i}
                        disabled={isUnavailable}
                        onClick={() => setSelectedDate(d)}
                        className={cn(
                          'flex aspect-square items-center justify-center rounded-full text-sm transition',
                          isSel && 'bg-accent font-bold text-white',
                          !isSel && isRed && 'bg-status-error-light text-status-error',
                          !isSel && isPast && 'text-ink-muted/40',
                          !isSel &&
                            !isRed &&
                            !isPast &&
                            'border border-primary/10 text-primary hover:bg-primary-50',
                          isUnavailable && !isSel && 'cursor-not-allowed'
                        )}
                      >
                        {d.getDate()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="eyebrow">
                  {t('resch.availableTimes')}
                </p>
                {loadingTimes ? (
                  <div className="flex h-24 items-center justify-center">
                    <Spinner size="md" className="text-primary" />
                  </div>
                ) : slots.length === 0 ? (
                  <div className="mt-3 flex items-center gap-2 rounded-2xl bg-bg p-4 text-sm text-ink-muted">
                    <Calendar className="h-4 w-4" />
                    {t('resch.noTimes')}
                  </div>
                ) : (
                  <div className="mt-3 fade-y grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1">
                    {slots.map((s) => {
                      const isSel = selectedStartTime === s.start;
                      return (
                        <button type="button"
                          key={s.start}
                          onClick={() => setSelectedStartTime(s.start)}
                          className={cn(
                            'rounded-xl border px-3 py-2 text-left transition',
                            isSel
                              ? 'border-accent bg-accent text-white'
                              : 'border-divider bg-bg-card text-primary hover:bg-bg'
                          )}
                        >
                          <p className="text-sm font-bold">
                            {s.start} - {s.end}
                          </p>
                          <p
                            className={cn(
                              'text-xs font-semibold',
                              isSel ? 'text-white/80' : 'text-ink-muted'
                            )}
                          >
                            {s.duration} min
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <button type="button"
              disabled={!selectedStartTime}
              onClick={() => setConfirming(true)}
              className={cn(
                'inline-flex items-center justify-center mt-8 w-full rounded-xl h-12 text-base font-semibold transition',
                selectedStartTime
                  ? 'bg-primary text-white'
                  : 'cursor-not-allowed bg-divider text-ink-muted'
              )}
            >
              {t('resch.review')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DateBlock({ label, date, muted }: { label: string; date: Date; muted?: boolean }) {
  return (
    <div className="flex-1 text-center">
      <p
        className={cn(
          'text-xs font-semibold',
          muted ? 'text-ink-muted' : 'text-accent'
        )}
      >
        {label}
      </p>
      <p className="mt-1 text-lg font-bold text-primary">{dateBR(date)}</p>
      <p className={cn('text-sm font-semibold', muted ? 'text-ink-muted' : 'text-accent')}>
        {timeBR(date)}
      </p>
    </div>
  );
}
