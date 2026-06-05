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
  MonthlyView,
  groupByDay,
  MESES,
  DIAS_LONG,
  DIAS_SHORT,
  type ActionId,
  type AgendaBlock,
  type LunchTime,
} from '@/components/agenda/AgendaViews';
import { cn } from '@/lib/cn';

type ViewMode = 'list' | 'grid' | 'monthly';
type StatusFilter = 'todos' | AppointmentStatus;

const STATUS_OPTIONS: { value: StatusFilter; label: string; dot: string }[] = [
  { value: 'todos', label: 'Todos', dot: 'bg-primary' },
  { value: 'confirmado', label: 'Confirmado', dot: 'bg-status-success' },
  { value: 'pendente', label: 'Pendente', dot: 'bg-status-warning' },
  { value: 'concluido', label: 'Concluído', dot: 'bg-status-info' },
  { value: 'cancelado', label: 'Cancelado', dot: 'bg-status-error' },
  { value: 'no_show', label: 'No-show', dot: 'bg-status-warning' },
];

/** Opções do submenu "Alterar status" (todas as transições possíveis). */
const STATUS_OPCOES: {
  value: AppointmentStatus;
  label: string;
  icon: typeof CheckCircle;
  color: string;
}[] = [
  { value: 'confirmado', label: 'Confirmar', icon: CheckCircle, color: 'text-status-info' },
  { value: 'concluido', label: 'Concluir', icon: CheckCircle, color: 'text-primary' },
  { value: 'pendente', label: 'Voltar para Pendente', icon: Clock, color: 'text-accent' },
  { value: 'no_show', label: 'No-show (Não compareceu)', icon: UserX, color: 'text-status-warning' },
  { value: 'cancelado', label: 'Cancelar Agendamento', icon: XCircle, color: 'text-status-error' },
];

/** Pseudo-id usado pelo seletor de profissional pra representar "todos". */
const ALL_PROFS = '__all__';
const EMPTY_PROFS: ProfessionalModel[] = [];

export default function AdminAgendamentosPage() {
  const navigate = useNavigate();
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
  const [viewMode, setViewMode] = useState<ViewMode>('list');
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

  // Visualização "Todos" desabilita grid (só funciona em lista/mensal)
  const showProfessionalCol = selectedProfId === ALL_PROFS;
  useEffect(() => {
    if (showProfessionalCol && viewMode === 'grid') setViewMode('list');
  }, [showProfessionalCol, viewMode]);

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
  const apptQuery = useQuery({
    queryKey: ['admin', 'agenda', clinicaAtivaId, selectedProfId, dayKey, viewMode, statusFilter],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      let caixaId: string | null = null;
      try { const caixa = await caixaRepo.current(cId); caixaId = caixa?.id ?? null; } catch { /* opcional */ }

      let lunchVal: LunchTime | null = null;
      let agendaBlocksVal: AgendaBlock[] = [];
      if (selectedProfId !== ALL_PROFS) {
        const blocks = await professionalsRepo.getProfessionalBlocksAndLunch(cId, selectedProfId, selectedDate);
        const lunchRaw = blocks.lunch as any;
        if (lunchRaw?.hora_inicio && lunchRaw?.hora_fim) {
          const [ih, im] = lunchRaw.hora_inicio.split(':').map((n: string) => parseInt(n, 10));
          const [fh, fm] = lunchRaw.hora_fim.split(':').map((n: string) => parseInt(n, 10));
          lunchVal = { inicio: { h: ih, m: im }, fim: { h: fh, m: fm } };
        }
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
      return { activeCaixaId: caixaId, lunch: lunchVal, agendaBlocks: agendaBlocksVal, appointments: list };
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
    setError(apptQuery.error ? ((apptQuery.error as Error)?.message ?? 'Erro ao carregar agendamentos.') : null);
  }, [apptQuery.error]);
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
        toast.error('Só é possível finalizar atendimentos do dia. Aguarde a data do agendamento.');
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
      toast.success('Atualizado com sucesso.');
      await loadAppointments();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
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
    switch (newStatus) {
      case 'concluido':
        titulo = 'Atendimento Finalizado';
        mensagem = `Seu atendimento de ${servico} em ${dateStr} às ${timeStr} foi finalizado.`;
        tipo = 'concluido';
        break;
      case 'confirmado':
        titulo = 'Agendamento Confirmado';
        mensagem = `Seu agendamento de ${servico} foi confirmado para ${dateStr} às ${timeStr}.`;
        tipo = 'confirmado';
        break;
      case 'cancelado':
        titulo = 'Agendamento Cancelado';
        mensagem = `Seu agendamento de ${servico} para ${dateStr} às ${timeStr} foi cancelado.`;
        tipo = 'cancelamento';
        break;
      case 'no_show':
        titulo = 'No-show Registrado';
        mensagem = `Registramos sua ausência em ${servico} em ${dateStr} às ${timeStr}.`;
        tipo = 'no_show';
        break;
      case 'pagar':
        titulo = 'Pagamento Lançado';
        mensagem = `Pagamento do atendimento de ${servico} em ${dateStr} às ${timeStr} registrado.`;
        tipo = 'pagamento';
        break;
    }
    try {
      await notificationsRepo.create({ userId: appt.clienteId, titulo, mensagem, tipo });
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
        toast.success('Pagamento do pacote lançado.');
        await loadAppointments();
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao lançar pagamento do pacote.');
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
      toast.success('Agendamento marcado como NÃO PAGO.');
      setUnpaidTarget(null);
      await loadAppointments();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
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
        toast('NFS-e já solicitada — aguardando processamento do provedor.');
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
      toast.success('NFS-e registrada. Processamento pendente do provedor.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro na NFS-e.');
    }
  }

  return (
    <div className="min-w-0">
      <PageHeader
        title="Agendamentos"
        subtitle="Todos os atendimentos da clínica"
        actions={
          <>
            {/* Mobile: só ícone */}
            <Button
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/admin/agendamentos/novo')}
              className="sm:hidden"
              aria-label="Novo agendamento"
            >
              <span className="sr-only">Novo agendamento</span>
            </Button>
            {/* Desktop: texto + ícone */}
            <Button
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/admin/agendamentos/novo')}
              className="hidden sm:inline-flex"
            >
              Novo agendamento
            </Button>
          </>
        }
      />

      {/* Seletor de profissional */}
      <Card className="mb-3 !p-2 md:!p-3">
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
          <ProfessionalPill
            label="Todos"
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
            <button onClick={() => changeMonth(-1)} className="rounded-full p-2 text-primary hover:bg-bg">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <p className="truncate font-display text-lg font-bold text-primary md:text-xl">
              {MESES[selectedDate.getMonth()]} {selectedDate.getFullYear()}
            </p>
            <button onClick={() => changeMonth(1)} className="rounded-full p-2 text-primary hover:bg-bg">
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
                {currentStatusOption.label}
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
                      {opt.label}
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
                title="Lista"
              >
                <ListIcon className="h-4 w-4" />
              </button>
              {/* Grid: só faz sentido com um profissional selecionado */}
              {!showProfessionalCol && (
                <button
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-primary',
                    viewMode === 'grid' ? 'bg-primary text-white' : 'opacity-50 hover:opacity-100'
                  )}
                  title="Grid horário"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={() => setViewMode('monthly')}
                className={cn(
                  'rounded-md px-2 py-1.5 text-primary',
                  viewMode === 'monthly' ? 'bg-primary text-white' : 'opacity-50 hover:opacity-100'
                )}
                title="Mês inteiro"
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
                      {DIAS_SHORT[day.getDay()].slice(0, 3)}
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
              {isCalendarExpanded ? 'Fechar Calendário' : 'Abrir Calendário'}
            </button>

            {isCalendarExpanded && (
              <div className="mt-3 grid grid-cols-7 gap-1">
                {DIAS_SHORT.map((d) => (
                  <p key={d} className="text-center text-[10px] font-bold uppercase text-ink-muted">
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

      <p className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-primary md:text-base">
        {DIAS_LONG[selectedDate.getDay()]},{' '}
        {String(selectedDate.getDate()).padStart(2, '0')} de {MESES[selectedDate.getMonth()]} de{' '}
        {selectedDate.getFullYear()}
      </p>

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
          title="Erro ao carregar"
          description={error}
          action={
            <button onClick={loadAppointments} className="text-sm font-bold text-primary underline">
              Tentar novamente
            </button>
          }
        />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-10 w-10" />}
          title={
            viewMode === 'monthly'
              ? 'Nenhum agendamento neste mês.'
              : 'Nenhum agendamento para este dia.'
          }
        />
      ) : viewMode === 'monthly' ? (
        <MonthlyView
          grouped={monthlyGrouped}
          onAction={(action, appt) => handleAction(action, appt)}
          activeCaixaId={activeCaixaId}
          showProfessional={showProfessionalCol}
        />
      ) : viewMode === 'grid' && !showProfessionalCol ? (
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
          clienteNome={reciboAppt.clienteNome ?? 'Cliente'}
          servicoNome={reciboAppt.servicoNome ?? 'Atendimento'}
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
        title="Confirmar Alteração"
        message="Deseja marcar este agendamento como NÃO PAGO? Isso removerá o registro financeiro e notificará os administradores."
        confirmLabel="Confirmar"
        variant="danger"
        onConfirm={handleMarkUnpaid}
        onCancel={() => setUnpaidTarget(null)}
      />
      <Modal
        open={closedCaixaOpen}
        onClose={() => setClosedCaixaOpen(false)}
        title="Caixa Fechado"
        icon={<Lock className="h-5 w-5" />}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="text"
              onClick={() => setClosedCaixaOpen(false)}
              className="text-accent hover:bg-accent/10"
            >
              Fechar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setClosedCaixaOpen(false);
                navigate('/admin/caixa');
              }}
            >
              Abrir Caixa
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed">
          O caixa está fechado no momento. Abra o caixa para registrar pagamentos.
        </p>
      </Modal>
      {statusSubMenu && (
        <Modal open onClose={() => setStatusSubMenu(null)} title="Alterar status" size="sm">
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
                    <Icon className={cn('h-4 w-4', o.color)} /> {o.label}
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
