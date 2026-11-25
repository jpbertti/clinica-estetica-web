import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarPlus,
  ChevronDown,
  Settings,
  ShoppingBag,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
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

  const periodPicker = (
    <div ref={periodRef} className="relative">
      <button
        type="button"
        onClick={() => setPeriodOpen((v) => !v)}
        aria-expanded={periodOpen}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-divider bg-bg-card px-4 text-sm font-semibold text-primary shadow-card hover:bg-bg"
      >
        {periodLabel}
        <ChevronDown className="h-4 w-4" />
      </button>
      {periodOpen && (
        <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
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
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('period.de')}</label>
              <input
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={(e) => setCustomStart(e.target.value)}
                className="input-field mb-2"
              />
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('period.ate')}</label>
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
  );

  return (
    <div>
      <PageHeader title={t('nav.painel')} actions={periodPicker} />

      {loading ? (
        <Loading variant="painel" />
      ) : (
        /*
         * Celular: uma coluna, na ordem dos `order-*`.
         * Computador: largura toda, em duas colunas: números e atividades à esquerda;
         * primeiros passos e ações rápidas à direita.
         */
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="contents lg:flex lg:flex-col lg:gap-8">
            <div className="order-2 flex flex-col gap-3">
              {/* Faturamento: um cartão só, total em cima e as duas partes embaixo */}
              <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
                <button
                  type="button"
                  onClick={() => goDetail('fat_total')}
                  className="block w-full rounded-xl px-3 pb-3 pt-3 text-left transition hover:bg-white/5"
                >
                  <span className="text-xs font-medium text-accent-bright">{t('dash.revenue')}</span>
                  <span key={stats?.faturamento} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white lg:text-4xl">
                    {currency(stats?.faturamento ?? 0)}
                  </span>
                </button>
                <div className="grid grid-cols-2 border-t border-white/10 pt-1">
                  <RevenuePart label={t('nav.servicos')} value={currency(stats?.faturamentoProcedimentos ?? 0)} onClick={() => goDetail('fat_procedimentos')} />
                  <RevenuePart label={t('dash.products')} value={currency(stats?.faturamentoProdutos ?? 0)} onClick={() => goDetail('fat_produtos')} />
                </div>
              </div>

              {/* Só aparece quando há o que fazer */}
              <PendingAppointmentsCard variant="row" />
            </div>

            <section className="order-3">
              <p className="eyebrow">{t('dash.inPeriod')}</p>
              <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('dash.indicators')}</h2>
              <div className="anim-stagger grid grid-cols-3 gap-3">
                <StatTile label={t('dash.appts')} value={stats?.totalAtendimentos} onClick={() => goDetail('atendimentos')} />
                <StatTile label={t('dash.confirmed')} value={stats?.confirmados} onClick={() => goDetail('confirmados')} />
                <StatTile label={t('dash.completed')} value={stats?.totalProcedimentos} onClick={() => goDetail('concluidos')} />
                <StatTile label={t('dash.canceled')} value={stats?.cancelados} onClick={() => goDetail('cancelados')} />
                <StatTile label={t('dash.noShow')} value={stats?.noShow} onClick={() => goDetail('no_show')} />
                <StatTile label={t('dash.reviews')} value={stats?.totalAvaliacoes} onClick={() => goDetail('avaliacoes')} />
                <StatTile label={t('dash.clientsBase')} value={stats?.totalClientes} onClick={() => goDetail('clientes')} />
                <StatTile label={t('dash.remindersSent')} value={stats?.lembretesEnviados} onClick={() => goDetail('lembretes_enviados')} />
                <StatTile label={t('dash.remindersNotSent')} value={stats?.lembretesNaoEnviados} alert={!!stats?.lembretesNaoEnviados} onClick={() => goDetail('lembretes_nao_enviados')} />
              </div>
            </section>

            <section className="order-5">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="eyebrow">{t('dash.latest')}</p>
                  <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('dash.recentActivities')}</h2>
                </div>
                <button type="button" onClick={() => navigate('/admin/atividades')} className="link-action text-sm">
                  {t('dash.viewAll')}
                </button>
              </div>
              {activities.length === 0 ? (
                <EmptyState variant="compact" title={t('dash.noActivity')} />
              ) : (
                <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                  {activities.slice(0, 3).map((a) => (
                    <ActivityRow key={a.id} a={a} onClick={() => navigate(`/admin/atividades/${a.id}`)} />
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="contents lg:flex lg:flex-col lg:gap-8">
            {/* Primeiros passos (opcionais): some quando tudo está pronto ou quando é fechada. */}
            {clinicaAtivaId && (
              <div className="order-1 empty:hidden">
                <OnboardingChecklist clinicaId={clinicaAtivaId} />
              </div>
            )}

            <section className="order-4">
              <p className="eyebrow">{t('dash.shortcuts')}</p>
              <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('dash.quickActions')}</h2>
              <div className="grid grid-cols-3 gap-3">
                <ActionTile icon={<CalendarPlus />} title={t('dash.newAppointment')} onClick={() => navigate('/admin/agendamentos/novo')} />
                <ActionTile icon={<ShoppingBag />} title={t('dash.newProcedure')} onClick={() => navigate('/admin/servicos/novo')} />
                <ActionTile icon={<UserPlus />} title={t('dash.newProfessional')} onClick={() => navigate('/admin/profissionais/novo')} />
                <ActionTile icon={<Wallet />} title={t('dash.viewCash')} onClick={() => navigate('/admin/caixa')} />
                <ActionTile icon={<BarChart3 />} title={t('dash.viewReports')} onClick={() => navigate('/admin/reports-admin')} />
                <ActionTile icon={<Settings />} title={t('nav.configuracoes')} onClick={() => navigate('/admin/configuracoes')} />
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

function RevenuePart({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl px-3 py-2 text-left transition hover:bg-white/5">
      <span className="block text-xs text-white/70">{label}</span>
      <span key={value} className="anim-swap num block text-base font-semibold text-white">{value}</span>
    </button>
  );
}

/** Indicador (DESIGN.md › Painel): número em cima, rótulo embaixo; âmbar só quando há algo a fazer. */
function StatTile({
  label,
  value,
  alert,
  onClick,
}: {
  label: string;
  value?: number;
  alert?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
        alert ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
      )}
    >
      <span key={value} className={cn('anim-swap num text-2xl font-bold leading-tight', alert ? 'text-status-warning' : 'text-ink')}>
        {value ?? 0}
      </span>
      <span className={cn('mt-1 text-xs leading-snug', alert ? 'font-semibold text-status-warning' : 'text-ink-muted')}>{label}</span>
    </button>
  );
}

function ActionTile({ icon, title, onClick }: { icon: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-bg-card p-3 text-center shadow-card transition hover:bg-bg"
    >
      <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      <span className="text-xs font-semibold leading-snug text-primary">{title}</span>
    </button>
  );
}

function ActivityRow({ a, onClick }: { a: DashboardAtividade; onClick: () => void }) {
  const t = useT();
  const description = useMemo(() => activityDisplayDescription(a), [a]);
  const timeStr = relativeTime(new Date(a.criadoEm), t);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-3 border-b border-divider/60 p-4 text-left transition last:border-b-0 hover:bg-bg"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <ActivityTypeIcon tipo={a.tipo} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base font-semibold text-primary">{a.titulo}</p>
          <span className="num shrink-0 text-xs text-ink-muted">{timeStr}</span>
        </div>
        <p className="line-clamp-2 text-sm text-ink-muted">{description}</p>
      </div>
    </button>
  );
}

function relativeTime(d: Date, t: (k: string) => string) {
  const now = Date.now();
  const diff = Math.floor((now - d.getTime()) / 60_000);
  if (diff < 60) return `${Math.max(diff, 0)} ${t('dash.minAgo')}`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)} ${t('dash.hourAgo')}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
