import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  LayoutGrid,
  List as ListIcon,
  Lock,
  UserX,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import { caixaRepo } from '@/repositories/caixa';
import { notificationsRepo } from '@/repositories/notifications';
import { nfseRepo } from '@/repositories/nfse';
import { supabase } from '@/lib/supabase';
import type { AppointmentModel, AppointmentStatus } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Card } from '@/components/ui/Card';
import {
  PaymentDialog,
  type PaymentResult,
} from '@/components/dialogs/PaymentDialog';
import { loadPackagePayCtx, type PackagePayCtx } from '@/features/atendimentos/packagePayment';
import { packagesRepo } from '@/repositories/packages';
import { AdminRescheduleSheet } from '@/components/dialogs/AdminRescheduleSheet';
import { SwitchProfessionalDialog } from '@/components/dialogs/SwitchProfessionalDialog';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Modal } from '@/components/dialogs/Modal';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import {
  AppointmentRow,
  GridView,
  MonthlyView,
  groupByDay,
  type ActionId,
  type AgendaBlock,
  type LunchTime,
} from '@/components/agenda/AgendaViews';
import { cn } from '@/lib/cn';
import { currency } from '@/utils/format';
import { useT, useI18n } from '@/i18n';

type ViewMode = 'list' | 'grid' | 'monthly';
type StatusFilter = 'todos' | AppointmentStatus;

const STATUS_OPTIONS: { value: StatusFilter; labelKey: string; dot: string }[] = [
  { value: 'todos', labelKey: 'common.todos', dot: 'bg-primary' },
  { value: 'confirmado', labelKey: 'status.confirmado', dot: 'bg-status-success' },
  { value: 'pendente', labelKey: 'status.pendente', dot: 'bg-status-warning' },
  { value: 'concluido', labelKey: 'status.concluido', dot: 'bg-status-info' },
  { value: 'cancelado', labelKey: 'status.cancelado', dot: 'bg-status-error' },
  { value: 'no_show', labelKey: 'notif.cat.noShow', dot: 'bg-status-warning' },
];

/** Opções do submenu "Alterar status" (todas as transições possíveis). */
const STATUS_OPCOES: {
  value: AppointmentStatus;
  labelKey: string;
  icon: typeof CheckCircle;
  color: string;
}[] = [
  { value: 'confirmado', labelKey: 'agenda.action.confirmar', icon: CheckCircle, color: 'text-status-info' },
  { value: 'concluido', labelKey: 'agenda.action.concluir', icon: CheckCircle, color: 'text-primary' },
  { value: 'pendente', labelKey: 'agenda.action.pendente', icon: Clock, color: 'text-accent' },
  { value: 'no_show', labelKey: 'agenda.action.noShow', icon: UserX, color: 'text-status-warning' },
  { value: 'cancelado', labelKey: 'agenda.action.cancelar', icon: XCircle, color: 'text-status-error' },
];

export default function ProfissionalAgendaPage() {
  const navigate = useNavigate();
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { userId, userTipo, clinicaAtivaId } = useAuth();
  const { nomeComercial, logoUrl, endereco, cidade, uf } = useAppConfig();
  const [reciboAppt, setReciboAppt] = useState<AppointmentModel | null>(null);

  useEffect(() => {
    if (!reciboAppt) return;
    const t = setTimeout(() => {
      window.print();
      setReciboAppt(null);
    }, 60);
    return () => clearTimeout(t);
  }, [reciboAppt]);

  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [appointments, setAppointments] = useState<AppointmentModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCaixaId, setActiveCaixaId] = useState<string | null>(null);
  const [clinicAvailableDays, setClinicAvailableDays] = useState<Set<number>>(new Set());
  const [blockedDays, setBlockedDays] = useState<Set<string>>(new Set());
  const [lunch, setLunch] = useState<LunchTime | null>(null);
  const [agendaBlocks, setAgendaBlocks] = useState<AgendaBlock[]>([]);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement>(null);

  // dialogs
  const [paymentTarget, setPaymentTarget] = useState<{
    appt: AppointmentModel;
    newStatus: AppointmentStatus | 'pagar';
  } | null>(null);
  const [pkgCtx, setPkgCtx] = useState<PackagePayCtx | null>(null);
  const [descontoMaximo, setDescontoMaximo] = useState(100);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentModel | null>(null);
  const [switchTarget, setSwitchTarget] = useState<AppointmentModel | null>(null);
  const [unpaidTarget, setUnpaidTarget] = useState<AppointmentModel | null>(null);
  const [closedCaixaOpen, setClosedCaixaOpen] = useState(false);
  const [statusSubMenu, setStatusSubMenu] = useState<AppointmentModel | null>(null);

  // ====== Data loaders (TanStack Query) ===========================
  // Disponibilidade do mês (dias da clínica + bloqueios de dia inteiro).
  const availQuery = useQuery({
    queryKey: ['prof', 'agenda-avail', clinicaAtivaId, userId, selectedDate.getFullYear(), selectedDate.getMonth()],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const [days, blocks] = await Promise.all([
        professionalsRepo.getClinicAvailabilityDays(clinicaAtivaId as string),
        professionalsRepo.getMonthlyBlocks(
          clinicaAtivaId as string,
          userId as string,
          selectedDate.getFullYear(),
          selectedDate.getMonth() + 1,
        ),
      ]);
      const set = new Set<string>();
      blocks.forEach((b: any) => { if (b.dia_todo) set.add(b.data); });
      return { days, blockedDays: set };
    },
  });
  useEffect(() => {
    if (!availQuery.data) return;
    setClinicAvailableDays(availQuery.data.days);
    setBlockedDays(availQuery.data.blockedDays);
  }, [availQuery.data]);

  // Agendamentos do dia/mês + caixa ativo + almoço + bloqueios do dia.
  const dayKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}-${selectedDate.getDate()}`;
  const apptQuery = useQuery({
    queryKey: ['prof', 'agenda', clinicaAtivaId, userId, dayKey, viewMode, statusFilter],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const uId = userId as string;
      // Caixa é opcional — não deve impedir o carregamento da agenda.
      let caixaId: string | null = null;
      try {
        const caixa = await caixaRepo.current(cId);
        caixaId = caixa?.id ?? null;
      } catch (e) {
        console.warn('Não foi possível carregar o caixa ativo:', e);
      }

      const blocks = await professionalsRepo.getProfessionalBlocksAndLunch(cId, uId, selectedDate);
      const lunchRaw = blocks.lunch as any;
      let lunchVal: LunchTime | null = null;
      if (lunchRaw?.hora_inicio && lunchRaw?.hora_fim) {
        const [ih, im] = lunchRaw.hora_inicio.split(':').map((n: string) => parseInt(n, 10));
        const [fh, fm] = lunchRaw.hora_fim.split(':').map((n: string) => parseInt(n, 10));
        lunchVal = { inicio: { h: ih, m: im }, fim: { h: fh, m: fm } };
      }

      const isMonthly = viewMode === 'monthly';
      const start = isMonthly
        ? new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 0, 0, 0)
        : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 0, 0, 0);
      const end = isMonthly
        ? new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0, 23, 59, 59)
        : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 23, 59, 59);

      const list = await appointmentsRepo.listForProfessionalInRange(
        uId,
        start.toISOString(),
        end.toISOString(),
        statusFilter === 'todos' ? undefined : statusFilter,
      );
      return {
        activeCaixaId: caixaId,
        lunch: lunchVal,
        agendaBlocks: blocks.blocks as AgendaBlock[],
        appointments: list,
      };
    },
  });
  useEffect(() => {
    const d = apptQuery.data;
    if (!d) return;
    setActiveCaixaId(d.activeCaixaId);
    setLunch(d.lunch);
    setAgendaBlocks(d.agendaBlocks);
    setAppointments(d.appointments);
  }, [apptQuery.data]);
  useEffect(() => { setLoading(apptQuery.isLoading); }, [apptQuery.isLoading]);
  useEffect(() => {
    setError(apptQuery.error ? ((apptQuery.error as Error)?.message ?? tr('agenda.loadError')) : null);
  }, [apptQuery.error, tr]);
  const loadAppointments = useCallback(async () => { await apptQuery.refetch(); }, [apptQuery]);

  // Fecha menu de filtro ao clicar fora
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // ====== Status / pagamento ======================================
  const startStatusChange = async (appt: AppointmentModel, newStatus: AppointmentStatus | 'pagar') => {
    if (!userId) return;

    // Só permite concluir atendimentos de HOJE (ou anteriores). Bloqueia de
    // amanhã em diante — comparação por DIA, não pela hora.
    if (newStatus === 'concluido') {
      const appt0 = new Date(appt.dataHora);
      appt0.setHours(0, 0, 0, 0);
      const hoje0 = new Date();
      hoje0.setHours(0, 0, 0, 0);
      if (appt0 > hoje0) {
        toast.error(tr('agenda.onlyToday'));
        return;
      }
    }

    const needsPayment =
      (newStatus === 'concluido' && !appt.pago) ||
      newStatus === 'pagar';

    if (needsPayment) {
      if (!clinicaAtivaId) return;
      // verifica caixa aberto
      const caixa = await caixaRepo.current(clinicaAtivaId).catch(() => null);
      setActiveCaixaId(caixa?.id ?? null);
      if (!caixa) {
        setClosedCaixaOpen(true);
        return;
      }
      // busca desconto máximo
      try {
        const { data } = await supabase
          .from('configuracoes_clinica')
          .select('desconto_maximo_percentual')
          .limit(1)
          .maybeSingle();
        setDescontoMaximo(Number(data?.desconto_maximo_percentual ?? 100));
      } catch {
        setDescontoMaximo(100);
      }
      // Sessão de pacote ainda não pago → cobra o VALOR DO PACOTE (uma vez).
      const ctx = appt.pacoteContratadoId ? await loadPackagePayCtx(appt) : null;
      setPkgCtx(ctx && !ctx.alreadyPaid ? ctx : null);
      setPaymentTarget({ appt, newStatus });
      return;
    }

    // sem pagamento: aplica direto
    await applyStatusUpdate(appt, newStatus);
  };

  const applyStatusUpdate = async (
    appt: AppointmentModel,
    newStatus: AppointmentStatus | 'pagar',
    paymentData?: PaymentResult
  ) => {
    if (!userId) return;
    try {
      let comissao: number | undefined;
      if (
        newStatus === 'pagar' ||
        (newStatus === 'concluido' && paymentData)
      ) {
        try {
          const { data: prof } = await supabase
            .from('perfis')
            .select('comissao_agendamentos_percentual')
            .eq('id', appt.profissionalId)
            .single();
          comissao = Number(prof?.comissao_agendamentos_percentual ?? 0);
        } catch {
          comissao = 0;
        }
      }

      await appointmentsRepo.updateStatusOrPayment({
        appointmentId: appt.id,
        newStatus,
        appointmentSnapshot: appt,
        paymentData: paymentData as Record<string, any> | undefined,
        descontoAplicadoPor: userId,
        activeCaixaId,
        comissaoPercentualProfissional: comissao,
      });

      // Notificações
      await sendStatusNotifications(appt, newStatus, paymentData);

      toast.success(tr('common.updated'));
      await loadAppointments();
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message ?? tr('common.updateError'));
    }
  };

  const sendStatusNotifications = async (
    appt: AppointmentModel,
    newStatus: AppointmentStatus | 'pagar',
    paymentData?: PaymentResult
  ) => {
    if (!userId) return;
    const apptDate = new Date(appt.dataHora);
    const dd = String(apptDate.getDate()).padStart(2, '0');
    const mm = String(apptDate.getMonth() + 1).padStart(2, '0');
    const dateStr = `${dd}/${mm}`;
    const hh = String(apptDate.getHours()).padStart(2, '0');
    const mi = String(apptDate.getMinutes()).padStart(2, '0');
    const timeStr = `${hh}:${mi}`;
    const servico = appt.servicoNome ?? 'procedimento';
    const valor = paymentData?.valor_total ?? appt.valorTotal ?? 0;

    let titulo = 'Status de Agendamento';
    let mensagem = `O status do seu agendamento de ${servico} foi atualizado.`;
    let tipo = 'status_change';
    let i18nBase: string | null = null;

    switch (newStatus) {
      case 'concluido':
        titulo = 'Atendimento Finalizado';
        mensagem = `Seu atendimento de ${servico} em ${dateStr} às ${timeStr} foi finalizado.`;
        tipo = 'concluido';
        i18nBase = 'completed';
        break;
      case 'confirmado':
        titulo = 'Agendamento Confirmado';
        mensagem = `Seu agendamento de ${servico} foi confirmado para ${dateStr} às ${timeStr}.`;
        tipo = 'confirmado';
        i18nBase = 'confirmed';
        break;
      case 'cancelado':
        titulo = 'Agendamento Cancelado';
        mensagem = `Seu agendamento de ${servico} para ${dateStr} às ${timeStr} foi cancelado.`;
        tipo = 'cancelamento';
        i18nBase = 'cancelled';
        break;
      case 'no_show':
        titulo = 'No-show Registrado';
        mensagem = `Registramos que você não compareceu ao agendamento de ${servico} em ${dateStr} às ${timeStr}.`;
        tipo = 'no_show';
        i18nBase = 'noshow';
        break;
      case 'pagar':
        titulo = 'Pagamento Lançado';
        mensagem = `Pagamento do atendimento de ${servico} em ${dateStr} às ${timeStr} registrado. Valor: ${currency(valor)}.`;
        tipo = 'pagamento';
        i18nBase = 'payment';
        break;
    }

    try {
      await notificationsRepo.create({
        userId: appt.clienteId,
        clinicaId: appt.clinicaId ?? null,
        titulo,
        mensagem,
        tipo,
        metadata: i18nBase
          ? {
              ...(tipo === 'pagamento' ? { valor } : {}),
              i18n: {
                titleKey: `notif.${i18nBase}.title`,
                msgKey: `notif.${i18nBase}.msg`,
                params: { servico },
                dt: appt.dataHora,
                ...(tipo === 'pagamento' ? { valor } : {}),
              },
            }
          : undefined,
      });
      await notificationsRepo.create({
        userId,
        titulo: 'Alteração Realizada',
        mensagem: `Você alterou o status do agendamento de ${servico} (${
          appt.clienteNome ?? 'cliente'
        }) para ${String(newStatus).toUpperCase()}.`,
        tipo: 'logger',
      });
    } catch (e) {
      console.warn('Falha ao notificar:', e);
    }
  };

  const handlePaymentConfirm = async (result: PaymentResult) => {
    if (!paymentTarget) return;
    const { appt, newStatus } = paymentTarget;
    if (pkgCtx && !pkgCtx.alreadyPaid) {
      try {
        await packagesRepo.registerPayment({
          contratoId: pkgCtx.contract.id,
          caixaId: activeCaixaId,
          formaPagamento: result.forma_pagamento,
          parcelas: result.parcelas,
          valor: result.valor_total,
        });
        if (newStatus === 'concluido') await appointmentsRepo.updateStatus(appt.id, 'concluido');
        await sendStatusNotifications(appt, newStatus, result);
        toast.success(tr('agenda.pkgPaid'));
        await loadAppointments();
      } catch (e: any) {
        toast.error(e?.message ?? tr('agenda.pkgPayError'));
      }
      setPaymentTarget(null);
      setPkgCtx(null);
      return;
    }
    await applyStatusUpdate(appt, newStatus, result);
    setPaymentTarget(null);
    setPkgCtx(null);
  };

  const handleMarkUnpaid = async () => {
    if (!unpaidTarget) return;
    try {
      await appointmentsRepo.markAsUnpaid(unpaidTarget.id);
      toast.success(tr('agenda.markedUnpaid'));
      setUnpaidTarget(null);
      await loadAppointments();
    } catch (e: any) {
      toast.error(e?.message ?? tr('common.updateError'));
    }
  };

  // ====== Navegação / helpers de calendário ======================
  const changeMonth = (offset: number) => {
    const newDate = new Date(selectedDate);
    newDate.setMonth(newDate.getMonth() + offset);
    setSelectedDate(newDate);
  };

  const isDayUnavailable = (day: Date) => {
    const dow = day.getDay();
    const isClosed = clinicAvailableDays.size > 0 && !clinicAvailableDays.has(dow);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const isBlocked = blockedDays.has(key);
    return { isClosed, isBlocked, isUnavailable: isClosed || isBlocked };
  };

  // Auto-scroll do day-selector
  const daySelectorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!daySelectorRef.current) return;
    const itemWidth = 68; // ~60 width + gap
    const containerWidth = daySelectorRef.current.clientWidth;
    const target = (selectedDate.getDate() - 1) * itemWidth - containerWidth / 2 + itemWidth / 2;
    daySelectorRef.current.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate()]);

  const daysInMonth = useMemo(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0).getDate(),
    [selectedDate.getFullYear(), selectedDate.getMonth()]
  );

  const calendarCells = useMemo(() => {
    const firstDow = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1).getDay();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), d));
    }
    return cells;
  }, [selectedDate.getFullYear(), selectedDate.getMonth(), daysInMonth]);

  const monthlyGrouped = useMemo(() => groupByDay(appointments), [appointments]);

  // ====== Renderers =============================================
  const currentStatusOption =
    STATUS_OPTIONS.find((o) => o.value === statusFilter) ?? STATUS_OPTIONS[0];

  // Rótulos curtos dos dias da semana, localizados (0 = domingo).
  const weekdayShortLabels = useMemo(
    () => Array.from({ length: 7 }, (_, i) => new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' })),
    [lang],
  );

  return (
    <div>
      <PageHeader
        title={tr('nav.agenda')}
        subtitle={selectedDate.toLocaleDateString(lang, {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })}
      />

      {/* Header: month nav + view toggle */}
      <Card className="mb-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-2 md:flex-1">
            <button
              onClick={() => changeMonth(-1)}
              className="rounded-full p-2 text-primary hover:bg-bg"
              aria-label={tr('agenda.prevMonth')}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <p className="font-display text-xl font-bold text-primary capitalize">
              {selectedDate.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}
            </p>
            <button
              onClick={() => changeMonth(1)}
              className="rounded-full p-2 text-primary hover:bg-bg"
              aria-label={tr('agenda.nextMonth')}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-1 items-center justify-between gap-2">
            {/* Status filter */}
            <div ref={filterMenuRef} className="relative">
              <button
                onClick={() => setFilterMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg border border-divider bg-white px-3 py-2 text-xs font-semibold text-primary shadow-card hover:bg-bg"
              >
                <Filter className="h-3.5 w-3.5" />
                <span className={cn('inline-block h-2 w-2 rounded-full', currentStatusOption.dot)} />
                {tr(currentStatusOption.labelKey)}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {filterMenuOpen && (
                <div className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-divider bg-white py-1 shadow-elev">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setStatusFilter(opt.value);
                        setFilterMenuOpen(false);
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

            {/* View mode toggle */}
            <div className="inline-flex rounded-lg border border-divider bg-white p-1">
              <button
                onClick={() => setViewMode('list')}
                className={cn(
                  'rounded-md px-2 py-1.5 text-primary',
                  viewMode === 'list' ? 'bg-primary text-white' : 'opacity-50 hover:opacity-100'
                )}
                title={tr('agenda.viewList')}
              >
                <ListIcon className="h-4 w-4" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={cn(
                  'rounded-md px-2 py-1.5 text-primary',
                  viewMode === 'grid' ? 'bg-primary text-white' : 'opacity-50 hover:opacity-100'
                )}
                title={tr('agenda.viewGrid')}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                onClick={() => setViewMode('monthly')}
                className={cn(
                  'rounded-md px-2 py-1.5 text-primary',
                  viewMode === 'monthly' ? 'bg-primary text-white' : 'opacity-50 hover:opacity-100'
                )}
                title={tr('agenda.viewMonth')}
              >
                <CalendarRange className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Day selector (apenas em list/grid) */}
        {viewMode !== 'monthly' && (
          <div className="mt-4">
            <div
              ref={daySelectorRef}
              className="flex gap-2 overflow-x-auto pb-2"
              style={{ scrollbarWidth: 'thin' }}
            >
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), i + 1);
                const isSel =
                  day.getDate() === selectedDate.getDate() &&
                  day.getMonth() === selectedDate.getMonth();
                const { isUnavailable } = isDayUnavailable(day);
                return (
                  <button
                    key={i}
                    onClick={() => setSelectedDate(day)}
                    className={cn(
                      'flex h-[68px] w-[60px] flex-shrink-0 flex-col items-center justify-center rounded-2xl border transition',
                      isSel
                        ? isUnavailable
                          ? 'border-status-error bg-status-error text-white'
                          : 'border-accent bg-primary text-white shadow-card'
                        : isUnavailable
                          ? 'border-status-error/30 bg-status-error-light text-status-error'
                          : 'border-divider bg-white text-primary hover:bg-bg'
                    )}
                  >
                    <span className="text-[10px] font-semibold uppercase">
                      {day.toLocaleDateString(lang, { weekday: 'short' }).slice(0, 3)}
                    </span>
                    <span className="text-lg font-bold">{day.getDate()}</span>
                    {isUnavailable && !isSel && <Lock className="h-2.5 w-2.5" />}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setIsCalendarExpanded((v) => !v)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              {isCalendarExpanded ? <ChevronDown className="h-4 w-4" /> : <CalendarDays className="h-4 w-4" />}
              {isCalendarExpanded ? tr('agenda.closeCalendar') : tr('agenda.openCalendar')}
            </button>

            {isCalendarExpanded && (
              <div className="mt-3 grid grid-cols-7 gap-1">
                {weekdayShortLabels.map((d, di) => (
                  <p key={di} className="text-center text-[10px] font-bold uppercase text-ink-muted">
                    {d}
                  </p>
                ))}
                {calendarCells.map((d, i) => {
                  if (!d) return <div key={i} />;
                  const isSel =
                    d.getDate() === selectedDate.getDate() &&
                    d.getMonth() === selectedDate.getMonth();
                  const { isUnavailable } = isDayUnavailable(d);
                  return (
                    <button
                      key={i}
                      onClick={() => {
                        setSelectedDate(d);
                        setIsCalendarExpanded(false);
                      }}
                      className={cn(
                        'flex aspect-square items-center justify-center rounded-full text-sm transition',
                        isSel
                          ? isUnavailable
                            ? 'bg-status-error font-bold text-white'
                            : 'bg-primary font-bold text-white'
                          : isUnavailable
                            ? 'bg-status-error-light text-status-error'
                            : 'text-ink hover:bg-bg'
                      )}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Content */}
      {loading ? (
        <Card>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex animate-pulse items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-divider/60" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-divider/60" />
                  <div className="h-3 w-1/2 rounded bg-divider/40" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : error ? (
        <EmptyState
          icon={<XCircle className="h-10 w-10 text-status-error" />}
          title={tr('common.errorLoading')}
          description={error}
          action={
            <button onClick={loadAppointments} className="text-sm font-bold text-primary underline">
              {tr('common.tryAgain')}
            </button>
          }
        />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-10 w-10" />}
          title={
            viewMode === 'monthly'
              ? tr('agenda.emptyMonth')
              : tr('agenda.emptyDay')
          }
        />
      ) : viewMode === 'monthly' ? (
        <MonthlyView
          grouped={monthlyGrouped}
          onAction={(action, appt) => handleAction(action, appt)}
          activeCaixaId={activeCaixaId}
        />
      ) : viewMode === 'grid' ? (
        <GridView
          appointments={appointments}
          lunch={lunch}
          blocks={agendaBlocks}
          onAction={(action, appt) => handleAction(action, appt)}
          activeCaixaId={activeCaixaId}
        />
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-divider">
            {appointments.map((a) => (
              <li key={a.id} className="px-4 py-3 md:px-6">
                <AppointmentRow
                  appt={a}
                  onAction={(action) => handleAction(action, a)}
                  activeCaixaId={activeCaixaId}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Dialogs */}
      {reciboAppt && reciboAppt.valorTotal != null && (
        <ReciboPrint
          clienteNome={reciboAppt.clienteNome ?? tr('common.cliente')}
          servicoNome={reciboAppt.servicoNome ?? tr('common.atendimento')}
          valor={reciboAppt.valorTotal ?? 0}
          formaPagamento={reciboAppt.formaPagamento}
          data={reciboAppt.dataPagamento ?? reciboAppt.dataHora}
          profissionalNome={reciboAppt.profissionalNome}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          endereco={endereco}
          cidade={cidade}
          uf={uf}
        />
      )}
      {paymentTarget && (
        <PaymentDialog
          open
          appointment={paymentTarget.appt}
          descontoMaximoPercentual={descontoMaximo}
          valorOverride={pkgCtx?.amount}
          onClose={() => { setPaymentTarget(null); setPkgCtx(null); }}
          onConfirm={handlePaymentConfirm}
        />
      )}
      {rescheduleTarget && (
        <AdminRescheduleSheet
          appointment={rescheduleTarget}
          actorId={userId}
          onClose={() => setRescheduleTarget(null)}
          onRescheduled={loadAppointments}
        />
      )}
      <SwitchProfessionalDialog
        open={!!switchTarget}
        appointment={switchTarget}
        onClose={() => setSwitchTarget(null)}
        onSwitched={loadAppointments}
      />
      <ConfirmDialog
        open={!!unpaidTarget}
        title={tr('agenda.confirmChange')}
        message={tr('agenda.unpaidConfirmMsg')}
        confirmLabel={tr('common.confirmar')}
        variant="danger"
        onConfirm={handleMarkUnpaid}
        onCancel={() => setUnpaidTarget(null)}
      />
      <Modal
        open={closedCaixaOpen}
        onClose={() => setClosedCaixaOpen(false)}
        title={tr('agenda.caixaClosedTitle')}
        icon={<Lock className="h-5 w-5" />}
        size="sm"
        footer={
          <div className="flex justify-end">
            <button
              onClick={() => setClosedCaixaOpen(false)}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white"
            >
              {tr('common.fechar')}
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed">
          {tr('agenda.caixaClosedBody')}
        </p>
      </Modal>
      {statusSubMenu && (
        <Modal
          open
          onClose={() => setStatusSubMenu(null)}
          title={tr('agenda.changeStatus')}
          size="sm"
        >
          <ul className="divide-y divide-divider">
            {STATUS_OPCOES.filter((o) => o.value !== statusSubMenu.status).map((o) => {
              const Icon = o.icon;
              return (
                <li key={o.value}>
                  <button
                    onClick={() => {
                      const a = statusSubMenu;
                      setStatusSubMenu(null);
                      startStatusChange(a, o.value);
                    }}
                    className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm hover:bg-bg"
                  >
                    <Icon className={cn('h-4 w-4', o.color)} /> {tr(o.labelKey)}
                  </button>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
    </div>
  );

  function handleAction(action: ActionId, appt: AppointmentModel) {
    switch (action) {
      case 'concluido':
      case 'confirmado':
      case 'cancelado':
      case 'no_show':
      case 'pagar':
      case 'pendente':
        startStatusChange(appt, action);
        break;
      case 'alterar':
        setRescheduleTarget(appt);
        break;
      case 'trocar_profissional':
        setSwitchTarget(appt);
        break;
      case 'nao_pago':
        setUnpaidTarget(appt);
        break;
      case 'alterar_status_concluido':
        setStatusSubMenu(appt);
        break;
      case 'ver_cliente': {
        const target =
          userTipo === 'admin' || userTipo === 'administrador' ? '/admin/clientes' : '/profissional/clientes';
        navigate(`${target}/${appt.clienteId}`);
        break;
      }
      case 'nova_ficha':
      case 'coletar_termo':
      case 'nova_foto': {
        const target =
          userTipo === 'admin' || userTipo === 'administrador' ? '/admin/clientes' : '/profissional/clientes';
        const tab = action === 'nova_ficha' ? 'prontuario' : action === 'coletar_termo' ? 'termos' : 'fotos';
        navigate(`${target}/${appt.clienteId}?tab=${tab}&novo=1&ag=${appt.id}`);
        break;
      }
      case 'imprimir_recibo':
        setReciboAppt(appt);
        break;
      case 'nfse':
        handleNfse(appt);
        break;
    }
  }

  async function handleNfse(appt: AppointmentModel) {
    if (!clinicaAtivaId) return;
    try {
      const notas = await nfseRepo.listByAppointment(appt.id);
      const emitida = notas.find((n) => n.status === 'emitida' && n.urlPdf);
      if (emitida?.urlPdf) {
        window.open(emitida.urlPdf, '_blank');
        return;
      }
      if (notas.some((n) => n.status !== 'emitida')) {
        toast(tr('agenda.nfseRequested'));
        return;
      }
      await nfseRepo.emitir({
        clinicaId: clinicaAtivaId,
        agendamentoId: appt.id,
        clienteId: appt.clienteId,
        descricao: appt.servicoNome ?? 'Atendimento',
        valor: appt.valorTotal ?? 0,
        criadoPor: userId,
      });
      toast.success(tr('agenda.nfseRegistered'));
    } catch (e: any) {
      toast.error(e?.message ?? tr('agenda.nfseError'));
    }
  }
}
