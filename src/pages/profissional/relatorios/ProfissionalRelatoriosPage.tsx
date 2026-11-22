import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  ChevronRight,
  Clock,
  PiggyBank,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { reportsRepo } from '@/repositories/reports';
import { PageHeader } from '@/components/common/PageHeader';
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

  const temCrescimento = Number.isFinite(growth) && growth !== 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t('nav.relatorios')} actions={<PeriodFilter value={periodKey} onChange={setPeriodKey} />} />

      <div className="flex flex-col gap-8">
        {/* Comissão do período num cartão escuro; atendimentos e média embaixo */}
        {loading ? (
          <Loading label={t('prof.rel.loading')} />
        ) : (
          <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
            <button
              type="button"
              onClick={() => goDetails('comissoes')}
              className="block w-full rounded-xl px-3 pb-3 pt-3 text-left transition hover:bg-white/5"
            >
              <span className="text-xs font-medium text-accent-bright">{t('prof.rel.commissionReceived')}</span>
              <span key={revenue} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white">
                {currency(revenue)}
              </span>
              {temCrescimento && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs text-white/70">
                  {growth > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  <span className="num font-semibold text-white">
                    {growth > 0 ? '+' : ''}
                    {growth.toFixed(1).replace('.', ',')}%
                  </span>
                  {t('prof.rel.vsPrevious')}
                </span>
              )}
            </button>
            <div className="grid grid-cols-2 border-t border-white/10 pt-1">
              <Parte label={t('prof.rel.completedAppts')} value={String(appointments)} onClick={() => goDetails('operacional')} />
              <Parte label={t('prof.rel.avgCommission')} value={currency(averageTicket)} onClick={() => goDetails('comissoes')} />
            </div>
          </div>
        )}

        <section>
          <p className="eyebrow">{t('prof.rel.byArea')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('prof.rel.detailedReports')}</h2>
          <div className="flex flex-col gap-6">
            {Object.entries(grouped).map(([sectionKey, items]) => (
              <div key={sectionKey}>
                <p className="eyebrow mb-2">{t(sectionKey)}</p>
                <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                  {items.map((r) => {
                    const Icon = r.icon;
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          onClick={() => goDetails(r.id)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-bg"
                        >
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-base font-semibold text-primary">{t(r.titleKey)}</span>
                            <span className="block text-sm text-ink-muted">{t(r.descKey)}</span>
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Parte({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl px-3 py-2 text-left transition hover:bg-white/5">
      <span className="block text-xs text-white/70">{label}</span>
      <span key={value} className="anim-swap num block text-base font-semibold text-white">{value}</span>
    </button>
  );
}
