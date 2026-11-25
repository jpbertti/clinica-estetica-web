import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowUpDown, CheckCheck, X } from 'lucide-react';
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
import { ActivityTypeIcon } from '@/components/common/ActivityTypeIcon';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';

interface AdminUser {
  id: string;
  nome_completo: string;
  tipo: string;
  email: string;
}

const EMPTY_USERS: AdminUser[] = [];
const POR_PAGINA = 100;
const EMPTY_ACTS: DashboardAtividade[] = [];

export default function AdminAtividadesPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const qc = useQueryClient();
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [userId, setUserId] = useState<string>('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [limite, setLimite] = useState(POR_PAGINA);

  const { data: adminUsers = EMPTY_USERS } = useQuery({
    queryKey: ['admin', 'clinic-members', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => (await dashboardRepo.getClinicMembers(clinicaAtivaId as string)) as AdminUser[],
  });

  const activitiesKey = ['admin', 'atividades', clinicaAtivaId, startDate, endDate, userId, newestFirst, limite] as const;
  const { data: items = EMPTY_ACTS, isLoading: loading, isFetching } = useQuery({
    queryKey: activitiesKey,
    enabled: !!clinicaAtivaId,
    // Ao pedir mais, mantém a lista na tela enquanto carrega.
    placeholderData: keepPreviousData,
    queryFn: () =>
      dashboardRepo.getAllActivities(clinicaAtivaId as string, {
        start: startDate ? new Date(startDate) : undefined,
        end: endDate ? new Date(`${endDate}T23:59:59`) : undefined,
        userId: userId || undefined,
        newestFirst,
        limite,
      }),
  });

  const handleMarkRead = async (id: string) => {
    qc.setQueryData<DashboardAtividade[]>(activitiesKey, (old) =>
      (old ?? []).map((a) => (a.id === id ? { ...a, isLida: true } : a)),
    );
    try {
      await dashboardRepo.markActivityRead(id);
    } catch (e: any) {
      toast.error(e?.message ?? t('notif.markReadError'));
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
      toast.error(e?.message ?? t('notif.markAllError'));
    } finally {
      qc.invalidateQueries({ queryKey: activitiesKey });
    }
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const anteriores = useMemo(() => items.filter((n) => n.isLida), [items]);

  const anterioresAgrupadas = useMemo(() => {
    const map = new Map<string, DashboardAtividade[]>();
    for (const n of anteriores) {
      const label = fullDateLabel(new Date(n.criadoEm), t, lang);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(n);
    }
    return Array.from(map.entries());
  }, [anteriores, t, lang]);

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setUserId('');
  };
  const hasFilters = startDate || endDate || userId;

  return (
    <div>
      <PageHeader
        back={() => navigate('/admin')}
        title={t('admin.act.title')}
        subtitle={t('admin.act.subtitle')}
        actions={
          <div className="flex items-center gap-2">
            <Button
              leftIcon={<CheckCheck className="h-4 w-4" />}
              disabled={novas.length === 0}
              onClick={handleMarkAll}
            >
              {t('admin.act.markAll')}
            </Button>
          </div>
        }
      />

      {/* Filtros */}
      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Input
            type="date"
            label={t('period.de')}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            label={t('period.ate')}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
          <div>
            <label className="label">{t('admin.act.user')}</label>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="input-field"
            >
              <option value="">{t('common.todos')}</option>
              {adminUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome_completo} ({u.tipo})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button type="button"
              onClick={() => setNewestFirst((v) => !v)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-divider bg-bg-card px-3 h-11 text-sm font-semibold text-primary hover:bg-bg"
              title={t('admin.act.invertOrder')}
            >
              <ArrowUpDown className="h-4 w-4" />
              {newestFirst ? t('admin.act.newest') : t('admin.act.oldest')}
            </button>
            {hasFilters && (
              <button type="button"
                onClick={clearFilters}
                className="rounded-lg border border-divider bg-bg-card p-3 text-ink-muted hover:text-status-error"
                title={t('admin.act.clearFilters')}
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
          title={t('admin.act.none')}
          description={hasFilters ? t('admin.act.adjustFilters') : undefined}
        />
      ) : (
        <div className="space-y-6">
          {novas.length > 0 && (
            <Section title={t('admin.act.newActivities')}>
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
              title={i === 0 && novas.length > 0 ? t('notif.sectionPrevious') : label}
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
          {items.length >= limite && (
            <div className="flex justify-center">
              <Button variant="outline" loading={isFetching} onClick={() => setLimite((n) => n + POR_PAGINA)}>
                {t('common.showMore')}
              </Button>
            </div>
          )}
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
        <p className="-mt-1 mb-3 text-xs font-semibold text-ink-muted">
          {subTitle}
        </p>
      )}
      {children}
    </div>
  );
}

function ActivityCard({ a, onClick }: { a: DashboardAtividade; onClick: () => void }) {
  const t = useT();
  const description = activityDisplayDescription(a);
  const date = new Date(a.criadoEm);
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return (
    <button type="button"
      onClick={onClick}
      className={cn(
        'relative flex w-full items-start gap-3 overflow-hidden rounded-2xl bg-bg-card p-4 text-left shadow-card hover:bg-bg',
        !a.isLida && 'border-l-4 border-l-accent'
      )}
    >
      <span className="rounded-full bg-bg p-2 text-primary">
        <ActivityTypeIcon tipo={a.tipo} className="h-4 w-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className={cn('font-display text-base font-bold', a.isLida ? 'text-primary/60' : 'text-primary')}>
          {a.titulo}
        </p>
        <p className={cn('mt-1 line-clamp-2 text-sm', a.isLida ? 'text-ink-muted/80' : 'text-ink')}>
          {description}
        </p>
        <p className="mt-2 text-xs font-semibold text-ink-muted">
          {hh}:{mi}
          {a.actorName ? ` · ${a.actorName}` : ''}
        </p>
      </div>
      {!a.isLida && <span className="ml-auto h-2 w-2 rounded-full bg-accent" aria-label={t('admin.act.new')} />}
    </button>
  );
}

function fullDateLabel(date: Date, t: (k: string) => string, lang: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() === today.getTime()) return t('date.today').toUpperCase();
  if (d.getTime() === yest.getTime()) return t('date.yesterday').toUpperCase();
  return d
    .toLocaleDateString(lang, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    .toUpperCase();
}
