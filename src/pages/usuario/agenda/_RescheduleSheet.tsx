import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { useAppConfig } from '@/stores/appConfig';
import { supabase } from '@/lib/supabase';
import { appointmentsRepo, clientApptErrorKey } from '@/repositories/appointments';
import { professionalsRepo, type OccupiedTime } from '@/repositories/professionals';
import { cn } from '@/lib/cn';
import { dateBR, timeBR } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';

interface Props {
  appointment: AppointmentModel;
  restricted: boolean;
  onClose: () => void;
}

interface Slot { start: string; end: string; duration: number; }

export function RescheduleSheet({ appointment, restricted, onClose }: Props) {
  const { whatsapp } = useAppConfig() as any;
  const navigate = useNavigate();

  if (restricted) {
    return <RestrictedPanel appointment={appointment} whatsapp={whatsapp} onClose={onClose} />;
  }

  return <Picker appointment={appointment} onClose={onClose} navigate={navigate} />;
}

function RestrictedPanel({ appointment, whatsapp, onClose }: { appointment: AppointmentModel; whatsapp?: string; onClose: () => void }) {
  const t = useT();
  // O WhatsApp pode não estar carregado no appConfig (telas cross-clínica),
  // então buscamos direto pela clínica do agendamento, com fallback no prop.
  const [wpp, setWpp] = useState(whatsapp ?? '');
  useEffect(() => {
    if (wpp || !appointment.clinicaId) return;
    supabase
      .from('configuracoes_clinica')
      .select('whatsapp')
      .eq('clinica_id', appointment.clinicaId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.whatsapp) setWpp(data.whatsapp);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointment.clinicaId]);

  const phone = (wpp ?? '').replace(/\D/g, '');
  const prof = appointment.profissionalNome ? ` com ${appointment.profissionalNome}` : '';
  const msg =
    `Olá! Gostaria de cancelar/reagendar o agendamento de ${appointment.servicoNome ?? 'serviço'} ` +
    `no dia ${dateBR(appointment.dataHora)} às ${timeBR(appointment.dataHora)}${prof}.`;
  return (
    <div role="presentation" className="modal-overlay" onClick={onClose}>
      <div role="presentation"
        className="modal-panel max-w-md overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-status-warning-light text-status-warning">
          <RefreshCw className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-center font-display text-2xl font-bold text-primary">{t('resch.unavailableTitle')}</h2>
        <p className="mt-2 text-center text-sm text-primary/70">
          {t('resch.unavailableDesc')}
        </p>
        {phone && (
          <a
            href={`https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary h-12 font-semibold text-white text-base"
          >
            <WhatsAppIcon className="h-5 w-5" /> {t('resch.whatsapp')}
          </a>
        )}
        <button type="button" onClick={onClose} className="mt-3 w-full py-4 text-sm font-semibold text-primary">
          {t('common.voltar')}
        </button>
      </div>
    </div>
  );
}

function Picker({
  appointment,
  onClose,
  navigate,
}: {
  appointment: AppointmentModel;
  onClose: () => void;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const DIAS = [0, 1, 2, 3, 4, 5, 6].map((n) => t(`day.short.${n}`).toUpperCase());
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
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
      const blocks = await professionalsRepo.getMonthlyBlocks(appointment.clinicaId!, appointment.profissionalId, selectedDate.getFullYear(), selectedDate.getMonth() + 1);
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
        // As três consultas saem juntas (antes, uma depois da outra).
        const occupiedPromise = professionalsRepo.getAnyOccupiedTimes(selectedDate, appointment.id);
        occupiedPromise.catch(() => {});
        const [isBlocked, profData] = await Promise.all([
          professionalsRepo.isDateBlocked(profId, selectedDate),
          professionalsRepo.getProfessionalBlocksAndLunch(appointment.clinicaId!, profId, selectedDate),
        ]);
        if (isBlocked) {
          setSlots([]);
          return;
        }
        const dow = selectedDate.getDay();

        // Mesma regra da tela de agendar: horário do profissional (cruzado com o
        // da clínica quando os dois existem); sem horário do profissional, vale
        // o da clínica.
        const isOpen = (cfg: any) => !!cfg && cfg.fechado !== true;
        const work = profData.work as any;
        const ch = clinicMap[dow];
        const clinicOpen = isOpen(ch);
        let winStart: string | undefined;
        let winEnd: string | undefined;
        if (isOpen(work)) {
          winStart = work.hora_inicio;
          winEnd = work.hora_fim;
          if (clinicOpen) {
            if (ch.hora_inicio.localeCompare(winStart!) > 0) winStart = ch.hora_inicio;
            if (ch.hora_fim.localeCompare(winEnd!) < 0) winEnd = ch.hora_fim;
          }
        } else if (!work && clinicOpen) {
          winStart = ch.hora_inicio;
          winEnd = ch.hora_fim;
        }
        if (!winStart || !winEnd || winStart.localeCompare(winEnd) >= 0) {
          setSlots([]);
          return;
        }
        const allOccupied: OccupiedTime[] = await occupiedPromise;
        (profData.blocks as any[]).forEach((b) => {
          if (b.dia_todo) return;
          if (b.hora_inicio && b.hora_fim) {
            const s = professionalsRepo.parseTimeToDate(b.hora_inicio, selectedDate);
            const e = professionalsRepo.parseTimeToDate(b.hora_fim, selectedDate);
            allOccupied.push({ dateTime: s, duration: (e.getTime() - s.getTime()) / 60000, type: 'block' });
          }
        });

        // Respeita o intervalo de almoço do profissional (mesma regra do picker).
        const lunchData = profData.lunch as any;
        if (lunchData?.hora_inicio && lunchData?.hora_fim) {
          const lStart = professionalsRepo.parseTimeToDate(lunchData.hora_inicio, selectedDate);
          const lEnd = professionalsRepo.parseTimeToDate(lunchData.hora_fim, selectedDate);
          if (lEnd.getTime() > lStart.getTime()) {
            allOccupied.push({
              dateTime: lStart,
              duration: (lEnd.getTime() - lStart.getTime()) / 60000,
              type: 'lunch',
            });
          }
        }

        const duration = appointment.servicoDuracao ?? 60;
        const startTime = professionalsRepo.parseTimeToDate(winStart, selectedDate);
        const endTime = professionalsRepo.parseTimeToDate(winEnd, selectedDate);
        const now = new Date();
        const isToday =
          selectedDate.getFullYear() === now.getFullYear() &&
          selectedDate.getMonth() === now.getMonth() &&
          selectedDate.getDate() === now.getDate();

        const result: Slot[] = [];
        for (let cur = new Date(startTime); cur < endTime; cur = new Date(cur.getTime() + 30 * 60000)) {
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
      const newDateTime = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), h, m);
      await appointmentsRepo.reagendarComoCliente(appointment.id, newDateTime.toISOString());
      toast.success(t('resch.success'));
      onClose();
      navigate('/reagendamento-sucesso');
    } catch (e: any) {
      const key = clientApptErrorKey(e);
      toast.error(key ? t(key) : e?.message ?? t('resch.error'));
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
    <div className="modal-overlay">
      <div className="modal-panel max-w-lg overflow-y-auto p-6">
        {confirming && newPreviewDate ? (
          <div>
                        <div className="mt-6 mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
              <RefreshCw className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-center font-display text-xl font-bold text-primary">{t('resch.confirmTitle')}</h2>
            <p className="mt-2 text-center text-sm text-primary/70">{t('resch.confirmSub')}</p>

            <div className="mt-6 flex items-center justify-between gap-2">
              <DateBlock label={t('resch.previous')} date={originalDate} muted />
              <ArrowRight className="h-4 w-4 text-primary" />
              <DateBlock label={t('resch.new')} date={newPreviewDate} />
            </div>
            <div className="mt-8 flex gap-3">
              <button type="button" onClick={() => setConfirming(false)} className="inline-flex items-center justify-center flex-1 h-11 text-sm font-semibold text-primary/50">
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
            <h2 className="mt-4 font-display text-xl font-bold text-primary">{t('resch.newTime')}</h2>
            <p className="mt-1 text-sm text-primary/60">{t('resch.pickSub')}</p>

            <div className="mt-6 flex items-center justify-between">
              <button type="button"
                onClick={() =>
                  setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1))
                }
                className="rounded-full p-1 text-primary hover:bg-primary-50"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <p className="font-bold text-primary">
                {new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(selectedDate)}
              </p>
              <button type="button"
                onClick={() =>
                  setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1))
                }
                className="rounded-full p-1 text-primary hover:bg-primary-50"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1">
              {DIAS.map((d) => (
                <p key={d} className="text-center text-xs font-semibold text-primary/40">
                  {d}
                </p>
              ))}
              {calendarDays.map((d, i) => {
                if (!d) return <div key={i} />;
                const isSel = d.toDateString() === selectedDate.toDateString();
                const isPast = d < today;
                const dow = d.getDay();
                const ch = clinicMap[dow];
                const isClosed = Object.keys(clinicMap).length > 0 && (!ch || ch.fechado);
                const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
                      isSel && 'bg-accent text-white font-bold',
                      !isSel && isRed && 'bg-status-error/10 text-status-error',
                      !isSel && isPast && 'text-primary/20',
                      !isSel && !isRed && !isPast && 'border border-primary/10 text-primary hover:bg-primary-50',
                      isUnavailable && !isSel && 'cursor-not-allowed'
                    )}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>

            <p className="eyebrow mt-6">{t('resch.availableTimes')}</p>
            {loadingTimes ? (
              <div className="loading-delay mt-3 grid grid-cols-2 gap-3" role="status" aria-label={t('common.loading')}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-xl" />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-2xl bg-primary/5 p-4 text-sm text-ink-muted">
                <Calendar className="h-4 w-4" />
                {t('resch.noTimes')}
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {slots.map((s) => {
                  const isSel = selectedStartTime === s.start;
                  return (
                    <button type="button"
                      key={s.start}
                      onClick={() => setSelectedStartTime(s.start)}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left transition',
                        isSel ? 'border-accent bg-accent text-white' : 'border-primary/10 bg-bg-card text-primary'
                      )}
                    >
                      <p className="text-sm font-bold">{s.start} - {s.end}</p>
                      <p className={cn('text-xs font-semibold', isSel ? 'text-white/80' : 'text-primary/50')}>
                        {s.duration} min
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            <button type="button"
              disabled={!selectedStartTime}
              onClick={() => setConfirming(true)}
              className={cn(
                'inline-flex items-center justify-center mt-8 w-full rounded-xl h-12 text-base font-semibold transition',
                selectedStartTime ? 'bg-primary text-white' : 'cursor-not-allowed bg-divider text-ink-muted'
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
      <p className={cn('text-xs font-medium', muted ? 'text-ink/50' : 'text-ink/70')}>
        {label}
      </p>
      <p className="mt-1 text-lg font-bold text-primary">{dateBR(date)}</p>
      <p className={cn('text-sm font-semibold', muted ? 'text-primary/50' : 'text-accent')}>{timeBR(date)}</p>
    </div>
  );
}
