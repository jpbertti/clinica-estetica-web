import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
  Calendar,
  CalendarDays,
  CheckCheck,
  Settings,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';

interface AdminUser {
  id: string;
  nome_completo: string;
  tipo: string;
  email: string;
}

const EMPTY_USERS: AdminUser[] = [];
const EMPTY_ACTS: DashboardAtividade[] = [];

export default function AdminAtividadesPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const qc = useQueryClient();
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [userId, setUserId] = useState<string>('');
  const [newestFirst, setNewestFirst] = useState(true);

  const { data: adminUsers = EMPTY_USERS } = useQuery({
    queryKey: ['admin', 'clinic-members', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => (await dashboardRepo.getClinicMembers(clinicaAtivaId as string)) as AdminUser[],
  });

  const activitiesKey = ['admin', 'atividades', clinicaAtivaId, startDate, endDate, userId, newestFirst] as const;
  const { data: items = EMPTY_ACTS, isLoading: loading } = useQuery({
    queryKey: activitiesKey,
    enabled: !!clinicaAtivaId,
    queryFn: () =>
      dashboardRepo.getAllActivities(clinicaAtivaId as string, {
        start: startDate ? new Date(startDate) : undefined,
        end: endDate ? new Date(`${endDate}T23:59:59`) : undefined,
        userId: userId || undefined,
        newestFirst,
      }),
  });

  const handleMarkRead = async (id: string) => {
    qc.setQueryData<DashboardAtividade[]>(activitiesKey, (old) =>
      (old ?? []).map((a) => (a.id === id ? { ...a, isLida: true } : a)),
    );
    try {
      await dashboardRepo.markActivityRead(id);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao marcar como lida.');
    } finally {
      qc.invalidateQueries({ queryKey: activitiesKey });
    }
  };

  const handleMarkAll = async () => {
    if (!clinicaAtivaId) return;
    qc.setQueryData<DashboardAtividade[]>(activitiesKey, (old) =>
      (old ?? []).map((a) => ({ ...a, isLida: true })),
    );
    try {
      await dashboardRepo.markAllActivitiesRead(clinicaAtivaId);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao marcar todas.');
    } finally {
      qc.invalidateQueries({ queryKey: activitiesKey });
    }
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const anteriores = useMemo(() => items.filter((n) => n.isLida), [items]);

  const anterioresAgrupadas = useMemo(() => {
    const map = new Map<string, DashboardAtividade[]>();
    for (const n of anteriores) {
      const label = fullDateLabel(new Date(n.criadoEm));
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    }
    return Array.from(map.entries());
  }, [anteriores]);

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setUserId('');
  };
  const hasFilters = startDate || endDate || userId;

  return (
    <div>
      <PageHeader
        title="Atividades"
        subtitle="Histórico de ações no sistema"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate('/admin')}>
              Voltar
            </Button>
            <Button
              leftIcon={<CheckCheck className="h-4 w-4" />}
              disabled={novas.length === 0}
              onClick={handleMarkAll}
            >
              Marcar todas
            </Button>
          </div>
        }
      />

      {/* Filtros */}
      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Input
            type="date"
            label="De"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            label="Até"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
          <div>
            <label className="label">Usuário</label>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="input-field"
            >
              <option value="">Todos</option>
              {adminUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome_completo} ({u.tipo})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button
              onClick={() => setNewestFirst((v) => !v)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-divider bg-white px-3 py-3 text-sm font-semibold text-primary hover:bg-bg"
              title="Inverter ordem"
            >
              <ArrowUpDown className="h-4 w-4" />
              {newestFirst ? 'Mais recentes' : 'Mais antigos'}
            </button>
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="rounded-lg border border-divider bg-white p-3 text-ink-muted hover:text-status-error"
                title="Limpar filtros"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Lista */}
      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-10 w-10" />}
          title="Nenhuma atividade encontrada"
          description={hasFilters ? 'Tente ajustar os filtros.' : undefined}
        />
      ) : (
        <div className="space-y-6">
          {novas.length > 0 && (
            <Section title="Novas Atividades">
              <div className="space-y-3">
                {novas.map((a) => (
                  <ActivityCard
                    key={a.id}
                    a={a}
                    onClick={() => {
                      handleMarkRead(a.id);
                      navigate(`/admin/atividades/${a.id}`);
                    }}
                  />
                ))}
              </div>
            </Section>
          )}
          {anterioresAgrupadas.map(([label, group], i) => (
            <Section
              key={label}
              title={i === 0 && novas.length > 0 ? 'Anteriores' : label}
              subTitle={i === 0 && novas.length > 0 ? label : undefined}
            >
              <div className="space-y-3">
                {group.map((a) => (
                  <ActivityCard
                    key={a.id}
                    a={a}
                    onClick={() => navigate(`/admin/atividades/${a.id}`)}
                  />
                ))}
              </div>
            </Section>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  subTitle,
  children,
}: {
  title: string;
  subTitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-3 font-display text-xl font-bold text-primary">{title}</p>
      {subTitle && (
        <p className="-mt-1 mb-3 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
          {subTitle}
        </p>
      )}
      {children}
    </div>
  );
}

function ActivityCard({ a, onClick }: { a: DashboardAtividade; onClick: () => void }) {
  const Icon = iconForActivity(a.tipo);
  const description = activityDisplayDescription(a);
  const date = new Date(a.criadoEm);
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative flex w-full items-start gap-3 overflow-hidden rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg',
        !a.isLida && 'border-l-4 border-l-accent'
      )}
    >
      <span className="rounded-full bg-bg p-2 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className={cn('font-display text-base font-bold', a.isLida ? 'text-primary/60' : 'text-primary')}>
          {a.titulo}
        </p>
        <p className={cn('mt-1 line-clamp-2 text-sm', a.isLida ? 'text-ink-muted/80' : 'text-ink')}>
          {description}
        </p>
        <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
          {hh}:{mi}
          {a.actorName ? ` · ${a.actorName}` : ''}
        </p>
      </div>
      {!a.isLida && <span className="ml-auto h-2 w-2 rounded-full bg-accent" aria-label="Nova" />}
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
      return Calendar;
  }
}

function fullDateLabel(date: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() === today.getTime()) return 'HOJE';
  if (d.getTime() === yest.getTime()) return 'ONTEM';
  return d
    .toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    .toUpperCase();
}
