import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Settings,
  ShoppingBag,
  User,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
  type DashboardStats,
} from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { OnboardingChecklist } from '@/components/common/OnboardingChecklist';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';

type Period =
  | 'Hoje'
  | 'Últimos 7 dias'
  | 'Últimos 30 dias'
  | 'Mês Atual'
  | 'Mês Passado'
  | 'Ano Atual'
  | 'Todo o período';

const PERIODS: Period[] = [
  'Hoje',
  'Últimos 7 dias',
  'Últimos 30 dias',
  'Mês Atual',
  'Mês Passado',
  'Ano Atual',
  'Todo o período',
];

function rangeFor(period: Period): { start: Date; end: Date } {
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
    case 'Todo o período':
      start = new Date(2000, 0, 1);
      break;
  }
  return { start, end };
}

export default function AdminDashboardPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('Hoje');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activities, setActivities] = useState<DashboardAtividade[]>([]);
  const [loading, setLoading] = useState(true);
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

  useEffect(() => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    (async () => {
      setLoading(true);
      try {
        const { start, end } = rangeFor(period);
        const [s, acts] = await Promise.all([
          dashboardRepo.getStats(clinicaAtivaId, start, end),
          dashboardRepo.getRecentActivities(clinicaAtivaId, 5),
        ]);
        setStats(s);
        setActivities(acts);
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar dados.');
      } finally {
        setLoading(false);
      }
    })();
  }, [period, clinicaAtivaId]);

  return (
    <div>
      {/* Onboarding guiado — some quando a clínica está configurada */}
      {clinicaAtivaId && <OnboardingChecklist clinicaId={clinicaAtivaId} />}

      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold text-primary">Dashboard</h1>
        <div ref={periodRef} className="relative">
          <button
            onClick={() => setPeriodOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full border border-divider bg-white px-4 py-2 text-sm font-semibold text-primary shadow-card hover:bg-bg"
          >
            {period}
            <ChevronDown className="h-4 w-4" />
          </button>
          {periodOpen && (
            <div className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-divider bg-white py-1 shadow-elev">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setPeriod(p);
                    setPeriodOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center px-3 py-2 text-left text-sm hover:bg-bg',
                    p === period && 'font-bold text-primary'
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-2">
            <MetricCard label="Faturamento" value={currency(stats?.faturamento ?? 0)} highlighted />
            <MetricCard label="Quant. Atendimentos" value={String(stats?.totalAtendimentos ?? 0)} highlighted />
          </div>

          <Card className="mb-8">
            <ul className="divide-y divide-divider">
              <ListStat label="Total de Clientes:" value={String(stats?.totalClientes ?? 0)} />
              <ListStat label="Quant. de Procedimentos:" value={String(stats?.totalProcedimentos ?? 0)} />
              <ListStat label="Total de Avaliações:" value={String(stats?.totalAvaliacoes ?? 0)} />
            </ul>
          </Card>

          <h2 className="mb-3 font-display text-xl font-bold text-primary">Ações Rápidas</h2>
          <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <ActionCard icon={<UserPlus className="h-5 w-5" />} title="Novo Profissional" onClick={() => navigate('/admin/profissionais/novo')} />
            <ActionCard icon={<ShoppingBag className="h-5 w-5" />} title="Novo Procedimento" onClick={() => navigate('/admin/servicos/novo')} />
            <ActionCard icon={<CalendarPlus className="h-5 w-5" />} title="Novo Agendamento" onClick={() => navigate('/admin/agendamentos/novo')} />
            <ActionCard icon={<Wallet className="h-5 w-5" />} title="Visualizar Caixa" onClick={() => navigate('/admin/caixa')} />
            <ActionCard icon={<BarChart3 className="h-5 w-5" />} title="Visualizar Relatórios" onClick={() => navigate('/admin/reports-admin')} />
            <ActionCard icon={<Settings className="h-5 w-5" />} title="Configurações" onClick={() => navigate('/admin/configuracoes')} />
          </div>

          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-primary">Atividades Recentes</h2>
            <button
              onClick={() => navigate('/admin/atividades')}
              className="text-xs font-bold uppercase tracking-widest text-accent hover:underline"
            >
              Ver todas
            </button>
          </div>
          {activities.length === 0 ? (
            <Card className="text-center text-sm text-ink-muted">Nenhuma atividade recente.</Card>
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

function MetricCard({ label, value, highlighted }: { label: string; value: string; highlighted?: boolean }) {
  return (
    <div className={cn('rounded-2xl p-5 shadow-card', highlighted ? 'bg-primary text-white' : 'bg-white')}>
      <p className={cn('text-[10px] font-bold uppercase tracking-widest', highlighted ? 'text-accent' : 'text-ink-muted')}>
        {label}
      </p>
      <p className={cn('mt-2 font-display text-2xl font-bold leading-tight', highlighted ? 'text-white' : 'text-primary')}>
        {value}
      </p>
    </div>
  );
}

function ListStat({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-center justify-between py-3">
      <span className="text-sm font-bold text-primary">{label}</span>
      <span className="font-display text-lg font-bold text-accent">{value}</span>
    </li>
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
  const Icon = iconForActivity(a.tipo);
  const description = useMemo(() => activityDisplayDescription(a), [a]);
  const timeStr = relativeTime(new Date(a.criadoEm));
  return (
    <button onClick={onClick} className="flex w-full items-start gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg">
      <span className="rounded-full bg-primary/10 p-2 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-primary">{a.titulo}</p>
        <p className="line-clamp-2 text-xs text-ink-muted">{description}</p>
      </div>
      <span className="shrink-0 text-[10px] font-bold uppercase text-ink-muted">{timeStr}</span>
    </button>
  );
}

function iconForActivity(tipo: string) {
  switch (tipo) {
    case 'agendamento':
    case 'reagendamento':
    case 'confirmacao':
      return CalendarDays;
    case 'cliente':
      return User;
    case 'configuracao':
      return Settings;
    case 'caixa':
      return Wallet;
    case 'profissional':
      return Users;
    case 'avaliacao':
      return Activity;
    default:
      return Activity;
  }
}

function relativeTime(d: Date) {
  const now = Date.now();
  const diff = Math.floor((now - d.getTime()) / 60_000);
  if (diff < 60) return `${Math.max(diff, 0)}M ATRÁS`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)}H ATRÁS`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
