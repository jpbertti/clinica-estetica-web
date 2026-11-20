import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Building2, CreditCard, Users, UserCog, Wallet, AlertTriangle } from 'lucide-react';
import { superAdminRepo } from '@/repositories/superAdmin';
import type { AssinaturaStatus } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { currency, dateBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { EmptyState } from '@/components/common/EmptyState';
import { COLOR_ACCENT, COLOR_DIVIDER, COLOR_PRIMARY } from '@/theme/tokens';

type Period = '30' | '90' | '365' | 'all';

/** desde (ISO) para um período relativo; null = tudo. */
function desdeFromPeriod(p: Period): string | null {
  if (p === 'all') return null;
  const days = Number(p);
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

const STATUS_TONE: Record<string, string> = {
  ativa: 'bg-status-success/10 text-status-success',
  trial: 'bg-primary/10 text-primary',
  inadimplente: 'bg-status-error/10 text-status-error',
  cancelada: 'bg-ink-muted/10 text-ink-muted',
  expirada: 'bg-status-warning/10 text-status-warning',
};

export default function SuperDashboardPage() {
  const t = useT();
  const [period, setPeriod] = useState<Period>('30');
  const desde = useMemo(() => desdeFromPeriod(period), [period]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['super', 'dashboard', period],
    queryFn: () => superAdminRepo.getDashboard(desde),
    staleTime: 60 * 1000,
  });

  const statusLabel = (s: AssinaturaStatus | string | null) =>
    s ? t(`sad.status.${s}`) : t('sad.status.sem');

  const periods: { key: Period; label: string }[] = [
    { key: '30', label: t('sad.period.30') },
    { key: '90', label: t('sad.period.90') },
    { key: '365', label: t('sad.period.365') },
    { key: 'all', label: t('sad.period.all') },
  ];

  return (
    <div>
      <PageHeader
        title={t('sad.title')}
        subtitle={t('sad.subtitle')}
        actions={
          <div className="inline-flex rounded-lg border border-divider bg-white p-0.5">
            {periods.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriod(p.key)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition',
                  period === p.key ? 'bg-primary text-white' : 'text-ink-muted hover:text-primary',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {isLoading ? (
        <Loading />
      ) : isError || !data ? (
        <Card>
          <p className="text-sm text-status-error">{t('sad.loadError')}</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi
              icon={<Building2 className="h-5 w-5" />}
              label={t('sad.kpi.clinicas')}
              value={String(data.kpis.clinicasTotal)}
              sub={`${data.kpis.clinicasAtivas} ${t('sad.kpi.activeSuffix')}`}
            />
            <Kpi
              icon={<Users className="h-5 w-5" />}
              label={t('sad.kpi.clientes')}
              value={String(data.kpis.clientesTotal)}
            />
            <Kpi
              icon={<UserCog className="h-5 w-5" />}
              label={t('sad.kpi.profissionais')}
              value={String(data.kpis.profissionaisTotal)}
              sub={`${data.kpis.adminsTotal} ${t('sad.kpi.admins')}`}
            />
            <Kpi
              icon={<CreditCard className="h-5 w-5" />}
              label={t('sad.kpi.mrr')}
              value={currency(data.kpis.mrr)}
            />
            <Kpi
              icon={<Wallet className="h-5 w-5" />}
              label={t('sad.kpi.faturamento')}
              value={currency(data.kpis.faturamentoPeriodo)}
            />
            <Kpi
              icon={<AlertTriangle className="h-5 w-5" />}
              label={t('sad.kpi.inadimplentes')}
              value={String(data.kpis.assinaturas.inadimplente)}
              sub={`${currency(data.kpis.inadimplentesValor)} ${t('sad.kpi.atRisk')}`}
              danger={data.kpis.assinaturas.inadimplente > 0}
            />
          </div>

          {/* Assinaturas por status */}
          <Card>
            <p className="mb-3 text-sm font-bold text-primary">{t('sad.status.title')}</p>
            <div className="flex flex-wrap gap-2">
              {(['ativa', 'trial', 'inadimplente', 'cancelada', 'expirada'] as const).map((s) => (
                <span
                  key={s}
                  className={cn('inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold', STATUS_TONE[s])}
                >
                  {t(`sad.status.${s}`)}
                  <span className="font-display text-base font-bold">{data.kpis.assinaturas[s]}</span>
                </span>
              ))}
            </div>
          </Card>

          {/* Gráficos */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <p className="mb-3 text-sm font-bold text-primary">{t('sad.chart.faturamento')}</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.serie} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} tickFormatter={(m: string) => m.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} width={48} />
                    <Tooltip formatter={(v: number) => currency(v)} labelFormatter={(m) => String(m)} />
                    <Bar dataKey="faturamento" fill={COLOR_PRIMARY} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <p className="mb-3 text-sm font-bold text-primary">{t('sad.chart.novasClinicas')}</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.serie} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} tickFormatter={(m: string) => m.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                    <Tooltip labelFormatter={(m) => String(m)} />
                    <Bar dataKey="novasClinicas" fill={COLOR_ACCENT} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Tabela de clínicas */}
          <Card className="overflow-hidden p-0">
            <p className="border-b border-divider px-4 py-3 text-sm font-bold text-primary">{t('sad.tbl.title')}</p>
            {data.clinicas.length === 0 ? (
              <EmptyState variant="compact" title={t('sad.empty')} />
            ) : (
              <div className="table-scroll overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b border-divider text-left text-xs text-ink-muted">
                      <th className="px-4 py-3 font-semibold">{t('sad.tbl.clinica')}</th>
                      <th className="px-4 py-3 font-semibold">{t('sad.tbl.plano')}</th>
                      <th className="px-4 py-3 font-semibold">{t('sad.tbl.status')}</th>
                      <th className="px-4 py-3 font-semibold">{t('sad.tbl.vencimento')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t('sad.tbl.mensal')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t('sad.tbl.faturamento')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t('sad.tbl.profissionais')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t('sad.tbl.clientes')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.clinicas.map((c) => (
                      <tr
                        key={c.id}
                        className={cn(
                          'border-b border-divider/60 last:border-0',
                          c.status === 'inadimplente' && 'bg-status-error/5',
                          !c.ativo && 'opacity-60',
                        )}
                      >
                        <td className="px-4 py-3 font-semibold text-ink">{c.nome}</td>
                        <td className="px-4 py-3 text-ink-muted">{c.plano ?? '—'}</td>
                        <td className="px-4 py-3">
                          <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-semibold', STATUS_TONE[c.status ?? ''] ?? 'bg-ink-muted/10 text-ink-muted')}>
                            {statusLabel(c.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{c.proximoVencimento ? dateBR(c.proximoVencimento) : '—'}</td>
                        <td className="px-4 py-3 text-right text-ink">{currency(c.valorMensal)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-ink">{currency(c.faturamento)}</td>
                        <td className="px-4 py-3 text-right text-ink-muted">{c.profissionais}</td>
                        <td className="px-4 py-3 text-right text-ink-muted">{c.clientes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  sub,
  danger,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  danger?: boolean;
}) {
  return (
    <Card className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-ink-muted">
        <span className={cn('inline-flex rounded-lg p-1.5', danger ? 'bg-status-error/10 text-status-error' : 'bg-soft-green text-primary')}>
          {icon}
        </span>
        <span className="text-xs font-semibold">{label}</span>
      </div>
      <p className={cn('num text-2xl font-bold', danger ? 'text-status-error' : 'text-primary')}>{value}</p>
      {sub && <p className="text-xs text-ink-muted">{sub}</p>}
    </Card>
  );
}
