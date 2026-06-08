import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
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
  Plus,
  Users as UsersIcon,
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
import { currency } from '@/utils/format';
import type {
  AppointmentModel,
  AppointmentStatus,
  ProfessionalModel,
} from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/Button';
import { PaymentDialog, type PaymentResult } from '@/components/dialogs/PaymentDialog';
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
  MultiProfGridView,
  MonthlyView,
  groupByDay,
  type ActionId,
  type AgendaBlock,
  type LunchTime,
} from '@/components/agenda/AgendaViews';
import { cn } from '@/lib/cn';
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

/** Pseudo-id usado pelo seletor de profissional pra representar "todos". */
const ALL_PROFS = '__all__';
const EMPTY_PROFS: ProfessionalModel[] = [];

export default function AdminAgendamentosPage() {
  const navigate = useNavigate();
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { userId, clinicaAtivaId } = useAuth();
  const { nomeComercial, logoUrl, endereco, cidade, uf } = useAppConfig();
  const [reciboAppt, setReciboAppt] = useState<AppointmentModel | null>(null);

  // Imprime o recibo assim que o portal monta, depois limpa o estado.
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
  const [lunchByProf, setLunchByProf] = useState<Record<string, LunchTime | null>>({});
  const [blocksByProf, setBlocksByProf] = useState<Record<string, AgendaBlock[]>>({});
  const [clinicOpenHour, setClinicOpenHour] = useState<number | null>(null);
  const [clinicCloseHour, setClinicCloseHour] = useState<number | null>(null);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement>(null);

  // Profissionais
  const [selectedProfId, setSelectedProfId] = useState<string>(ALL_PROFS);

  // Dialogs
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

  // ====== Carregar profissionais =================================
  const { data: professionals = EMPTY_PROFS } = useQuery({
    queryKey: ['admin', 'agenda-profs', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => professionalsRepo.list(clinicaAtivaId as string),
  });

  // "Todos os profissionais" agora tem grid próprio (multi-profissional em
  // colunas). showProfessionalCol controla a exibição do nome do prof na lista.
  const showProfessionalCol = selectedProfId === ALL_PROFS;

  // ====== Disponibilidade (dias fechados da clínica + bloqueios do prof) =====
  // No modo "Todos" mostramos só os dias fechados da clínica (sem bloqueios
  // de profissionais, pois cada um tem os seus). Com um profissional selecionado
  // mostramos clínica + bloqueios daquele profissional no mês.
  const availQuery = useQuery({
    queryKey: ['admin', 'agenda-avail', clinicaAtivaId, selectedProfId, selectedDate.getFullYear(), selectedDate.getMonth()],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const days = await professionalsRepo.getClinicAvailabilityDays(cId);
      if (selectedProfId === ALL_PROFS) return { days, blockedDays: new Set<string>() };
      const blocks = await professionalsRepo.getMonthlyBlocks(
        cId,
        selectedProfId,
        selectedDate.getFullYear(),
        selectedDate.getMonth() + 1,
      );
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

  // ====== Carregar agendamentos =================================
  const dayKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}-${selectedDate.getDate()}`;
  // No grid multi-profissional precisamos do almoço/bloqueios de TODOS — a key
  // inclui os ids dos profissionais pra refetch quando a lista carrega/muda.
  const profIdsKey = professionals.map((p) => p.id).join(',');
  const multiProfGrid = viewMode === 'grid' && selectedProfId === ALL_PROFS;
  const apptQuery = useQuery({
    queryKey: ['admin', 'agenda', clinicaAtivaId, selectedProfId, dayKey, viewMode, statusFilter, multiProfGrid ? profIdsKey : ''],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      let caixaId: string | null = null;
      try { const caixa = await caixaRepo.current(cId); caixaId = caixa?.id ?? null; } catch { /* opcional */ }

      const parseLunch = (lunchRaw: any): LunchTime | null => {
        if (!lunchRaw?.hora_inicio || !lunchRaw?.hora_fim) return null;
        const [ih, im] = lunchRaw.hora_inicio.split(':').map((n: string) => parseInt(n, 10));
        const [fh, fm] = lunchRaw.hora_fim.split(':').map((n: string) => parseInt(n, 10));
        return { inicio: { h: ih, m: im }, fim: { h: fh, m: fm } };
      };

      let lunchVal: LunchTime | null = null;
      let agendaBlocksVal: AgendaBlock[] = [];
      const lunchByProfVal: Record<string, LunchTime | null> = {};
      const blocksByProfVal: Record<string, AgendaBlock[]> = {};
      let openHourVal: number | null = null;
      let closeHourVal: number | null = null;

      if (multiProfGrid) {
        // Horário de funcionamento da clínica no dia da semana selecionado.
        try {
          const hours = await professionalsRepo.getClinicHours(cId);
          const row = hours[selectedDate.getDay()];
          if (row && !row.fechado && row.hora_inicio && row.hora_fim) {
            openHourVal = parseInt(String(row.hora_inicio).slice(0, 2), 10);
            const [fh, fm] = String(row.hora_fim).split(':').map((n: string) => parseInt(n, 10));
            closeHourVal = fh + (fm > 0 ? 1 : 0);
          }
        } catch { /* usa faixa padrão */ }

        // Almoço + bloqueios do dia para todos os profissionais (em paralelo).
        const entries = await Promise.all(
          professionals.map(async (p) => {
            const b = await professionalsRepo.getProfessionalBlocksAndLunch(cId, p.id, selectedDate);
            return [p.id, parseLunch(b.lunch as any), b.blocks as AgendaBlock[]] as const;
          })
        );
        for (const [id, lunch, blocks] of entries) {
          lunchByProfVal[id] = lunch;
          blocksByProfVal[id] = blocks;
        }
      } else if (selectedProfId !== ALL_PROFS) {
        const blocks = await professionalsRepo.getProfessionalBlocksAndLunch(cId, selectedProfId, selectedDate);
        lunchVal = parseLunch(blocks.lunch as any);
        agendaBlocksVal = blocks.blocks as AgendaBlock[];
      }

      const isMonthly = viewMode === 'monthly';
      const start = isMonthly
        ? new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 0, 0, 0)
        : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 0, 0, 0);
      const end = isMonthly
        ? new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0, 23, 59, 59)
        : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 23, 59, 59);

      const list = await appointmentsRepo.listAll({
        clinicaId: cId,
        profissionalId: selectedProfId === ALL_PROFS ? undefined : selectedProfId,
        status: statusFilter === 'todos' ? undefined : statusFilter,
        fromIso: start.toISOString(),
        toIso: end.toISOString(),
      });
      list.sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime());
      return {
        activeCaixaId: caixaId,
        lunch: lunchVal,
        agendaBlocks: agendaBlocksVal,
        lunchByProf: lunchByProfVal,
        blocksByProf: blocksByProfVal,
        openHour: openHourVal,
        closeHour: closeHourVal,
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
    setLunchByProf(d.lunchByProf);
    setBlocksByProf(d.blocksByProf);
    setClinicOpenHour(d.openHour);
    setClinicCloseHour(d.closeHour);
    setAppointments(d.appointments);
  }, [apptQuery.data]);
  useEffect(() => { setLoading(apptQuery.isLoading); }, [apptQuery.isLoading]);
  useEffect(() => {
    setError(apptQuery.error ? ((apptQuery.error as Error)?.message ?? tr('agenda.loadError')) : null);
  }, [apptQuery.error, tr]);
  const loadAppointments = useCallback(async () => { await apptQuery.refetch(); }, [apptQuery]);

  // Click fora fecha menu de filtro
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // ====== Status / pagamento =====================================
  const startStatusChange = async (
    appt: AppointmentModel,
    newStatus: AppointmentStatus | 'pagar'
  ) => {
    if (!userId) return;
    if (newStatus === 'concluido') {
      // Pode concluir se o agendamento é de HOJE (ou de dias anteriores).
      // Só bloqueia de amanhã em diante — comparamos por DIA, não pela hora,
      // então um atendimento marcado para mais tarde hoje já pode ser concluído.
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
      (newStatus === 'concluido' && !appt.pago) || newStatus === 'pagar';
    if (needsPayment) {
      if (!clinicaAtivaId) return;
      const caixa = await caixaRepo.current(clinicaAtivaId).catch(() => null);
      setActiveCaixaId(caixa?.id ?? null);
      if (!caixa) {
        setClosedCaixaOpen(true);
        return;
      }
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
      if (newStatus === 'pagar' || (newStatus === 'concluido' && paymentData)) {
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
      await sendNotifications(appt, newStatus, paymentData);
      toast.success(tr('common.updated'));
      await loadAppointments();
    } catch (e: any) {
      toast.error(e?.message ?? tr('common.updateError'));
    }
  };

  const sendNotifications = async (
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
        mensagem = `Registramos sua ausência em ${servico} em ${dateStr} às ${timeStr}.`;
        tipo = 'no_show';
        i18nBase = 'noshow';
        break;
      case 'pagar':
        titulo = 'Pagamento Lançado';
        mensagem = `Pagamento do atendimento de ${servico} em ${dateStr} às ${timeStr} registrado${
          paymentData?.valor_total != null ? `. Valor: ${currency(paymentData.valor_total)}` : ''
        }.`;
        tipo = 'pagamento';
        i18nBase = 'payment';
        break;
    }
    const valorPago = newStatus === 'pagar' ? paymentData?.valor_total : undefined;
    try {
      await notificationsRepo.create({
        userId: appt.clienteId,
        clinicaId: appt.clinicaId ?? null,
        titulo,
        mensagem,
        tipo,
        metadata: i18nBase
          ? {
              ...(valorPago != null ? { valor: valorPago } : {}),
              i18n: {
                titleKey: `notif.${i18nBase}.title`,
                msgKey:
                  i18nBase === 'payment' && valorPago == null
                    ? 'notif.payment.msgNoValue'
                    : `notif.${i18nBase}.msg`,
                params: { servico },
                dt: appt.dataHora,
                ...(valorPago != null ? { valor: valorPago } : {}),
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
    // Pagamento de pacote: registra no contrato (uma entrada no caixa; todas as
    // sessões herdam "pago"). A sessão em si não lança valor 0.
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
        await sendNotifications(appt, newStatus, result);
        toast.success(tr('agenda.pkgPaid'));
        await loadAppointments();
      } catch (e: any) {
        toast.error(e?.message ?? tr('agenda.pkgPayError'));
      }
    } else {
      await applyStatusUpdate(appt, newStatus, result);
    }
    setPaymentTarget(null);
    setPkgCtx(null);
  };

  const handleMarkUnpaid = async () => {
    if (!unpaidTarget) return;
    try {
      await appointmentsRepo.markAsUnpaid(unpaidTarget.id);
      // Notifica admins + cliente (parity com Flutter admin)
      try {
        await notificationsRepo.create({
          userId: unpaidTarget.clienteId,
          titulo: 'Pagamento Estornado',
          mensagem: 'Um pagamento do seu atendimento foi estornado pelo administrador.',
          tipo: 'status_change',
        });
        if (clinicaAtivaId) await notificationsRepo.notifyClinicAdmins(clinicaAtivaId, {
          titulo: 'Pagamento marcado como NÃO PAGO',
          mensagem: `${
            unpaidTarget.clienteNome ?? 'Cliente'
          } - ${unpaidTarget.servicoNome ?? 'serviço'}.`,
          tipo: 'caixa',
        });
      } catch (e) {
        console.warn('Falha notificar não pago:', e);
      }
      toast.success(tr('agenda.markedUnpaid'));
      setUnpaidTarget(null);
      await loadAppointments();
    } catch (e: any) {
      toast.error(e?.message ?? tr('common.updateError'));
    }
  };

  // ====== Navegação / calendário =================================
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

  const daySelectorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!daySelectorRef.current) return;
    const itemWidth = 68;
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

  const currentStatusOption =
    STATUS_OPTIONS.find((o) => o.value === statusFilter) ?? STATUS_OPTIONS[0];

  // Rótulos curtos dos dias da semana, localizados (0 = domingo).
  const weekdayShortLabels = useMemo(
    () => Array.from({ length: 7 }, (_, i) => new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' })),
    [lang],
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
      case 'ver_cliente':
        navigate(`/admin/clientes/${appt.clienteId}`);
        break;
      case 'nova_ficha':
        navigate(`/admin/clientes/${appt.clienteId}?tab=prontuario&novo=1&ag=${appt.id}`);
        break;
      case 'coletar_termo':
        navigate(`/admin/clientes/${appt.clienteId}?tab=termos&novo=1&ag=${appt.id}`);
        break;
      case 'nova_foto':
        navigate(`/admin/clientes/${appt.clienteId}?tab=fotos&novo=1&ag=${appt.id}`);
        break;
      case 'imprimir_recibo':
        setReciboAppt(appt);
        break;
      case 'nfse':
        handleNfse(appt);
        break;
    }
  }

  // NFS-e: baixa a nota emitida (se houver) ou registra a emissão (processamento
  // fica pendente da Edge Function do provedor).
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

  return (
    <div className="min-w-0">
      <PageHeader
        title={tr('nav.agendamentos')}
        subtitle={tr('agenda.adminSubtitle')}
        actions={
          <>
            {/* Mobile: só ícone */}
            <Button
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/admin/agendamentos/novo')}
              className="sm:hidden"
              aria-label={tr('prof.novoAgendamento')}
            >
              <span className="sr-only">{tr('prof.novoAgendamento')}</span>
            </Button>
            {/* Desktop: texto + ícone */}
            <Button
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/admin/agendamentos/novo')}
              className="hidden sm:inline-flex"
            >
              {tr('prof.novoAgendamento')}
            </Button>
          </>
        }
      />

      {/* Seletor de profissional */}
      <Card className="mb-3 !p-2 md:!p-3">
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
          <ProfessionalPill
            label={tr('common.todos')}
            avatar={null}
            icon={<UsersIcon className="h-5 w-5" />}
            selected={selectedProfId === ALL_PROFS}
            onClick={() => setSelectedProfId(ALL_PROFS)}
          />
          {professionals.map((p) => (
            <ProfessionalPill
              key={p.id}
              label={p.nomeCompleto.split(' ')[0]}
              avatar={p.avatarUrl ?? null}
              icon={null}
              selected={selectedProfId === p.id}
              onClick={() => setSelectedProfId(p.id)}
            />
          ))}
        </div>
      </Card>

      {/* Header: month nav + view toggle + filters */}
      <Card className="mb-4 !p-3 md:!p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center justify-center gap-1">
            <button onClick={() => changeMonth(-1)} className="rounded-full p-2 text-primary hover:bg-bg" aria-label={tr('agenda.prevMonth')}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <p className="truncate font-display text-lg font-bold text-primary md:text-xl capitalize">
              {selectedDate.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}
            </p>
            <button onClick={() => changeMonth(1)} className="rounded-full p-2 text-primary hover:bg-bg" aria-label={tr('agenda.nextMonth')}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              {/* Grid: 1 profissional → timeline; "Todos" → grid multi-profissional */}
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
                      'flex h-[60px] w-[52px] flex-shrink-0 flex-col items-center justify-center rounded-2xl border transition md:h-[68px] md:w-[60px]',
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
                    <span className="text-base font-bold md:text-lg">{day.getDate()}</span>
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

      {viewMode !== 'monthly' && (
        <p className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-primary md:text-base">
          {selectedDate.toLocaleDateString(lang, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
      )}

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
          showProfessional={showProfessionalCol}
        />
      ) : viewMode === 'grid' && showProfessionalCol ? (
        <MultiProfGridView
          professionals={professionals.map((p) => ({
            id: p.id,
            nome: p.nomeCompleto,
            avatarUrl: p.avatarUrl,
          }))}
          appointments={appointments}
          lunchByProf={lunchByProf}
          blocksByProf={blocksByProf}
          openHour={clinicOpenHour}
          closeHour={clinicCloseHour}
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
                  showProfessional={showProfessionalCol}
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
        message={tr('agenda.unpaidConfirmMsgAdmin')}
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
          <div className="flex justify-end gap-2">
            <Button
              variant="text"
              onClick={() => setClosedCaixaOpen(false)}
              className="text-accent hover:bg-accent/10"
            >
              {tr('common.fechar')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setClosedCaixaOpen(false);
                navigate('/admin/caixa');
              }}
            >
              {tr('agenda.openCash')}
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed">
          {tr('agenda.caixaClosedBodyShort')}
        </p>
      </Modal>
      {statusSubMenu && (
        <Modal open onClose={() => setStatusSubMenu(null)} title={tr('agenda.changeStatus')} size="sm">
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
  icon: React.ReactNode;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-[68px] flex-shrink-0 flex-col items-center gap-1 rounded-2xl border px-2 py-2 transition md:w-[78px]',
        selected
          ? 'border-accent bg-primary text-white shadow-card'
          : 'border-divider bg-white text-primary hover:bg-bg'
      )}
    >
      <div
        className={cn(
          'flex h-10 w-10 items-center justify-center overflow-hidden rounded-full md:h-12 md:w-12',
          selected ? 'bg-white text-primary' : 'bg-bg text-primary'
        )}
      >
        {avatar ? <Avatar src={avatar} name={label} size={48} /> : icon}
      </div>
      <span className="w-full truncate text-center text-[11px] font-bold">{label}</span>
    </button>
  );
}
