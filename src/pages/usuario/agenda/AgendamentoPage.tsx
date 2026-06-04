import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Search,
  UserX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { professionalsRepo, type OccupiedTime } from '@/repositories/professionals';
import type {
  PacoteTemplateModel,
  ProfessionalModel,
  ProfileModel,
  ServiceModel,
} from '@/types/models';
import { isServicePromo } from '@/types/models';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

interface NavState {
  service?: ServiceModel;
  pacote?: PacoteTemplateModel;
  profissional?: ProfileModel;
  sessaoNumero?: number;
  serviceId?: string;
  serviceName?: string;
  clientId?: string;
  clientName?: string;
  contratoId?: string;
}

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const DIAS_SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

interface Slot {
  start: string;
  end: string;
  duration: number;
}

export default function AgendamentoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as NavState;
  const { userId, isAuthenticated } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const scrollRef = useRef<HTMLDivElement>(null);

  const [professionals, setProfessionals] = useState<ProfessionalModel[]>([]);
  const [selectedProf, setSelectedProf] = useState<ProfessionalModel | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [loadingProfs, setLoadingProfs] = useState(true);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [timeSlots, setTimeSlots] = useState<Slot[]>([]);

  const [clinicConfigMap, setClinicConfigMap] = useState<Record<number, any>>({});
  const [profWorkMap, setProfWorkMap] = useState<Record<number, any> | null>(null);
  const [blockedDaysInMonth, setBlockedDaysInMonth] = useState<Set<number>>(new Set());
  // Validação: precisa escolher o profissional ANTES de selecionar a data.
  const [profError, setProfError] = useState(false);
  const [shakeProfs, setShakeProfs] = useState(false);

  const targetServiceId = state.service?.id ?? state.serviceId;
  const targetPackageId = state.pacote?.id;

  // Load clinic availability
  useEffect(() => {
    if (!clinicaId) return;
    professionalsRepo.getClinicHours(clinicaId).then(setClinicConfigMap).catch(() => {});
  }, [clinicaId]);

  // Se o último horário de hoje já passou (ou a clínica está fechada hoje),
  // já abre a tela com o próximo dia disponível selecionado.
  const autoDateAdjusted = useRef(false);
  useEffect(() => {
    if (autoDateAdjusted.current) return;
    if (Object.keys(clinicConfigMap).length === 0) return; // aguarda horários
    autoDateAdjusted.current = true;

    const now = new Date();
    // Só ajusta se o usuário ainda estiver em "hoje" (não mexeu na data).
    if (selectedDate.toDateString() !== now.toDateString()) return;

    const duration = state.service?.duracaoMinutos ?? 60;
    const isOpen = (cfg: any) => !!cfg && cfg.fechado !== true;

    for (let offset = 0; offset <= 7; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const cfg = clinicConfigMap[d.getDay()];
      if (!isOpen(cfg) || !cfg.hora_fim) continue;

      const closing = professionalsRepo.parseTimeToDate(cfg.hora_fim, d);
      // Último início possível = fechamento - duração do serviço.
      const lastStart = new Date(closing.getTime() - duration * 60000);

      if (offset === 0) {
        // Hoje só serve se ainda dá tempo de encaixar um atendimento.
        if (now < lastStart) return; // hoje ainda é válido — não muda nada
        continue; // hoje já passou — procura o próximo dia
      }
      // Primeiro dia futuro aberto.
      setSelectedDate(d);
      setSelectedTime(null);
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicConfigMap]);

  // Load professionals
  useEffect(() => {
    (async () => {
      try {
        if (state.profissional) {
          const p: ProfessionalModel = {
            id: state.profissional.id,
            nomeCompleto: state.profissional.nomeCompleto,
            email: state.profissional.email,
            tipo: state.profissional.tipo,
            cargo: 'Profissional',
            avatarUrl: state.profissional.avatarUrl,
          };
          setProfessionals([p]);
          setSelectedProf(p);
        } else if (targetServiceId) {
          const list = await professionalsRepo.listByService(targetServiceId);
          setProfessionals(list);
        } else if (targetPackageId) {
          const list = await professionalsRepo.listByPackage(targetPackageId);
          setProfessionals(list);
        } else if (clinicaId) {
          setProfessionals(await professionalsRepo.list(clinicaId));
        }
      } catch (e: any) {
        toast.error('Erro ao carregar profissionais: ' + e.message);
      } finally {
        setLoadingProfs(false);
      }
    })();
  }, [targetServiceId, targetPackageId, state.profissional]);

  // Professional availability + monthly blocks
  useEffect(() => {
    if (!selectedProf || !clinicaId) {
      setProfWorkMap(null);
      return;
    }
    (async () => {
      try {
        const hours = await professionalsRepo.getWorkingHours(selectedProf.id, clinicaId);
        const map: Record<number, any> = {};
        hours.forEach((h: any) => {
          map[h.dia_semana] = h;
        });
        setProfWorkMap(map);
      } catch {
        setProfWorkMap(null);
      }
    })();
  }, [selectedProf, clinicaId]);

  useEffect(() => {
    if (!selectedProf || !clinicaId) {
      setBlockedDaysInMonth(new Set());
      return;
    }
    (async () => {
      try {
        const blocks = await professionalsRepo.getMonthlyBlocks(
          clinicaId,
          selectedProf.id,
          selectedDate.getFullYear(),
          selectedDate.getMonth() + 1
        );
        const days = new Set<number>();
        blocks.forEach((b: any) => {
          if (b.dia_todo) {
            const d = new Date(b.data + 'T00:00:00');
            days.add(d.getDate());
          }
        });
        setBlockedDaysInMonth(days);
      } catch {
        setBlockedDaysInMonth(new Set());
      }
    })();
  }, [selectedProf, selectedDate.getFullYear(), selectedDate.getMonth(), clinicaId]);

  // Compute time slots
  useEffect(() => {
    if (!selectedProf || !clinicaId) {
      setTimeSlots([]);
      return;
    }
    (async () => {
      setLoadingTimes(true);
      try {
        const dow = selectedDate.getDay();
        const profData = await professionalsRepo.getProfessionalBlocksAndLunch(
          clinicaId,
          selectedProf.id,
          selectedDate
        );
        const work = profData.work;
        const lunchData = profData.lunch;
        const blocks = profData.blocks as any[];

        let baseStart: string | undefined;
        let baseEnd: string | undefined;

        // Dia aberto = config existe e NÃO está explicitamente fechada
        // (`fechado === true`). null/undefined/false → aberto.
        const isOpen = (cfg: any) => !!cfg && cfg.fechado !== true;
        const profOpen = isOpen(work);
        const clinicOpen = isOpen(clinicConfigMap[dow]);

        if (profOpen) {
          baseStart = work.hora_inicio;
          baseEnd = work.hora_fim;
        } else if (!work && clinicOpen) {
          baseStart = clinicConfigMap[dow].hora_inicio;
          baseEnd = clinicConfigMap[dow].hora_fim;
        }

        if (!baseStart || !baseEnd) {
          setTimeSlots([]);
          setLoadingTimes(false);
          return;
        }

        // Ajusta janela pra interseção entre prof e clínica, quando ambos abertos
        let finalStart: string = baseStart;
        let finalEnd: string = baseEnd;
        if (work && clinicOpen) {
          const ch = clinicConfigMap[dow];
          if (ch.hora_inicio.localeCompare(finalStart) > 0) finalStart = ch.hora_inicio;
          if (ch.hora_fim.localeCompare(finalEnd) < 0) finalEnd = ch.hora_fim;
        }

        if (finalStart.localeCompare(finalEnd) >= 0) {
          setTimeSlots([]);
          setLoadingTimes(false);
          return;
        }

        if (blockedDaysInMonth.has(selectedDate.getDate())) {
          setTimeSlots([]);
          setLoadingTimes(false);
          return;
        }

        const effectiveClient = state.clientId ?? userId ?? undefined;
        const allOccupied: OccupiedTime[] = await professionalsRepo.getOccupiedTimes({
          profId: selectedProf.id,
          date: selectedDate,
          clientId: effectiveClient,
        });

        blocks.forEach((b: any) => {
          if (b.dia_todo) return;
          if (b.hora_inicio && b.hora_fim) {
            const start = professionalsRepo.parseTimeToDate(b.hora_inicio, selectedDate);
            const end = professionalsRepo.parseTimeToDate(b.hora_fim, selectedDate);
            allOccupied.push({
              dateTime: start,
              duration: (end.getTime() - start.getTime()) / 60000,
              type: 'block',
            });
          }
        });

        if (lunchData && lunchData.hora_inicio && lunchData.hora_fim) {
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

        const slots: Slot[] = [];
        const now = new Date();
        const isToday =
          selectedDate.getFullYear() === now.getFullYear() &&
          selectedDate.getMonth() === now.getMonth() &&
          selectedDate.getDate() === now.getDate();

        const serviceDuration = state.service?.duracaoMinutos ?? 60;
        const startTime = professionalsRepo.parseTimeToDate(finalStart, selectedDate);
        const endTime = professionalsRepo.parseTimeToDate(finalEnd, selectedDate);

        for (
          let current = new Date(startTime);
          current < endTime;
          current = new Date(current.getTime() + 30 * 60000)
        ) {
          const slotStart = new Date(current);
          const slotEnd = new Date(slotStart.getTime() + serviceDuration * 60000);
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
            slots.push({ start: fmt(slotStart), end: fmt(slotEnd), duration: serviceDuration });
          }
        }

        setTimeSlots(slots);
      } catch (e) {
        console.error('slots error', e);
        setTimeSlots([]);
      } finally {
        setLoadingTimes(false);
      }
    })();
  }, [
    selectedProf,
    selectedDate,
    clinicConfigMap,
    blockedDaysInMonth,
    state.service,
    state.clientId,
    userId,
  ]);

  const handleSelectProfessional = (p: ProfessionalModel) => {
    // Visualizar a agenda é livre, mas escolher profissional/reservar exige login.
    if (!isAuthenticated) {
      toast('Faça login para escolher um profissional e agendar.');
      navigate('/login', { state: { from: location.pathname, fromState: state } });
      return;
    }
    setSelectedProf(p);
    setSelectedTime(null);
    setProfError(false);
    setTimeSlots([]);
  };

  const goToConfirmation = () => {
    if (!selectedProf || !selectedTime) return;
    if (!isAuthenticated) {
      toast('Faça login para concluir o agendamento.');
      navigate('/login', { state: { from: location.pathname, fromState: state } });
      return;
    }
    // Em pacote, a sessão/serviço normalmente vêm da tela de seleção de sessões.
    // Quando o admin agenda direto (sem passar por lá), assume a 1ª sessão do
    // 1º serviço do pacote, garantindo serviceId/sessaoNumero válidos.
    const pkgFirstService = state.pacote?.servicos?.[0];
    const sessaoNumero =
      state.sessaoNumero ?? (state.pacote ? 1 : undefined);
    const resolvedServiceId =
      state.service?.id ?? state.serviceId ?? pkgFirstService?.servicoId;
    const procedimentoNome =
      state.service?.nome ?? state.serviceName ?? pkgFirstService?.nome;

    const extra = {
      serviceId: resolvedServiceId,
      serviceName: state.pacote
        ? `${state.pacote.titulo} (Sessão ${sessaoNumero})`
        : state.service?.nome ?? state.serviceName ?? 'Serviço Personalizado',
      pacoteNome: state.pacote?.titulo,
      procedimentoNome,
      price: state.pacote
        ? 'Incluso no Pacote'
        : state.service
          ? isServicePromo(state.service)
            ? currency(state.service.precoPromocional!)
            : currency(state.service.preco)
          : 'A consultar',
      priceValue: state.pacote
        ? 0
        : state.service
          ? isServicePromo(state.service)
            ? state.service.precoPromocional!
            : state.service.preco
          : 0,
      serviceImage: state.pacote?.imagemUrl ?? state.service?.imagemUrl,
      professionalId: selectedProf.id,
      professional: selectedProf.nomeCompleto,
      professionalImage: selectedProf.avatarUrl,
      date: selectedDate.toISOString(),
      time: selectedTime,
      duracaoMinutos: state.service?.duracaoMinutos ?? 60,
      pacote: state.pacote,
      sessaoNumero,
      contratoId: state.contratoId,
      clientId: state.clientId,
      clientName: state.clientName,
    };
    navigate(`${prefix}/confirmacao-agendamento`, { state: { bookingData: extra } });
  };

  const headerTitle = `Reservar ${state.service?.nome ?? state.serviceName ?? state.pacote?.titulo ?? 'Serviço'}`;

  const calendarDays = useMemo(() => {
    const firstDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const lastDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0);
    const offset = firstDay.getDay();
    const cells: Array<{ day: number | null; date?: Date }> = [];
    for (let i = 0; i < offset; i++) cells.push({ day: null });
    for (let d = 1; d <= lastDay.getDate(); d++) {
      cells.push({
        day: d,
        date: new Date(selectedDate.getFullYear(), selectedDate.getMonth(), d),
      });
    }
    return cells;
  }, [selectedDate.getFullYear(), selectedDate.getMonth()]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col"
      style={{ backgroundColor: COLOR_BG }}
    >
      {/* Header */}
      <header
        className="border-b"
        style={{ borderColor: `${COLOR_ACCENT}66`, backgroundColor: COLOR_BG }}
      >
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-6 py-2 md:px-8 md:py-3 lg:px-10">
          <button
            onClick={() => navigate(-1)}
            className="-ml-2 rounded-full p-2 transition hover:bg-black/5"
            style={{ color: COLOR_PRIMARY }}
            aria-label="Fechar"
          >
            <X className="h-6 w-6 md:h-7 md:w-7" />
          </button>
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {headerTitle}
          </h1>
          <div className="w-10 md:w-12" />
        </div>
      </header>

      {/* Scrollable body */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-6 py-6 md:px-8 lg:px-10 lg:py-8">
          {/* Profissional */}
          <p
            className="text-[11px] font-bold uppercase tracking-[1.6px]"
            style={{ color: COLOR_ACCENT }}
          >
            Quem vai te atender
          </p>
          <h2
            className="font-display text-xl font-bold md:text-2xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Selecione o Profissional
          </h2>
          {profError && (
            <p className="mt-1 text-sm font-semibold" style={{ color: '#DC2626' }}>
              Campo obrigatório — escolha o profissional antes de selecionar a data.
            </p>
          )}
          <div
            className={cn('mt-4 min-h-[200px]', shakeProfs && 'animate-shake')}
            onAnimationEnd={() => setShakeProfs(false)}
          >
            {loadingProfs ? (
              <div className="flex h-44 items-center justify-center">
                <div
                  className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                  style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }}
                />
              </div>
            ) : professionals.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center gap-2 text-ink-muted">
                <UserX className="h-10 w-10" />
                <p className="font-semibold">Nenhum profissional disponível</p>
                <p className="text-xs">
                  Tente outra data ou entre em contato com a clínica.
                </p>
              </div>
            ) : (
              <div className="flex gap-5 overflow-x-auto py-2 md:gap-6 lg:gap-8">
                {professionals.map((p) => {
                  const isSel = selectedProf?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => handleSelectProfessional(p)}
                      className="group flex shrink-0 flex-col items-center gap-3 transition active:scale-[.97] focus:outline-none"
                    >
                      <div className="relative">
                        <div
                          className="rounded-full p-[3px] transition-colors"
                          style={{
                            backgroundColor: isSel ? COLOR_ACCENT : `${COLOR_ACCENT}33`,
                          }}
                        >
                          <img
                            src={
                              p.avatarUrl ??
                              'https://images.unsplash.com/photo-1559599101-f09722fb4948?auto=format&fit=crop&w=200&q=80'
                            }
                            alt={p.nomeCompleto}
                            className="h-[68px] w-[68px] rounded-full object-cover transition-transform duration-300 group-hover:scale-105 md:h-[80px] md:w-[80px]"
                          />
                        </div>
                        {isSel && (
                          <span
                            className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full text-white"
                            style={{ backgroundColor: COLOR_ACCENT }}
                          >
                            <Check className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                      <div className="text-center">
                        <p
                          className="font-display text-base md:text-[17px]"
                          style={{
                            color: COLOR_PRIMARY,
                            fontWeight: isSel ? 700 : 600,
                          }}
                        >
                          {p.nomeCompleto}
                        </p>
                        <p
                          className="text-xs font-semibold uppercase tracking-wider"
                          style={{ color: COLOR_ACCENT }}
                        >
                          {p.cargo ?? 'Especialista'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop: 2 columns layout starting from here. Mobile: stack. */}
          <div className="mt-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:gap-10">
            {/* Calendar */}
            <div>
              <div className="flex items-center justify-between">
                <button
                  onClick={() => {
                    setSelectedDate(
                      new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1)
                    );
                    setSelectedTime(null);
                  }}
                  className="rounded-full p-2 transition hover:bg-black/5"
                  style={{ color: COLOR_PRIMARY }}
                >
                  <ChevronLeft className="h-7 w-7" />
                </button>
                <p
                  className="font-display text-2xl font-semibold md:text-3xl"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {MESES[selectedDate.getMonth()]} {selectedDate.getFullYear()}
                </p>
                <button
                  onClick={() => {
                    setSelectedDate(
                      new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1)
                    );
                    setSelectedTime(null);
                  }}
                  className="rounded-full p-2 transition hover:bg-black/5"
                  style={{ color: COLOR_PRIMARY }}
                >
                  <ChevronRight className="h-7 w-7" />
                </button>
              </div>

              <div className="mt-4">
                <div className="grid grid-cols-7 gap-2">
                  {DIAS_SEMANA.map((d) => (
                    <div
                      key={d}
                      className="text-center text-xs font-bold md:text-sm"
                      style={{ color: 'rgba(0,0,0,0.4)' }}
                    >
                      {d}
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-7 gap-2">
                  {calendarDays.map((cell, i) => {
                    if (cell.day === null) return <div key={i} />;
                    const d = cell.date!;
                    const isPast = d < today;
                    const dow = d.getDay();

                    // Considera um dia FECHADO somente se o dado correspondente
                    // existir e estiver explicitamente marcado `fechado === true`.
                    // Linhas com `fechado` null/undefined ou false são tratadas
                    // como abertas — assim a UI nunca pinta tudo vermelho
                    // quando o BD está incompleto. Quando NÃO há nenhum dado
                    // ainda (mapas vazios), também consideramos aberto.
                    const isExplicitlyClosed = (cfg: any) =>
                      !!cfg && cfg.fechado === true;
                    let isClosed = false;
                    const profHasData =
                      !!selectedProf &&
                      !!profWorkMap &&
                      Object.keys(profWorkMap).length > 0;
                    const clinicHasData = Object.keys(clinicConfigMap).length > 0;
                    if (profHasData) {
                      const cfg = profWorkMap![dow];
                      // Sem linha para o dia → cai pra config da clínica como fallback
                      if (cfg == null && clinicHasData) {
                        isClosed = isExplicitlyClosed(clinicConfigMap[dow])
                          || !clinicConfigMap[dow]; // sem linha na clínica = fechado
                      } else {
                        isClosed = !cfg || isExplicitlyClosed(cfg);
                      }
                    } else if (clinicHasData) {
                      const cfg = clinicConfigMap[dow];
                      isClosed = !cfg || isExplicitlyClosed(cfg);
                    }
                    const isFullyBlocked = blockedDaysInMonth.has(cell.day);
                    const isUnavailable = isClosed || isFullyBlocked;
                    const isSelected = selectedDate.getDate() === cell.day;
                    const isSunday = dow === 0;
                    let textColor = 'rgba(0,0,0,0.87)';
                    if (isSelected) textColor = '#FFFFFF';
                    else if (isPast) textColor = `${COLOR_ACCENT}66`;
                    else if (isSunday || isUnavailable) textColor = '#DC2626';

                    return (
                      <button
                        key={i}
                        disabled={isPast || isUnavailable}
                        onClick={() => {
                          // Exige escolher o profissional antes da data.
                          if (!selectedProf) {
                            setProfError(true);
                            setShakeProfs(true);
                            return;
                          }
                          setSelectedDate(
                            new Date(
                              selectedDate.getFullYear(),
                              selectedDate.getMonth(),
                              cell.day!
                            )
                          );
                          setSelectedTime(null);
                        }}
                        className={cn(
                          'flex aspect-square items-center justify-center rounded-full text-base font-medium transition md:text-lg',
                          (isPast || isUnavailable) && 'cursor-not-allowed',
                          !isPast && !isUnavailable && !isSelected && 'hover:bg-black/5 active:scale-95'
                        )}
                        style={{
                          backgroundColor: isSelected ? COLOR_ACCENT : 'transparent',
                          color: textColor,
                          fontWeight: isSelected ? 700 : 500,
                        }}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Time slots */}
            <div className="mt-8 lg:mt-0">
              <p
                className="text-[11px] font-bold uppercase tracking-[1.6px]"
                style={{ color: COLOR_ACCENT }}
              >
                Escolha o melhor horário
              </p>
              <h2
                className="font-display text-xl font-bold md:text-2xl"
                style={{ color: COLOR_PRIMARY }}
              >
                Horários
              </h2>
              <div className="mt-4">
                {loadingTimes ? (
                  <div className="flex h-32 items-center justify-center">
                    <div
                      className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                      style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }}
                    />
                  </div>
                ) : timeSlots.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 text-ink-muted">
                    {selectedProf == null ? (
                      <Search className="h-10 w-10" />
                    ) : (
                      <Clock className="h-10 w-10" />
                    )}
                    <p className="font-semibold">
                      {selectedProf == null
                        ? 'Selecione um profissional'
                        : 'Nenhum horário disponível'}
                    </p>
                    <p className="px-6 text-center text-xs">
                      {selectedProf == null
                        ? 'Escolha um profissional acima para ver os horários disponíveis.'
                        : 'Tente outra data ou outro profissional.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                    {timeSlots.map((slot) => {
                      const isSel = selectedTime === slot.start;
                      return (
                        <button
                          key={slot.start}
                          onClick={() => {
                            setSelectedTime(slot.start);
                            setTimeout(() => {
                              scrollRef.current?.scrollTo({
                                top: scrollRef.current.scrollHeight,
                                behavior: 'smooth',
                              });
                            }, 100);
                          }}
                          className={cn(
                            'flex min-w-0 flex-col items-center justify-center rounded-2xl px-2 py-2.5 transition active:scale-[.97] sm:px-3 sm:py-3',
                            !isSel && 'hover:-translate-y-0.5'
                          )}
                          style={{
                            backgroundColor: isSel ? COLOR_ACCENT : '#FFFFFF',
                            color: isSel ? '#FFFFFF' : COLOR_PRIMARY,
                            border: `1.5px solid ${isSel ? COLOR_ACCENT : `${COLOR_ACCENT}33`}`,
                            boxShadow: isSel
                              ? `0 8px 20px ${COLOR_ACCENT}4D`
                              : '0 2px 4px rgba(0,0,0,0.02)',
                          }}
                        >
                          <span className="whitespace-nowrap text-[13px] font-bold leading-none sm:text-sm md:text-base">
                            {slot.start} – {slot.end}
                          </span>
                          <span
                            className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold leading-none sm:text-xs"
                            style={{
                              color: isSel ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.54)',
                            }}
                          >
                            <Clock className="h-3 w-3" />
                            {slot.duration} min
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* CTA */}
          <button
            disabled={!selectedProf || !selectedTime}
            onClick={goToConfirmation}
            className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-bold tracking-wide transition enabled:active:scale-[.99] lg:mt-10"
            style={{
              backgroundColor: selectedProf && selectedTime ? COLOR_PRIMARY : '#E0E0E0',
              color: selectedProf && selectedTime ? '#FFFFFF' : 'rgba(0,0,0,0.4)',
              cursor: selectedProf && selectedTime ? 'pointer' : 'not-allowed',
              boxShadow:
                selectedProf && selectedTime
                  ? '0 8px 20px rgba(47,94,70,0.3)'
                  : 'none',
              letterSpacing: '0.5px',
            }}
          >
            <CalendarDays className="h-5 w-5" />
            Seguir para confirmação
          </button>
          <div className="h-10" />
        </div>
      </div>
    </div>
  );
}
