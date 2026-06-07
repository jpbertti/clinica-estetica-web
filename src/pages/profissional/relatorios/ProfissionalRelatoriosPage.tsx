import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  CalendarDays,
  ChevronRight,
  Clock,
  DollarSign,
  PiggyBank,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { reportsRepo } from '@/repositories/reports';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { PeriodFilter, buildRange, type PeriodKey } from './_periodFilter';

const REPORTS: {
  id: string;
  sectionKey: string;
  titleKey: string;
  descKey: string;
  icon: React.ComponentType<any>;
}[] = [
  {
    id: 'financeiro',
    sectionKey: 'report.section.financeiro',
    titleKey: 'report.financeiro.title',
    descKey: 'report.financeiro.desc',
    icon: Wallet,
  },
  {
    id: 'comissoes',
    sectionKey: 'report.section.financeiro',
    titleKey: 'report.comissoes.title',
    descKey: 'report.comissoes.desc',
    icon: PiggyBank,
  },
  {
    id: 'operacional',
    sectionKey: 'report.section.operacional',
    titleKey: 'report.operacional.title',
    descKey: 'report.operacional.desc',
    icon: Activity,
  },
  {
    id: 'pico',
    sectionKey: 'report.section.operacional',
    titleKey: 'report.pico.title',
    descKey: 'report.pico.desc',
    icon: Clock,
  },
  {
    id: 'vendas_produtos',
    sectionKey: 'report.section.vendas',
    titleKey: 'report.vendas_produtos.title',
    descKey: 'report.vendas_produtos.desc',
    icon: ShoppingBag,
  },
  {
    id: 'vendas_servicos',
    sectionKey: 'report.section.vendas',
    titleKey: 'report.vendas_servicos.title',
    descKey: 'report.vendas_servicos.desc',
    icon: BarChart3,
  },
];

export default function ProfissionalRelatoriosPage() {
  const { userId, clinicaAtivaId } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const [periodKey, setPeriodKey] = useState<PeriodKey>('mes_atual');

  const { data: resumo, isLoading: loading } = useQuery({
    queryKey: ['prof', 'relatorios-resumo', clinicaAtivaId, userId, periodKey],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const range = buildRange(periodKey);
      const [fin, op] = await Promise.all([
        reportsRepo.getProfessionalFinancial(clinicaAtivaId as string, userId as string, range),
        reportsRepo.getProfessionalOperational(clinicaAtivaId as string, userId as string, range),
      ]);
      return {
        revenue: fin.totalRevenue,
        appointments: op.concluidos,
        averageTicket: fin.averageTicket,
        growth: fin.revenueGrowth,
      };
    },
  });

  const revenue = resumo?.revenue ?? 0;
  const appointments = resumo?.appointments ?? 0;
  const averageTicket = resumo?.averageTicket ?? 0;
  const growth = resumo?.growth ?? 0;

  const goDetails = (cat: string) => {
    navigate(`/profissional/relatorios/detalhes/${cat}?periodo=${periodKey}`);
  };

  const grouped = REPORTS.reduce<Record<string, typeof REPORTS>>((acc, r) => {
    (acc[r.sectionKey] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader
        title={t('prof.rel.title')}
        subtitle={t('prof.rel.subtitle')}
        actions={<PeriodFilter value={periodKey} onChange={setPeriodKey} />}
      />

      {/* Summary cards */}
      {loading ? (
        <Loading label={t('prof.rel.loading')} />
      ) : (
        <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
          <SummaryCard
            title={t('prof.rel.commissionReceived')}
            value={currency(revenue)}
            icon={<DollarSign className="h-5 w-5" />}
            trendLabel={t('prof.rel.inPeriod')}
            growth={growth}
          />
          <SummaryCard
            title={t('prof.rel.appointments')}
            value={String(appointments)}
            icon={<CalendarDays className="h-5 w-5" />}
            trendLabel={t('prof.rel.completed')}
          />
          <SummaryCard
            title={t('prof.rel.avgCommission')}
            value={currency(averageTicket)}
            icon={<Wallet className="h-5 w-5" />}
            trendLabel={t('prof.rel.perAppointment')}
          />
        </div>
      )}

      <div className="mb-2">
        <h2 className="font-display text-2xl font-bold text-primary">{t('prof.rel.detailedReports')}</h2>
        <p className="text-sm text-ink-muted">{t('prof.rel.detailedReportsDesc')}</p>
      </div>

      <div className="space-y-6">
        {Object.entries(grouped).map(([sectionKey, items]) => (
          <div key={sectionKey}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-accent">
              {t(sectionKey)}
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((r) => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.id}
                    onClick={() => goDetails(r.id)}
                    className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg"
                  >
                    <span className="rounded-lg bg-primary/10 p-3 text-primary">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-display text-base font-bold text-primary">{t(r.titleKey)}</p>
                      <p className="text-xs text-ink-muted">{t(r.descKey)}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-accent" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SummaryCard({
  title,
  value,
  icon,
  trendLabel,
  growth,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
  trendLabel: string;
  growth?: number;
}) {
  const hasGrowth = typeof growth === 'number' && Number.isFinite(growth) && growth !== 0;
  const isPositive = (growth ?? 0) >= 0;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{title}</p>
        <span className="text-accent">{icon}</span>
      </div>
      <p className="font-display text-2xl font-bold text-primary">{value}</p>
      {hasGrowth ? (
        <p
          className={cn(
            'mt-1 inline-flex items-center gap-1 text-[11px] font-bold',
            isPositive ? 'text-status-success' : 'text-status-error'
          )}
        >
          {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {growth!.toFixed(1)}% {trendLabel}
        </p>
      ) : (
        <p className="mt-1 text-[11px] font-semibold text-ink-muted">{trendLabel}</p>
      )}
    </Card>
  );
}
