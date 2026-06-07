import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Settings,
  ShoppingBag,
  Star,
  UserPlus,
  Users,
  UserX,
  Wallet,
} from 'lucide-react';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { OnboardingChecklist } from '@/components/common/OnboardingChecklist';
import { ActivityTypeIcon } from '@/components/common/ActivityTypeIcon';
import { PendingAppointmentsCard } from '@/components/admin/PendingAppointmentsCard';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type Period =
  | 'Hoje'
  | 'Últimos 7 dias'
  | 'Últimos 30 dias'
  | 'Mês Atual'
  | 'Mês Passado'
  | 'Ano Atual'
  | 'Todo o período'
  | 'Personalizado';

const EMPTY_ACTIVITIES: DashboardAtividade[] = [];

const PERIODS: Period[] = [
  'Hoje',
  'Últimos 7 dias',
  'Últimos 30 dias',
  'Mês Atual',
  'Mês Passado',
  'Ano Atual',
  'Todo o período',
  'Personalizado',
];

const PERIOD_KEY: Record<Period, string> = {
  'Hoje': 'dash.period.hoje',
  'Últimos 7 dias': 'dash.period.7',
  'Últimos 30 dias': 'dash.period.30',
  'Mês Atual': 'dash.period.mesAtual',
  'Mês Passado': 'dash.period.mesPassado',
  'Ano Atual': 'dash.period.anoAtual',
  'Todo o período': 'dash.period.todo',
  'Personalizado': 'dash.period.custom',
};

function rangeFor(period: Period, customStart?: string, customEnd?: string): { start: Date; end: Date } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  let start: Date;
  switch (period) {
    case 'Hoje':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      break;
    case 'Últimos 7 dias':
      start = new Date(now);
      start.setDate(now.getDate() - 7);
      break;
    case 'Últimos 30 dias':
      start = new Date(now);
      start.setDate(now.getDate() - 30);
      break;
    case 'Mês Atual':
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'Mês Passado':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return { start, end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59) };
    case 'Ano Atual':
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case 'Personalizado': {
      const s = customStart ? new Date(`${customStart}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
      const e = customEnd ? new Date(`${customEnd}T23:59:59`) : end;
      return { start: s, end: e };
    }
    case 'Todo o período':
      start = new Date(2000, 0, 1);
      break;
  }
  return { start, end };
}

export default function AdminDashboardPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const navigate = useNavigate();
  const t = useT();
  // Mantém o filtro ao voltar de um card (detalhe) — o estado vem via navegação.
  // Ao entrar por outra tela (caixa, produtos…) não há state → volta para "Hoje".
  const navState = useLocation().state as
    | { dashPeriod?: Period; dashCS?: string; dashCE?: string }
    | null;
  const [period, setPeriod] = useState<Period>(navState?.dashPeriod ?? 'Hoje');
  const [customStart, setCustomStart] = useState(navState?.dashCS ?? '');
  const [customEnd, setCustomEnd] = useState(navState?.dashCE ?? '');
  const [periodOpen, setPeriodOpen] = useState(false);
  const periodRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (periodRef.current && !periodRef.current.contains(e.target as Node)) {
        setPeriodOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Em "Personalizado" só busca quando as duas datas estão definidas.
  const aguardandoDatas = period === 'Personalizado' && (!customStart || !customEnd);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'dashboard', clinicaAtivaId, period, customStart, customEnd],
    enabled: !!clinicaAtivaId && !aguardandoDatas,
    queryFn: async () => {
      const { start, end } = rangeFor(period, customStart, customEnd);
      const [s, acts] = await Promise.all([
        dashboardRepo.getStats(clinicaAtivaId as string, start, end),
        dashboardRepo.getRecentActivities(clinicaAtivaId as string, 5),
      ]);
      return { stats: s, activities: acts };
    },
  });

  const stats = data?.stats ?? null;
  const activities = data?.activities ?? EMPTY_ACTIVITIES;
  const loading = (isLoading && !aguardandoDatas && !!clinicaAtivaId);

  const { start: rangeStart, end: rangeEnd } = rangeFor(period, customStart, customEnd);
  const fmtBR = (ymd: string) => {
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
  };
  const periodLabel =
    period === 'Personalizado' && customStart && customEnd
      ? `${fmtBR(customStart)} – ${fmtBR(customEnd)}`
      : t(PERIOD_KEY[period]);
  const goDetail = (metric: string) =>
    navigate(
      `/admin/dashboard/detalhes/${metric}?ini=${rangeStart.toISOString()}&fim=${rangeEnd.toISOString()}&label=${encodeURIComponent(periodLabel)}`,
      { state: { dashPeriod: period, dashCS: customStart, dashCE: customEnd } },
    );

  return (
    <div>
      {/* Onboarding guiado — some quando a clínica está configurada */}
      {clinicaAtivaId && <OnboardingChecklist clinicaId={clinicaAtivaId} />}

      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold text-primary">{t('nav.dashboard')}</h1>
        <div ref={periodRef} className="relative">
          <button
            onClick={() => setPeriodOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full border border-divider bg-white px-4 py-2 text-sm font-semibold text-primary shadow-card hover:bg-bg"
          >
            {periodLabel}
            <ChevronDown className="h-4 w-4" />
          </button>
          {periodOpen && (
            <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-divider bg-white py-1 shadow-elev">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setPeriod(p);
                    if (p !== 'Personalizado') setPeriodOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center px-3 py-2 text-left text-sm hover:bg-bg',
                    p === period && 'font-bold text-primary'
                  )}
                >
                  {t(PERIOD_KEY[p])}
                </button>
              ))}
              {period === 'Personalizado' && (
                <div className="border-t border-divider px-3 py-2">
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('period.de')}</label>
                  <input
                    type="date"
                    value={customStart}
                    max={customEnd || undefined}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="input-field mb-2"
                  />
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('period.ate')}</label>
                  <input
                    type="date"
                    value={customEnd}
                    min={customStart || undefined}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="input-field"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <MetricCard label={t('dash.revenueTotal')} value={currency(stats?.faturamento ?? 0)} highlighted onClick={() => goDetail('fat_total')} />
            <MetricCard label={t('dash.revenueProc')} value={currency(stats?.faturamentoProcedimentos ?? 0)} onClick={() => goDetail('fat_procedimentos')} />
            <MetricCard label={t('dash.revenueProd')} value={currency(stats?.faturamentoProdutos ?? 0)} onClick={() => goDetail('fat_produtos')} />
          </div>

          {/* Agendamentos pendentes — clicar abre a lista com troca de status */}
          <div className="mb-8">
            <PendingAppointmentsCard />
          </div>

          <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <StatCard icon={<CalendarDays className="h-5 w-5" />} label={t('dash.apptsInPeriod')} value={String(stats?.totalAtendimentos ?? 0)} onClick={() => goDetail('atendimentos')} />
            <StatCard icon={<CheckCircle2 className="h-5 w-5" />} label={t('dash.completedProc')} value={String(stats?.totalProcedimentos ?? 0)} tone="success" onClick={() => goDetail('concluidos')} />
            <StatCard icon={<CalendarCheck className="h-5 w-5" />} label={t('dash.confirmed')} value={String(stats?.confirmados ?? 0)} tone="info" onClick={() => goDetail('confirmados')} />
            <StatCard icon={<CalendarX className="h-5 w-5" />} label={t('dash.canceled')} value={String(stats?.cancelados ?? 0)} tone="error" onClick={() => goDetail('cancelados')} />
            <StatCard icon={<UserX className="h-5 w-5" />} label={t('dash.noShow')} value={String(stats?.noShow ?? 0)} tone="warning" onClick={() => goDetail('no_show')} />
            <StatCard icon={<Users className="h-5 w-5" />} label={t('dash.clientsBase')} value={String(stats?.totalClientes ?? 0)} onClick={() => goDetail('clientes')} />
            <StatCard icon={<Star className="h-5 w-5" />} label={t('dash.reviews')} value={String(stats?.totalAvaliacoes ?? 0)} onClick={() => goDetail('avaliacoes')} />
            <StatCard icon={<MessageCircle className="h-5 w-5" />} label={t('dash.remindersSent')} value={String(stats?.lembretesEnviados ?? 0)} tone="success" onClick={() => goDetail('lembretes_enviados')} />
            <StatCard icon={<MessageCircle className="h-5 w-5" />} label={t('dash.remindersNotSent')} value={String(stats?.lembretesNaoEnviados ?? 0)} tone={stats?.lembretesNaoEnviados ? 'error' : undefined} onClick={() => goDetail('lembretes_nao_enviados')} />
          </div>

          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t('dash.quickActions')}</h2>
          <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <ActionCard icon={<UserPlus className="h-5 w-5" />} title={t('dash.newProfessional')} onClick={() => navigate('/admin/profissionais/novo')} />
            <ActionCard icon={<ShoppingBag className="h-5 w-5" />} title={t('dash.newProcedure')} onClick={() => navigate('/admin/servicos/novo')} />
            <ActionCard icon={<CalendarPlus className="h-5 w-5" />} title={t('dash.newAppointment')} onClick={() => navigate('/admin/agendamentos/novo')} />
            <ActionCard icon={<Wallet className="h-5 w-5" />} title={t('dash.viewCash')} onClick={() => navigate('/admin/caixa')} />
            <ActionCard icon={<BarChart3 className="h-5 w-5" />} title={t('dash.viewReports')} onClick={() => navigate('/admin/reports-admin')} />
            <ActionCard icon={<Settings className="h-5 w-5" />} title={t('nav.configuracoes')} onClick={() => navigate('/admin/configuracoes')} />
          </div>

          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-primary">{t('dash.recentActivities')}</h2>
            <button
              onClick={() => navigate('/admin/atividades')}
              className="text-xs font-bold uppercase tracking-widest text-accent hover:underline"
            >
              {t('dash.viewAll')}
            </button>
          </div>
          {activities.length === 0 ? (
            <Card className="text-center text-sm text-ink-muted">{t('dash.noActivity')}</Card>
          ) : (
            <div className="space-y-3">
              {activities.map((a) => (
                <ActivityRow key={a.id} a={a} onClick={() => navigate(`/admin/atividades/${a.id}`)} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, highlighted, onClick }: { label: string; value: string; highlighted?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-2xl p-5 text-left shadow-card transition',
        highlighted ? 'bg-primary text-white hover:bg-primary/90' : 'bg-white hover:bg-bg'
      )}
    >
      <p className={cn('text-[10px] font-bold uppercase tracking-widest', highlighted ? 'text-accent' : 'text-ink-muted')}>
        {label}
      </p>
      <p className={cn('mt-2 font-display text-2xl font-bold leading-tight', highlighted ? 'text-white' : 'text-primary')}>
        {value}
      </p>
    </button>
  );
}

const STAT_TONE: Record<string, string> = {
  success: 'text-status-success',
  error: 'text-status-error',
  warning: 'text-status-warning',
  info: 'text-status-info',
};

function StatCard({
  icon,
  label,
  value,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: 'success' | 'error' | 'warning' | 'info';
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="rounded-2xl bg-white p-4 text-left shadow-card transition hover:bg-bg">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{label}</span>
        <span className={cn('shrink-0', tone ? STAT_TONE[tone] : 'text-accent')}>{icon}</span>
      </div>
      <p className={cn('font-display text-2xl font-bold leading-tight', tone ? STAT_TONE[tone] : 'text-primary')}>
        {value}
      </p>
    </button>
  );
}

function ActionCard({ icon, title, onClick }: { icon: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg">
      <span className="rounded-md bg-primary/10 p-2 text-primary">{icon}</span>
      <span className="flex-1 text-sm font-bold text-primary">{title}</span>
      <ChevronRight className="h-4 w-4 text-accent" />
    </button>
  );
}

function ActivityRow({ a, onClick }: { a: DashboardAtividade; onClick: () => void }) {
  const t = useT();
  const description = useMemo(() => activityDisplayDescription(a), [a]);
  const timeStr = relativeTime(new Date(a.criadoEm), t);
  return (
    <button onClick={onClick} className="flex w-full items-start gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg">
      <span className="rounded-full bg-primary/10 p-2 text-primary">
        <ActivityTypeIcon tipo={a.tipo} className="h-4 w-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-primary">{a.titulo}</p>
        <p className="line-clamp-2 text-xs text-ink-muted">{description}</p>
      </div>
      <span className="shrink-0 text-[10px] font-bold uppercase text-ink-muted">{timeStr}</span>
    </button>
  );
}

function relativeTime(d: Date, t: (k: string) => string) {
  const now = Date.now();
  const diff = Math.floor((now - d.getTime()) / 60_000);
  if (diff < 60) return `${Math.max(diff, 0)}${t('dash.minAgo')}`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)}${t('dash.hourAgo')}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
