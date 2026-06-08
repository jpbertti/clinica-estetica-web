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
  Users,
  Wallet,
} from 'lucide-react';
import { reportsRepo } from '@/repositories/reports';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { FeatureGate } from '@/features/flags/FeatureGate';
import {
  PeriodFilter,
  buildRange,
  type PeriodKey,
} from '@/pages/profissional/relatorios/_periodFilter';

/** Seções de relatório consideradas "avançadas" (gated por plano). */
const ADVANCED_SECTIONS = new Set([
  'report.section.operacional',
  'report.section.vendas',
]);

const REPORTS: {
  id: string;
  sectionKey: string;
  titleKey: string;
  descKey: string;
  icon: React.ComponentType<any>;
}[] = [
  { id: 'financeiro', sectionKey: 'report.section.financeiro', titleKey: 'arep.fin.title', descKey: 'arep.fin.desc', icon: Wallet },
  { id: 'comissoes', sectionKey: 'report.section.financeiro', titleKey: 'arep.com.title', descKey: 'arep.com.desc', icon: PiggyBank },
  { id: 'comissoes_produtos', sectionKey: 'report.section.financeiro', titleKey: 'arep.comprod.title', descKey: 'arep.comprod.desc', icon: ShoppingBag },
  { id: 'operacional', sectionKey: 'report.section.operacional', titleKey: 'arep.op.title', descKey: 'arep.op.desc', icon: Activity },
  { id: 'pico', sectionKey: 'report.section.operacional', titleKey: 'arep.pico.title', descKey: 'arep.pico.desc', icon: Clock },
  { id: 'clientes', sectionKey: 'report.section.clientes', titleKey: 'arep.cli.title', descKey: 'arep.cli.desc', icon: Users },
  { id: 'vendas_produtos', sectionKey: 'report.section.vendas', titleKey: 'arep.vprod.title', descKey: 'arep.vprod.desc', icon: ShoppingBag },
  { id: 'vendas_servicos', sectionKey: 'report.section.vendas', titleKey: 'arep.vserv.title', descKey: 'arep.vserv.desc', icon: BarChart3 },
];

export default function AdminRelatoriosPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [periodKey, setPeriodKey] = useState<PeriodKey>('mes_atual');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const aguardandoDatas = periodKey === 'personalizado' && (!customStart || !customEnd);

  const { data: resumo, isLoading } = useQuery({
    queryKey: ['admin', 'relatorios-resumo', clinicaAtivaId, periodKey, customStart, customEnd],
    enabled: !!clinicaAtivaId && !aguardandoDatas,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const range = buildRange(periodKey, customStart, customEnd);
      const [fin, op, clients, produtos] = await Promise.all([
        reportsRepo.getAdminFinancial(cId, range),
        reportsRepo.getAdminOperational(cId, range),
        reportsRepo.getAdminClientReport(cId, range),
        reportsRepo.getAdminProductSales(cId, range),
      ]);
      return {
        revenue: fin.totalRevenue,
        revenueProdutos: produtos.reduce((acc, r) => acc + r.totalRevenue, 0),
        appointments: op.concluidos,
        averageTicket: fin.averageTicket,
        growth: fin.revenueGrowth,
        novos: clients.newPatients,
      };
    },
  });

  const loading = isLoading && !aguardandoDatas && !!clinicaAtivaId;
  const revenue = resumo?.revenue ?? 0;
  const revenueProdutos = resumo?.revenueProdutos ?? 0;
  const appointments = resumo?.appointments ?? 0;
  const averageTicket = resumo?.averageTicket ?? 0;
  const growth = resumo?.growth ?? 0;
  const novos = resumo?.novos ?? 0;

  const goDetails = (cat: string) => {
    const extra = periodKey === 'personalizado' ? `&ini=${customStart}&fim=${customEnd}` : '';
    navigate(`/admin/reports-admin/detalhes/${cat}?periodo=${periodKey}${extra}`);
  };

  const grouped = REPORTS.reduce<Record<string, typeof REPORTS>>((acc, r) => {
    (acc[r.sectionKey] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader
        title={t('nav.relatorios')}
        subtitle={t('arep.subtitle')}
        actions={
          <PeriodFilter
            value={periodKey}
            onChange={setPeriodKey}
            customStart={customStart}
            customEnd={customEnd}
            onCustomChange={(s, e) => { setCustomStart(s); setCustomEnd(e); }}
          />
        }
      />

      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <SummaryCard
              title={t('arep.sum.totalRevenue')}
              value={currency(revenue + revenueProdutos)}
              icon={<DollarSign className="h-5 w-5" />}
              trendLabel={t('arep.sum.procPlusProd')}
            />
            <SummaryCard
              title={t('dash.revenueProc')}
              value={currency(revenue)}
              icon={<CalendarDays className="h-5 w-5" />}
              trendLabel={t('prof.rel.inPeriod')}
              growth={growth}
            />
            <SummaryCard
              title={t('dash.revenueProd')}
              value={currency(revenueProdutos)}
              icon={<ShoppingBag className="h-5 w-5" />}
              trendLabel={t('prof.rel.inPeriod')}
            />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            <SummaryCard
              title={t('prof.rel.appointments')}
              value={String(appointments)}
              icon={<CalendarDays className="h-5 w-5" />}
              trendLabel={t('prof.rel.completed')}
            />
            <SummaryCard
              title={t('arep.sum.avgTicket')}
              value={currency(averageTicket)}
              icon={<Wallet className="h-5 w-5" />}
              trendLabel={t('prof.rel.perAppointment')}
            />
            <SummaryCard
              title={t('arep.sum.newClients')}
              value={String(novos)}
              icon={<Users className="h-5 w-5" />}
              trendLabel={t('prof.rel.inPeriod')}
            />
          </div>
        </>
      )}

      <div className="mb-2">
        <h2 className="font-display text-2xl font-bold text-primary">{t('prof.rel.detailedReports')}</h2>
        <p className="text-sm text-ink-muted">{t('arep.detailedDesc')}</p>
      </div>

      <div className="space-y-6">
        {Object.entries(grouped).map(([sectionKey, items]) => {
          const grid = (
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
          );
          return (
            <div key={sectionKey}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-accent">
                {t(sectionKey)}
              </p>
              {ADVANCED_SECTIONS.has(sectionKey) ? (
                <FeatureGate feature="relatorios_avancados">{grid}</FeatureGate>
              ) : (
                grid
              )}
            </div>
          );
        })}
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
