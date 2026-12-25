// Dados da agenda (item 7.4): dia, vista, filtro e o que vem do banco. A
// mesma tela serve ao admin (todos os profissionais da clínica) e à
// profissional (só a própria agenda): `escopo` decide o que muda.
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import { caixaRepo } from '@/repositories/caixa';
import { evolucoesRepo } from '@/repositories/evolucoes';
import { evolucaoPendente } from '@/features/evolucao/evolucao';
import { faltasRepo } from '@/repositories/faltas';
import type { AppointmentModel, AppointmentStatus, ProfessionalModel } from '@/types/models';
import { groupByDay, type AgendaBlock, type LunchTime } from '@/components/agenda/AgendaViews';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useT } from '@/i18n';
import { useAuth } from '@/stores/auth';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

export type EscopoAgenda = 'admin' | 'profissional';
export type ViewMode = 'list' | 'grid' | 'monthly';
export type StatusFilter = 'todos' | AppointmentStatus;

/** Pseudo-id do seletor de profissional para "todos". */
export const ALL_PROFS = '__all__';
const EMPTY_PROFS: ProfessionalModel[] = [];
const SEM_DIAS = new Set<number>();
const SEM_BLOQUEIOS = new Set<string>();
const SEM_AGENDAMENTOS: AppointmentModel[] = [];
const SEM_BLOCOS: AgendaBlock[] = [];
const SEM_POR_PROF: Record<string, never> = {};

/** "12:30" e "13:30" do banco viram o intervalo de almoço da grade. */
export function lerAlmoco(raw: { hora_inicio: string; hora_fim: string } | null | undefined): LunchTime | null {
  if (!raw?.hora_inicio || !raw?.hora_fim) return null;
  const [ih, im] = raw.hora_inicio.split(':').map((n) => parseInt(n, 10));
  const [fh, fm] = raw.hora_fim.split(':').map((n) => parseInt(n, 10));
  return { inicio: { h: ih, m: im }, fim: { h: fh, m: fm } };
}

/** Início e fim do período mostrado: o dia, ou o mês inteiro na vista mensal. */
export function periodo(dia: Date, mensal: boolean): { start: Date; end: Date } {
  const y = dia.getFullYear();
  const m = dia.getMonth();
  return mensal
    ? { start: new Date(y, m, 1, 0, 0, 0), end: new Date(y, m + 1, 0, 23, 59, 59) }
    : { start: new Date(y, m, dia.getDate(), 0, 0, 0), end: new Date(y, m, dia.getDate(), 23, 59, 59) };
}

export function useAgenda({
  escopo,
  clinicaId,
  userId,
}: {
  escopo: EscopoAgenda;
  clinicaId: string | null;
  userId: string | null;
}) {
  const tr = useT();
  const ehAdmin = escopo === 'admin';
  // A tela de admin também abre para a equipe com permissão de agenda.
  const veTudo = useAuth((s) => s.isAdmin());
  const chave = ehAdmin ? 'admin' : 'prof';

  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches ? 'grid' : 'list',
  );
  // Admin escolhe o profissional; a profissional vê só a própria agenda.
  const [profEscolhido, setSelectedProfId] = useState<string>(ALL_PROFS);
  const selectedProfId = ehAdmin ? profEscolhido : (userId ?? '');
  const todos = ehAdmin && selectedProfId === ALL_PROFS;
  const habilitado = !!clinicaId && (ehAdmin || !!userId);

  const { data: professionals = EMPTY_PROFS } = useQuery({
    queryKey: ['admin', 'agenda-profs', clinicaId],
    enabled: ehAdmin && !!clinicaId,
    queryFn: () => professionalsRepo.list(clinicaId as string),
  });

  // Dias fechados da clínica + bloqueios de dia inteiro do profissional no mês.
  // Com "todos" só os dias da clínica: cada profissional tem os seus bloqueios.
  const availQuery = useQuery({
    queryKey: [chave, 'agenda-avail', clinicaId, selectedProfId, selectedDate.getFullYear(), selectedDate.getMonth()],
    enabled: habilitado,
    queryFn: async () => {
      const cId = clinicaId as string;
      if (todos) return { days: await professionalsRepo.getClinicAvailabilityDays(cId), blockedDays: new Set<string>() };
      const [days, blocks] = await Promise.all([
        professionalsRepo.getClinicAvailabilityDays(cId),
        professionalsRepo.getMonthlyBlocks(cId, selectedProfId, selectedDate.getFullYear(), selectedDate.getMonth() + 1),
      ]);
      const set = new Set<string>();
      blocks.forEach((b) => { if (b.dia_todo) set.add(b.data); });
      return { days, blockedDays: set };
    },
  });

  // Agendamentos do dia/mês + caixa aberto + almoço e bloqueios do dia.
  const dayKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}-${selectedDate.getDate()}`;
  // Grade com todos os profissionais: almoço e bloqueios de cada um. A chave leva
  // os ids para buscar de novo quando a lista de profissionais chega.
  const profIdsKey = professionals.map((p) => p.id).join(',');
  const multiProfGrid = viewMode === 'grid' && todos;
  const apptQuery = useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: [chave, 'agenda', clinicaId, selectedProfId, dayKey, viewMode, statusFilter, multiProfGrid ? profIdsKey : ''],
    enabled: habilitado,
    queryFn: async () => {
      const cId = clinicaId as string;
      // O caixa é opcional: não impede a agenda de carregar.
      let caixaId: string | null = null;
      try { caixaId = (await caixaRepo.current(cId))?.id ?? null; } catch (e) { /* opcional: segue, mas fica registrado */ captureError(e, { onde: 'agenda.caixaAtual' }); }

      let lunch: LunchTime | null = null;
      let agendaBlocks: AgendaBlock[] = [];
      const lunchByProf: Record<string, LunchTime | null> = {};
      const blocksByProf: Record<string, AgendaBlock[]> = {};
      let openHour: number | null = null;
      let closeHour: number | null = null;

      // Na grade, o horário de funcionamento da clínica no dia da semana
      // escolhido (a grade de todos e a tela cheia vão dele até o fechamento).
      if (viewMode === 'grid') {
        try {
          const row = (await professionalsRepo.getClinicHours(cId))[selectedDate.getDay()];
          if (row && !row.fechado && row.hora_inicio && row.hora_fim) {
            openHour = parseInt(String(row.hora_inicio).slice(0, 2), 10);
            const [fh, fm] = String(row.hora_fim).split(':').map((n) => parseInt(n, 10));
            closeHour = fh + (fm > 0 ? 1 : 0);
          }
        } catch (e) { /* faixa padrão: segue, mas fica registrado */ captureError(e, { onde: 'agenda.horarioClinica' }); }
      }

      if (multiProfGrid) {
        const porProf = await professionalsRepo.getBlocksAndLunchForProfessionals(
          cId,
          professionals.map((p) => p.id),
          selectedDate,
        );
        for (const p of professionals) {
          lunchByProf[p.id] = lerAlmoco(porProf[p.id]?.lunch);
          blocksByProf[p.id] = (porProf[p.id]?.blocks ?? []) as AgendaBlock[];
        }
      } else if (!todos) {
        const b = await professionalsRepo.getProfessionalBlocksAndLunch(cId, selectedProfId, selectedDate);
        lunch = lerAlmoco(b.lunch);
        agendaBlocks = b.blocks as AgendaBlock[];
      }

      const { start, end } = periodo(selectedDate, viewMode === 'monthly');
      const status = statusFilter === 'todos' ? undefined : statusFilter;
      let appointments: AppointmentModel[];
      if (ehAdmin) {
        appointments = await appointmentsRepo.listAll({
          clinicaId: cId,
          profissionalId: todos ? undefined : selectedProfId,
          status,
          fromIso: start.toISOString(),
          toIso: end.toISOString(),
        });
        appointments.sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime());
      } else {
        appointments = await appointmentsRepo.listForProfessionalInRange(
          cId,
          selectedProfId,
          start.toISOString(),
          end.toISOString(),
          status,
        );
      }
      // Concluídos sem evolução ganham o aviso (item 11.3). Falhou: segue sem o aviso.
      // Só dos atendimentos cuja evolução esta pessoa pode ver (P-07): dos outros o
      // banco não devolve nada, e o aviso sairia errado.
      const veEvolucao = (a: { profissionalId: string | null }) => veTudo || a.profissionalId === userId;
      const concluidos = appointments.filter((a) => a.status === 'concluido' && veEvolucao(a)).map((a) => a.id);
      if (concluidos.length) {
        const com = await evolucoesRepo.agendamentosComEvolucao(concluidos).catch(() => null);
        if (com) appointments = appointments.map((a) => ({ ...a, evolucaoPendente: veEvolucao(a) && evolucaoPendente(a, com, a.id) }));
      }
      // Clientes com faltas ganham o selo (item 13.2). Falhou: segue sem o selo.
      const faltas = await faltasRepo.porCliente(cId, appointments.map((a) => a.clienteId).filter(Boolean)).catch(() => null);
      if (faltas?.size) appointments = appointments.map((a) => ({ ...a, faltasCliente: faltas.get(a.clienteId) ?? 0 }));
      return { activeCaixaId: caixaId, lunch, agendaBlocks, lunchByProf, blocksByProf, openHour, closeHour, appointments };
    },
  });

  const d = apptQuery.data;
  const appointments = d?.appointments ?? SEM_AGENDAMENTOS;
  const clinicAvailableDays = availQuery.data?.days ?? SEM_DIAS;
  const blockedDays = availQuery.data?.blockedDays ?? SEM_BLOQUEIOS;
  const { refetch } = apptQuery;
  const recarregar = useCallback(async () => { await refetch(); }, [refetch]);
  const monthlyGrouped = useMemo(() => groupByDay(appointments), [appointments]);

  const changeMonth = (offset: number) => {
    const nova = new Date(selectedDate);
    nova.setMonth(nova.getMonth() + offset);
    setSelectedDate(nova);
  };

  const isDayUnavailable = (day: Date) => {
    const isClosed = clinicAvailableDays.size > 0 && !clinicAvailableDays.has(day.getDay());
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    return isClosed || blockedDays.has(key);
  };

  return {
    selectedDate,
    setSelectedDate,
    changeMonth,
    isDayUnavailable,
    statusFilter,
    setStatusFilter,
    viewMode,
    setViewMode,
    selectedProfId,
    setSelectedProfId,
    /** "Todos os profissionais" (só admin): grade em colunas e o nome na lista. */
    todos,
    professionals,
    appointments,
    monthlyGrouped,
    activeCaixaId: d?.activeCaixaId ?? null,
    lunch: d?.lunch ?? null,
    agendaBlocks: d?.agendaBlocks ?? SEM_BLOCOS,
    lunchByProf: d?.lunchByProf ?? SEM_POR_PROF,
    blocksByProf: d?.blocksByProf ?? SEM_POR_PROF,
    openHour: d?.openHour ?? null,
    closeHour: d?.closeHour ?? null,
    loading: apptQuery.isLoading,
    error: apptQuery.error ? humanizeError(apptQuery.error, tr('agenda.loadError')) : null,
    recarregar,
  };
}

export type Agenda = ReturnType<typeof useAgenda>;
