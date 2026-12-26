import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import {
  professionalsRepo,
  type HorarioClinicaRow,
  type HorarioTrabalhoRow,
  type OccupiedTime,
} from '@/repositories/professionals';
import { diaAberto } from '@/features/horarios/horarioUtils';
import type {
  PacoteTemplateModel,
  ProfessionalModel,
  ProfileModel,
  ServiceModel,
} from '@/types/models';
import { isServicePromo } from '@/types/models';
import { capitalizar, moeda, horaMin, parseData } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/Button';
import { DayStrip } from '@/components/agenda/DayStrip';
import { EmptyState } from '@/components/common/EmptyState';
import { FlowSteps } from '@/components/common/FlowSteps';
import { usePassosReserva } from '@/hooks/usePassosReserva';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { useEvento } from '@/hooks/useEvento';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { useAppConfig } from '@/stores/appConfig';
import { useFaltasNaReserva } from '@/features/faltas/useFaltasNaReserva';
import { ReservaBloqueadaModal } from '@/features/faltas/AvisosReserva';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const IconeProfissional = iconeSistema('profissional');
const SemProfissional = iconeSistema('sem-profissional');

interface NavState {
  service?: ServiceModel;
  pacote?: PacoteTemplateModel;
  profissional?: ProfileModel;
  sessaoNumero?: number;
  serviceId?: string;
  serviceName?: string;
  clientId?: string;
  clientName?: string;
  /** Pedido da lista de espera que este agendamento atende. */
  esperaId?: string;
  contratoId?: string;
  /** Sessão de pacote: primeiro dia liberado (AAAA-MM-DD), o seguinte ao da sessão anterior. */
  aPartirDe?: string;
  /** Quando é a sessão anterior (ISO), para o aviso. */
  sessaoAnteriorEm?: string;
}

interface Slot {
  start: string;
  end: string;
  duration: number;
}

export default function AgendamentoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const lang = useI18n((s) => s.lang);
  const state = (location.state ?? {}) as NavState;
  const { userId, isAuthenticated } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  // Política de faltas (13.2): a cliente bloqueada vê os horários, mas reserva falando com a clínica.
  const faltas = useFaltasNaReserva(clinicaId, isAuthenticated && !state.clientId);
  const whatsappClinica = useAppConfig((s) => s.whatsapp || s.telefoneFixo);
  const [avisoBloqueio, setAvisoBloqueio] = useState(false);

  const [professionals, setProfessionals] = useState<ProfessionalModel[]>([]);
  const [selectedProf, setSelectedProf] = useState<ProfessionalModel | null>(null);
  // Primeiro dia que pode: hoje, ou o dia seguinte ao da sessão anterior do pacote.
  const inicio = (() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const apos = state.aPartirDe ? parseData(state.aPartirDe) : null;
    return apos && apos > hoje ? apos : hoje;
  })();
  const [selectedDate, setSelectedDate] = useState<Date>(() => (inicio > new Date() ? new Date(inicio) : new Date()));
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [loadingProfs, setLoadingProfs] = useState(true);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [timeSlots, setTimeSlots] = useState<Slot[]>([]);

  const [clinicConfigMap, setClinicConfigMap] = useState<Record<number, HorarioClinicaRow>>({});
  const [profWorkMap, setProfWorkMap] = useState<Record<number, HorarioTrabalhoRow> | null>(null);
  const [blockedDaysInMonth, setBlockedDaysInMonth] = useState<Set<number>>(new Set());
  // Validação: precisa escolher o profissional ANTES de selecionar a data.
  const [profError, setProfError] = useState(false);
  const [shakeProfs, setShakeProfs] = useState(false);
  // O passo 1 tem três partes, uma liberando a outra: profissional › dia › horário.
  // O dia já vem marcado (o primeiro com vaga), mas só conta depois que a cliente toca nele.
  const [diaEscolhido, setDiaEscolhido] = useState(false);
  const diaRef = useRef<HTMLElement>(null);
  const horarioRef = useRef<HTMLElement>(null);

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
  const pularParaDiaAberto = useEvento(() => {
    if (autoDateAdjusted.current) return;
    if (Object.keys(clinicConfigMap).length === 0) return; // aguarda horários
    autoDateAdjusted.current = true;

    const now = new Date();
    // Só ajusta se o usuário ainda estiver no primeiro dia possível (não mexeu na data).
    if (selectedDate.toDateString() !== inicio.toDateString()) return;
    const ehHoje = inicio.toDateString() === now.toDateString();

    const duration = state.service?.duracaoMinutos ?? 60;
    const isOpen = diaAberto;

    for (let offset = 0; offset <= 7; offset++) {
      const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + offset);
      const cfg = clinicConfigMap[d.getDay()];
      if (!isOpen(cfg) || !cfg.hora_fim) continue;

      const closing = professionalsRepo.parseTimeToDate(cfg.hora_fim, d);
      // Último início possível = fechamento - duração do serviço.
      const lastStart = new Date(closing.getTime() - duration * 60000);

      if (offset === 0) {
        if (!ehHoje) return; // dia futuro aberto: fica nele
        // Hoje só serve se ainda dá tempo de encaixar um atendimento.
        if (now < lastStart) return; // hoje ainda é válido — não muda nada
        continue; // hoje já passou — procura o próximo dia
      }
      // Primeiro dia futuro aberto.
      setSelectedDate(d);
      setSelectedTime(null);
      return;
    }
  });
  useEffect(() => pularParaDiaAberto(), [clinicConfigMap, pularParaDiaAberto]);

  // Load professionals
  const carregarProfissionais = useEvento(() => {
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
      } catch (e) {
        falhou(e);
      } finally {
        setLoadingProfs(false);
      }
    })();
  });
  useEffect(() => carregarProfissionais(), [targetServiceId, targetPackageId, state.profissional, carregarProfissionais]);

  // Professional availability + monthly blocks
  useEffect(() => {
    if (!selectedProf || !clinicaId) {
      setProfWorkMap(null);
      return;
    }
    (async () => {
      try {
        const hours = await professionalsRepo.getWorkingHours(selectedProf.id, clinicaId);
        const map: Record<number, HorarioTrabalhoRow> = {};
        hours.forEach((h) => {
          map[h.dia_semana] = h;
        });
        setProfWorkMap(map);
      } catch {
        setProfWorkMap(null);
      }
    })();
  }, [selectedProf, clinicaId]);

  const carregarBloqueiosDoMes = useEvento(() => {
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
        blocks.forEach((b) => {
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
  });
  // Recarrega só na troca de mês (não a cada dia escolhido).
  const anoSelecionado = selectedDate.getFullYear();
  const mesSelecionado = selectedDate.getMonth();
  useEffect(
    () => carregarBloqueiosDoMes(),
    [selectedProf, anoSelecionado, mesSelecionado, clinicaId, carregarBloqueiosDoMes],
  );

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
        // Horários ocupados e expediente/bloqueios saem juntos (antes, um depois do outro).
        const effectiveClient = state.clientId ?? userId ?? undefined;
        const occupiedPromise = professionalsRepo.getOccupiedTimes({
          profId: selectedProf.id,
          date: selectedDate,
          clientId: effectiveClient,
        });
        // Se a tela sair antes por dia fechado, a consulta não vira erro solto.
        occupiedPromise.catch(() => {});
        const profData = await professionalsRepo.getProfessionalBlocksAndLunch(
          clinicaId,
          selectedProf.id,
          selectedDate
        );
        const work = profData.work;
        const lunchData = profData.lunch;
        const blocks = profData.blocks;

        let baseStart: string | undefined;
        let baseEnd: string | undefined;

        // Dia aberto = config existe e NÃO está explicitamente fechada
        // (`fechado === true`). null/undefined/false → aberto.
        const isOpen = diaAberto;
        const profOpen = isOpen(work);
        const clinicOpen = isOpen(clinicConfigMap[dow]);

        if (work && profOpen) {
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

        const allOccupied: OccupiedTime[] = await occupiedPromise;

        blocks.forEach((b) => {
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
            slots.push({ start: horaMin(slotStart), end: horaMin(slotEnd), duration: serviceDuration });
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
    clinicaId,
  ]);

  // Desce até a próxima parte assim que ela é liberada (depois do render que a destrava).
  const descerPara = (ref: React.RefObject<HTMLElement>) => {
    const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() =>
      ref.current?.scrollIntoView?.({ behavior: reduzir ? 'auto' : 'smooth', block: 'start' }),
    );
  };

  const handleSelectProfessional = (p: ProfessionalModel) => {
    // Visualizar a agenda é livre, mas escolher profissional/reservar exige login.
    if (!isAuthenticated) {
      toast(t('reserva.loginToChoose'));
      navigate('/login', { state: { from: location.pathname, fromState: state } });
      return;
    }
    const primeiraVez = !selectedProf;
    setSelectedProf(p);
    setSelectedTime(null);
    setProfError(false);
    setTimeSlots([]);
    // Profissional novo: o dia volta a ser escolhido (a agenda dela é outra).
    if (selectedProf?.id !== p.id) setDiaEscolhido(false);
    if (primeiraVez || selectedProf?.id !== p.id) descerPara(diaRef);
  };

  const goToConfirmation = () => {
    if (!selectedProf || !selectedTime) return;
    if (!isAuthenticated) {
      toast(t('reserva.loginToFinish'));
      navigate('/login', { state: { from: location.pathname, fromState: state } });
      return;
    }
    if (faltas.situacao.bloqueada && !state.clientId) {
      setAvisoBloqueio(true);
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
        ? `${state.pacote.titulo} (${t('reserva.sessionWord')} ${sessaoNumero})`
        : state.service?.nome ?? state.serviceName ?? t('reserva.customService'),
      pacoteNome: state.pacote?.titulo,
      procedimentoNome,
      price: state.pacote
        ? t('reserva.includedInPackage')
        : state.service
          ? isServicePromo(state.service)
            ? moeda(state.service.precoPromocional!)
            : moeda(state.service.preco)
          : t('comum.aConsultar'),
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
      esperaId: state.esperaId,
    };
    // Com pagamento online, o passo 2 é a escolha de como pagar; a confirmação vem depois.
    const proximo = passos.includes('pagamento') ? 'opcoes-pagamento' : 'confirmacao-agendamento';
    navigate(`${prefix}/${proximo}`, { state: { bookingData: extra } });
  };

  const servicoNome =
    state.service?.nome ?? state.serviceName ?? state.pacote?.titulo ?? t('comum.servico');
  const duracao = state.service?.duracaoMinutos ?? 60;
  const precoValor = state.pacote
    ? 0
    : state.service
      ? isServicePromo(state.service)
        ? state.service.precoPromocional!
        : state.service.preco
      : 0;
  const precoTexto = state.pacote
    ? t('reserva.includedInPackage')
    : state.service
      ? moeda(precoValor)
      : t('comum.aConsultar');
  const passos = usePassosReserva({
    clinicaId,
    valor: precoValor,
    pacote: !!state.pacote,
    paraOutroCliente: !!state.clientId,
  });

  // Antes de `inicio` não pode (passado ou antes da sessão anterior do pacote).
  const today = inicio;

  // Dia sem vaga: passado, fechado (profissional ou clínica) ou bloqueado o dia todo.
  // Só valores marcados `fechado === true` contam como fechado; sem dado = aberto.
  const diaIndisponivel = (d: Date) => {
    if (d < today) return true;
    const dow = d.getDay();
    const fechado = (cfg: { fechado: boolean | null } | null | undefined) => !!cfg && cfg.fechado === true;
    const profHasData = !!selectedProf && !!profWorkMap && Object.keys(profWorkMap).length > 0;
    const clinicHasData = Object.keys(clinicConfigMap).length > 0;
    let isClosed = false;
    if (profHasData) {
      const cfg = profWorkMap![dow];
      if (cfg == null && clinicHasData) isClosed = fechado(clinicConfigMap[dow]) || !clinicConfigMap[dow];
      else isClosed = !cfg || fechado(cfg);
    } else if (clinicHasData) {
      const cfg = clinicConfigMap[dow];
      isClosed = !cfg || fechado(cfg);
    }
    const mesmoMes =
      d.getFullYear() === selectedDate.getFullYear() && d.getMonth() === selectedDate.getMonth();
    return isClosed || (mesmoMes && blockedDaysInMonth.has(d.getDate()));
  };

  const escolherDia = (d: Date) => {
    // Precisa escolher o profissional antes da data.
    if (!selectedProf) {
      setProfError(true);
      setShakeProfs(true);
      return;
    }
    setSelectedDate(d);
    setSelectedTime(null);
    if (!diaEscolhido) {
      setDiaEscolhido(true);
      descerPara(horarioRef);
    }
  };

  // Parte atual do passo 1 e quanto do primeiro traço ela enche.
  const parte: 'profissional' | 'dia' | 'horario' = !selectedProf ? 'profissional' : !diaEscolhido ? 'dia' : 'horario';
  const progressoParte = parte === 'profissional' ? 1 / 3 : parte === 'dia' ? 2 / 3 : 1;
  const legendaParte =
    parte === 'profissional' ? t('reserva.stepProf') : parte === 'dia' ? t('reserva.stepDay') : t('reserva.stepTime');
  const diaTravado = parte === 'profissional';
  const horarioTravado = parte !== 'horario';

  // Parte travada: não recebe toque nem foco (React 18 não conhece `inert` como prop).
  useEffect(() => {
    diaRef.current?.toggleAttribute('inert', diaTravado);
    horarioRef.current?.toggleAttribute('inert', horarioTravado);
  }, [diaTravado, horarioTravado]);

  const mesTitulo = capitalizar(
    new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(selectedDate),
  );
  const podeVoltarMes =
    selectedDate.getFullYear() * 12 + selectedDate.getMonth() > today.getFullYear() * 12 + today.getMonth();

  // Troca de mês: vai para o primeiro dia com vaga do mês (hoje, se for o mês atual).
  const mudarMes = (dir: 1 | -1) => {
    if (dir < 0 && !podeVoltarMes) return;
    const alvo = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + dir, 1);
    let d = alvo < today ? new Date(today) : alvo;
    for (let i = 0; i < 31 && diaIndisponivel(d) && d.getMonth() === alvo.getMonth(); i++) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    if (d.getMonth() !== alvo.getMonth()) d = alvo < today ? new Date(today) : alvo;
    setSelectedDate(d);
    setSelectedTime(null);
  };

  // Horários agrupados por período do dia.
  const grupos = [
    { k: 'morning', slots: timeSlots.filter((x) => x.start < '12:00') },
    { k: 'afternoon', slots: timeSlots.filter((x) => x.start >= '12:00' && x.start < '18:00') },
    { k: 'evening', slots: timeSlots.filter((x) => x.start >= '18:00') },
  ].filter((g) => g.slots.length > 0);

  const resumo = selectedTime
    ? `${capitalizar(
        new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' })
          .format(selectedDate)
          .replace(/\./g, ''),
      )} · ${selectedTime} · ${precoTexto}`
    : null;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        {/* Fica presa no topo enquanto a página desce de uma parte para a outra (sobe junto quando o topo do celular some). */}
        <div className="gutter sticky top-[var(--topo-visivel,4rem)] z-10 -mx-4 transition-[top] duration-base motion-reduce:transition-none bg-bg pb-1 pt-2 md:-mx-6 lg:-mx-8">
          <FlowSteps passos={passos} atual="horario" progresso={progressoParte} legenda={legendaParte} className="mb-2" />
        </div>
        <PageHeader back fit title={servicoNome} subtitle={`${duracao} min · ${precoTexto}`} />

        {/* Profissional */}
        <section>
          <p className="eyebrow">{t('reserva.whoAttends')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('reserva.selectProf')}</h2>
          {profError && (
            <p className="mt-1 text-sm font-semibold text-status-error">{t('reserva.profRequired')}</p>
          )}
          <div
            className={cn('mt-4', shakeProfs && 'animate-shake')}
            onAnimationEnd={() => setShakeProfs(false)}
          >
            {loadingProfs ? (
              <div className="loading-delay -mx-4 flex gap-4 overflow-hidden px-4 py-1" role="status" aria-label={t('comum.loading')}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex w-24 shrink-0 flex-col items-center gap-2">
                    <Skeleton className="h-16 w-16 rounded-full" />
                    <Skeleton className="h-4 w-16 rounded-md" />
                    <Skeleton className="h-3 w-12 rounded-md" />
                  </div>
                ))}
              </div>
            ) : professionals.length === 0 ? (
              <EmptyState
                variant="compact"
                icon={<SemProfissional />}
                title={t('reserva.noProfs')}
                description={t('reserva.noProfsSub')}
              />
            ) : (
              <div className="no-scrollbar fade-x -mx-4 flex gap-4 overflow-x-auto px-4 py-1">
                {professionals.map((p) => {
                  const isSel = selectedProf?.id === p.id;
                  return (
                    <button type="button"
                      key={p.id}
                      onClick={() => handleSelectProfessional(p)}
                      aria-pressed={isSel}
                      className="press flex min-w-24 shrink-0 flex-col items-center gap-2"
                    >
                      <span className="relative">
                        <span
                          className={cn(
                            'block rounded-full p-1 transition-colors duration-fast',
                            isSel ? 'bg-accent' : 'bg-accent/20',
                          )}
                        >
                          <Avatar src={p.avatarUrl} name={p.nomeCompleto} size={56} className="text-xl" />
                        </span>
                        {isSel && (
                          <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white">
                            <Check className="h-4 w-4" />
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col items-center">
                        <span
                          className={cn(
                            'whitespace-nowrap text-center font-display text-base leading-tight text-primary',
                            isSel ? 'font-bold' : 'font-semibold',
                          )}
                        >
                          {p.nomeCompleto}
                        </span>
                        <span className="eyebrow-sm whitespace-nowrap text-center">{p.cargo ?? t('reserva.specialist')}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Dia: liberado depois de escolher o profissional */}
        <section
          ref={diaRef}
          aria-disabled={diaTravado || undefined}
          className={cn('mt-8 scroll-mt-32 transition-opacity duration-base', diaTravado && 'pointer-events-none select-none opacity-40')}
        >
          {/* Mês centralizado; as setas trocam de mês e já caem no primeiro dia com vaga. */}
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
            <h2 key={mesTitulo} className="anim-swap font-display text-2xl font-semibold text-primary">
              {mesTitulo}
            </h2>
            <button
              type="button"
              onClick={() => mudarMes(1)}
              className="icon-btn press text-primary"
              aria-label={t('reserva.nextMonth')}
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>
          {state.aPartirDe && state.sessaoAnteriorEm && state.sessaoNumero && (
            <p className="mt-3 rounded-xl bg-soft-gold px-3 py-2 text-sm text-accent">
              {t('reserva.sessaoAPartirDe', {
                sessao: state.sessaoNumero,
                anterior: state.sessaoNumero - 1,
                dia: new Date(state.sessaoAnteriorEm).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' }),
                inicio: inicio.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' }),
              })}
            </p>
          )}
          <DayStrip
            className="mt-4"
            value={selectedDate}
            onChange={escolherDia}
            isUnavailable={diaIndisponivel}
            min={today}
            travar
          />
        </section>

        {/* Horário: liberado depois de escolher o dia */}
        <section
          ref={horarioRef}
          aria-disabled={horarioTravado || undefined}
          className={cn('mt-8 scroll-mt-32 transition-opacity duration-base', horarioTravado && 'pointer-events-none select-none opacity-40')}
        >
          <p className="eyebrow">{t('reserva.chooseBestTime')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('reserva.times')}</h2>
          <div className="mt-4">
            {loadingTimes ? (
              <div className="loading-delay" role="status" aria-label={t('comum.loading')}>
                <Skeleton className="mb-2 h-3 w-16 rounded-md" />
                <div className="grid grid-cols-4 gap-2">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="h-11 rounded-xl" />
                  ))}
                </div>
              </div>
            ) : timeSlots.length === 0 ? (
              <EmptyState
                variant="compact"
                icon={<IconeProfissional />}
                title={selectedProf == null ? t('reserva.selectProfShort') : t('reserva.noTimes')}
                description={selectedProf == null ? t('reserva.selectProfHint') : t('reserva.noTimesHint')}
              />
            ) : (
              <div className="flex flex-col gap-6">
                {grupos.map((g) => (
                  <div key={g.k}>
                    <p className="meta-label mb-2">{t(`reserva.${g.k}`)}</p>
                    <GrupoDeslizante valor={selectedTime} className="grid grid-cols-4 gap-2">
                      {g.slots.map((slot) => {
                        const isSel = selectedTime === slot.start;
                        return (
                          <button type="button"
                            key={slot.start}
                            onClick={() => setSelectedTime(slot.start)}
                            aria-pressed={isSel}
                            className={cn(
                              'press num h-11 rounded-xl border text-sm font-semibold transition-colors duration-fast',
                              isSel
                                ? 'border-primary bg-primary text-white shadow-card'
                                : 'border-divider bg-bg-card text-primary hover:border-primary/40',
                            )}
                          >
                            <span className="relative">{slot.start}</span>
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
      </div>

      <StickyActionBar stack>
        <p
          key={resumo ?? 'vazio'}
          className={cn(
            'anim-swap text-center text-sm',
            resumo ? 'font-semibold text-primary' : 'text-ink-muted',
          )}
        >
          {resumo ?? t('reserva.pickTime')}
        </p>
        <Button
          size="lg"
          className="w-full"
          disabled={!selectedProf || !selectedTime}
          onClick={goToConfirmation}
        >
          {t('reserva.continue')}
        </Button>
      </StickyActionBar>

      <ReservaBloqueadaModal open={avisoBloqueio} onClose={() => setAvisoBloqueio(false)} whatsapp={whatsappClinica} />
    </div>
  );
}
