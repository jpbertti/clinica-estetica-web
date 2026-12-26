import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Clock, RefreshCw } from 'lucide-react';
import type { AppointmentModel } from '@/types/models';
import { professionalsRepo, type HorarioClinicaRow, type OccupiedTime } from '@/repositories/professionals';
import { diaAberto } from '@/features/horarios/horarioUtils';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { DayStrip } from './DayStrip';
import { cn } from '@/lib/cn';
import { capitalizar, horaMin } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { useEvento } from '@/hooks/useEvento';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioAgenda = iconeSistema('vazio-agenda');

interface Slot {
  start: string;
  end: string;
  /** O horário em que o atendimento já está: aparece, mas não dá para escolher. */
  atual?: boolean;
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Reagendar um atendimento (cliente, admin e profissional): o mesmo desenho do agendamento
 * (DESIGN.md › Fluxo de reserva): mês entre setas, `DayStrip` e horários em Manhã, Tarde e Noite.
 * Mantém a profissional e o serviço; só troca dia e hora. Quem chama decide o que gravar em `onConfirm`.
 */
export function ReagendarModal({
  appointment,
  title,
  subtitle,
  initialDate,
  aviso,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  appointment: AppointmentModel;
  title: string;
  subtitle: string;
  /** Primeiro dia mostrado (cai em hoje se for antes). */
  initialDate?: Date;
  /** Consequência da troca, mostrada ao escolher e na revisão. */
  aviso?: string;
  confirmLabel?: string;
  onClose: () => void;
  /** Grava a troca. Lança erro para manter o modal aberto. */
  onConfirm: (novaData: Date) => Promise<void>;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const hoje = inicioDoDia(new Date());
  const [dia, setDia] = useState<Date>(() => {
    const d = inicioDoDia(initialDate ?? new Date());
    return d < hoje ? hoje : d;
  });
  const [hora, setHora] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [revisando, setRevisando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [clinicMap, setClinicMap] = useState<Record<number, HorarioClinicaRow>>({});
  const [bloqueados, setBloqueados] = useState<Set<string>>(new Set());
  const duracao = appointment.servicoDuracao ?? 60;

  useEffect(() => {
    if (!appointment.clinicaId) return;
    professionalsRepo.getClinicHours(appointment.clinicaId).then(setClinicMap).catch(() => {});
  }, [appointment.clinicaId]);

  // Dias bloqueados inteiros do mês mostrado.
  const ano = dia.getFullYear();
  const mes = dia.getMonth();
  useEffect(() => {
    if (!appointment.clinicaId) return;
    let cancel = false;
    professionalsRepo
      .getMonthlyBlocks(appointment.clinicaId, appointment.profissionalId, ano, mes + 1)
      .then((blocks) => {
        if (cancel) return;
        const set = new Set<string>();
        blocks.forEach((b) => {
          if (b.dia_todo || !b.hora_inicio) set.add(b.data);
        });
        setBloqueados(set);
      })
      .catch(() => {});
    return () => { cancel = true; };
  }, [appointment.clinicaId, appointment.profissionalId, ano, mes]);

  // Horários livres do dia: mesma regra da tela de agendar.
  useEffect(() => {
    let cancel = false;
    setCarregando(true);
    setHora(null);
    setSlots([]);
    (async () => {
      try {
        const profId = appointment.profissionalId;
        // Só a agenda de quem atende e a da própria cliente (T-23).
        const ocupadosP = professionalsRepo.getOccupiedTimes({
          profId,
          date: dia,
          excludeId: appointment.id,
          clientId: appointment.clienteId,
        });
        ocupadosP.catch(() => {});
        const [isBlocked, profData] = await Promise.all([
          professionalsRepo.isDateBlocked(profId, dia),
          professionalsRepo.getProfessionalBlocksAndLunch(appointment.clinicaId!, profId, dia),
        ]);
        if (isBlocked) return;

        // Horário da profissional cruzado com o da clínica; sem horário dela, vale o da clínica.
        const aberto = diaAberto;
        const work = profData.work;
        const ch = clinicMap[dia.getDay()];
        let ini: string | undefined;
        let fim: string | undefined;
        if (aberto(work)) {
          ini = work.hora_inicio;
          fim = work.hora_fim;
          if (aberto(ch)) {
            if (ch.hora_inicio.localeCompare(ini!) > 0) ini = ch.hora_inicio;
            if (ch.hora_fim.localeCompare(fim!) < 0) fim = ch.hora_fim;
          }
        } else if (!work && aberto(ch)) {
          ini = ch.hora_inicio;
          fim = ch.hora_fim;
        }
        if (!ini || !fim || ini.localeCompare(fim) >= 0) return;

        // O próprio atendimento vem na agenda da profissional: ele não ocupa o lugar dele mesmo.
        const marcado = new Date(appointment.dataHora);
        const ocupaLugar = appointment.status !== 'cancelado' && appointment.status !== 'ausente';
        const ocupados: OccupiedTime[] = (await ocupadosP).filter(
          (o) => !ocupaLugar || o.dateTime.getTime() !== marcado.getTime(),
        );
        profData.blocks.forEach((b) => {
          if (b.dia_todo || !b.hora_inicio || !b.hora_fim) return;
          const s = professionalsRepo.parseTimeToDate(b.hora_inicio, dia);
          const e = professionalsRepo.parseTimeToDate(b.hora_fim, dia);
          ocupados.push({ dateTime: s, duration: (e.getTime() - s.getTime()) / 60000, type: 'block' });
        });
        const almoco = profData.lunch;
        if (almoco?.hora_inicio && almoco?.hora_fim) {
          const s = professionalsRepo.parseTimeToDate(almoco.hora_inicio, dia);
          const e = professionalsRepo.parseTimeToDate(almoco.hora_fim, dia);
          if (e > s) ocupados.push({ dateTime: s, duration: (e.getTime() - s.getTime()) / 60000, type: 'lunch' });
        }

        const inicio = professionalsRepo.parseTimeToDate(ini, dia);
        const termino = professionalsRepo.parseTimeToDate(fim, dia);
        const agora = new Date();
        const livres: Slot[] = [];
        for (let cur = new Date(inicio); cur < termino; cur = new Date(cur.getTime() + 30 * 60000)) {
          const s = new Date(cur);
          const e = new Date(s.getTime() + duracao * 60000);
          if (e > termino || s < agora) continue;
          const ocupado = ocupados.some((o) => s < new Date(o.dateTime.getTime() + o.duration * 60000) && e > o.dateTime);
          if (s.getTime() === marcado.getTime()) livres.push({ start: horaMin(s), end: horaMin(e), atual: true });
          else if (!ocupado) livres.push({ start: horaMin(s), end: horaMin(e) });
        }
        if (!cancel) setSlots(livres);
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancel) setCarregando(false);
      }
    })();
    return () => { cancel = true; };
  }, [dia, clinicMap, appointment.id, appointment.dataHora, appointment.clinicaId, appointment.clienteId, appointment.profissionalId, appointment.status, duracao]);

  // Dia sem vaga: passado, clínica fechada ou dia bloqueado inteiro.
  const indisponivel = (d: Date) => {
    if (d < hoje) return true;
    const ch = clinicMap[d.getDay()];
    const fechado = Object.keys(clinicMap).length > 0 && (!ch || ch.fechado === true);
    return fechado || bloqueados.has(isoDia(d));
  };

  // Abriu num dia sem vaga (ex.: amanhã é domingo e a clínica fecha): enquanto a
  // pessoa não escolheu um dia, pula para o próximo com vaga.
  const [escolheuDia, setEscolheuDia] = useState(false);
  const escolherDia = (d: Date) => {
    setEscolheuDia(true);
    setDia(d);
  };
  const pularDiaSemVaga = useEvento(() => {
    if (escolheuDia || Object.keys(clinicMap).length === 0 || !indisponivel(dia)) return;
    let d = dia;
    for (let i = 0; i < 60 && indisponivel(d); i++) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    if (!indisponivel(d)) setDia(d);
  });
  // Só reage quando chegam o horário da clínica e os bloqueios: o dia muda aqui dentro.
  useEffect(() => {
    pularDiaSemVaga();
  }, [clinicMap, bloqueados, escolheuDia, pularDiaSemVaga]);

  const podeVoltarMes = ano * 12 + mes > hoje.getFullYear() * 12 + hoje.getMonth();
  const mudarMes = (dir: 1 | -1) => {
    if (dir < 0 && !podeVoltarMes) return;
    const alvo = new Date(ano, mes + dir, 1);
    let d = alvo < hoje ? new Date(hoje) : alvo;
    for (let i = 0; i < 31 && indisponivel(d) && d.getMonth() === alvo.getMonth(); i++) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    if (d.getMonth() !== alvo.getMonth()) d = alvo < hoje ? new Date(hoje) : alvo;
    escolherDia(d);
  };

  const grupos = [
    { k: 'morning', slots: slots.filter((x) => x.start < '12:00') },
    { k: 'afternoon', slots: slots.filter((x) => x.start >= '12:00' && x.start < '18:00') },
    { k: 'evening', slots: slots.filter((x) => x.start >= '18:00') },
  ].filter((g) => g.slots.length > 0);

  const atual = new Date(appointment.dataHora);
  const nova = hora
    ? new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), Number(hora.slice(0, 2)), Number(hora.slice(3, 5)))
    : null;
  const curto = (d: Date) =>
    capitalizar(
      new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(/\./g, ''),
    );

  const confirmar = async () => {
    if (!nova) return;
    setSalvando(true);
    try {
      await onConfirm(nova);
    } catch {
      /* quem chama mostra o erro; o modal continua aberto */
    } finally {
      setSalvando(false);
    }
  };

  if (revisando && nova) {
    return (
      <Modal
        open
        onClose={onClose}
        title={t('reagendar.confirmTitle')}
        size="md"
        footer={
          <div className="flex gap-3">
            <Button variant="text" className="flex-1" onClick={() => setRevisando(false)} disabled={salvando}>
              {t('comum.voltar')}
            </Button>
            <Button className="flex-1" loading={salvando} onClick={confirmar}>
              {confirmLabel ?? t('reagendar.confirmSwap')}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary">
            <RefreshCw className="h-7 w-7" />
          </span>
          <p className="mt-3 text-sm text-ink-muted">{t('reagendar.confirmSub')}</p>
        </div>
        {aviso && <Aviso texto={aviso} />}
        <div className="mt-6 overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <p className="border-b border-divider px-5 py-3 font-semibold text-primary">
            {appointment.servicoNome ?? t('comum.servico')}
            {appointment.profissionalNome && (
              <span className="block text-sm font-normal text-ink-muted">{appointment.profissionalNome}</span>
            )}
          </p>
          <div className="flex items-center gap-3 px-5 py-4">
            <Quando rotulo={t('reagendar.previous')} data={curto(atual)} hora={horaMin(atual)} riscado />
            <ArrowRight className="h-5 w-5 shrink-0 text-accent" />
            <Quando rotulo={t('reagendar.new')} data={curto(nova)} hora={hora!} />
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <div className="space-y-3">
          <p key={hora ?? 'vazio'} className={cn('anim-swap text-center text-sm', nova ? 'font-semibold text-primary' : 'text-ink-muted')}>
            {nova ? `${curto(nova)} · ${hora}` : t('reserva.pickTime')}
          </p>
          <Button size="lg" className="w-full" disabled={!hora} onClick={() => setRevisando(true)}>
            {t('reagendar.review')}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-ink-muted">{subtitle}</p>
      {aviso && <Aviso texto={aviso} />}
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-bg px-3 py-1.5 text-xs font-semibold text-ink">
        <Clock className="h-4 w-4 text-ink-muted" />
        {t('reagendar.current')} <span className="num">{curto(atual)} · {horaMin(atual)}</span>
      </p>

      <section className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => mudarMes(-1)}
            disabled={!podeVoltarMes}
            className="icon-btn press text-primary disabled:opacity-30"
            aria-label={t('reserva.prevMonth')}
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h3 key={`${ano}-${mes}`} className="anim-swap font-display text-xl font-semibold text-primary">
            {capitalizar(new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(dia))}
          </h3>
          <button
            type="button"
            onClick={() => mudarMes(1)}
            className="icon-btn press text-primary"
            aria-label={t('reserva.nextMonth')}
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
        {/* Avança sobre o respiro do modal para caberem 5 dias no celular. */}
        <DayStrip className="-mx-3 mt-4" value={dia} onChange={escolherDia} isUnavailable={indisponivel} min={hoje} travar />
      </section>

      <section className="mt-6">
        <p className="eyebrow">{t('reserva.chooseBestTime')}</p>
        <h3 className="font-display text-xl font-bold text-primary">{t('reagendar.availableTimes')}</h3>
        <div className="mt-4">
          {carregando ? (
            <div className="loading-delay grid grid-cols-4 gap-2" role="status" aria-label={t('comum.loading')}>
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-11 rounded-xl" />
              ))}
            </div>
          ) : grupos.length === 0 ? (
            <EmptyState variant="compact" icon={<VazioAgenda />} title={t('reserva.noTimes')} description={t('reagendar.noTimesHint')} />
          ) : (
            <div className="flex flex-col gap-6">
              {grupos.map((g) => (
                <div key={g.k}>
                  <p className="eyebrow-sm mb-2">{t(`reserva.${g.k}`)}</p>
                  <GrupoDeslizante valor={hora} className="grid grid-cols-4 gap-2">
                    {g.slots.map((s) => {
                      if (s.atual) {
                        return (
                          <button
                            type="button"
                            key={s.start}
                            disabled
                            title={t('reagendar.currentSlot')}
                            aria-label={`${s.start}, ${t('reagendar.currentSlot')}`}
                            className="num h-11 cursor-not-allowed rounded-xl border border-dashed border-divider bg-bg text-sm font-semibold text-ink-muted line-through"
                          >
                            {s.start}
                          </button>
                        );
                      }
                      const sel = hora === s.start;
                      return (
                        <button
                          type="button"
                          key={s.start}
                          onClick={() => setHora(s.start)}
                          aria-pressed={sel}
                          className={cn(
                            'press num h-11 rounded-xl border text-sm font-semibold transition-colors duration-fast',
                            sel
                              ? 'border-primary bg-primary text-white shadow-card'
                              : 'border-divider bg-bg-card text-primary hover:border-primary/40',
                          )}
                        >
                          <span className="relative">{s.start}</span>
                        </button>
                      );
                    })}
                  </GrupoDeslizante>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </Modal>
  );
}

function Quando({ rotulo, data, hora, riscado }: { rotulo: string; data: string; hora: string; riscado?: boolean }) {
  return (
    <div className="min-w-0 flex-1 text-center">
      <p className="meta-label">{rotulo}</p>
      <p className={cn('mt-1 whitespace-nowrap text-sm font-semibold', riscado ? 'text-ink-muted line-through' : 'text-ink')}>{data}</p>
      <p className={cn('num text-lg font-bold', riscado ? 'text-ink-muted line-through' : 'text-primary')}>{hora}</p>
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <p role="note" className="mt-3 rounded-xl bg-status-warning/10 p-3 text-left text-sm text-ink">
      {texto}
    </p>
  );
}
