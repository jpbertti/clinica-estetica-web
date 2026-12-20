import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Clock,
  PiggyBank,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { reportsRepo } from '@/repositories/reports';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { PeriodFilter, buildRange, type PeriodKey } from '@/components/common/PeriodFilter';

const REPORTS: {
  id: string;
  sectionKey: string;
  titleKey: string;
  descKey: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'financeiro',
    sectionKey: 'relatorios.section.financeiro',
    titleKey: 'relatorios.financeiro.title',
    descKey: 'relatorios.financeiro.desc',
    icon: Wallet,
  },
  {
    id: 'comissoes',
    sectionKey: 'relatorios.section.financeiro',
    titleKey: 'relatorios.comissoes.title',
    descKey: 'relatorios.comissoes.desc',
    icon: PiggyBank,
  },
  {
    id: 'operacional',
    sectionKey: 'relatorios.section.operacional',
    titleKey: 'relatorios.operacional.title',
    descKey: 'relatorios.operacional.desc',
    icon: Activity,
  },
  {
    id: 'pico',
    sectionKey: 'relatorios.section.operacional',
    titleKey: 'relatorios.pico.title',
    descKey: 'relatorios.pico.desc',
    icon: Clock,
  },
  {
    id: 'vendas_produtos',
    sectionKey: 'relatorios.section.vendas',
    titleKey: 'relatorios.vendas_produtos.title',
    descKey: 'relatorios.vendas_produtos.desc',
    icon: ShoppingBag,
  },
  {
    id: 'vendas_servicos',
    sectionKey: 'relatorios.section.vendas',
    titleKey: 'relatorios.vendas_servicos.title',
    descKey: 'relatorios.vendas_servicos.desc',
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
        revenue: fin.receitaTotal,
        appointments: op.concluidos,
        ticketMedio: fin.ticketMedio,
        growth: fin.crescimentoReceita,
      };
    },
  });

  const revenue = resumo?.revenue ?? 0;
  const appointments = resumo?.appointments ?? 0;
  const ticketMedio = resumo?.ticketMedio ?? 0;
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
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('navegacao.relatorios')} actions={<PeriodFilter value={periodKey} onChange={setPeriodKey} />} />

      <div className="flex flex-col gap-8">
        {/* Comissão do período num cartão escuro; atendimentos e média embaixo */}
        {loading ? (
          <Loading variant="destaque" label={t('profissional.rel.loading')} />
        ) : (
          <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
            <button
              type="button"
              onClick={() => goDetails('comissoes')}
              className="block w-full rounded-xl px-3 pb-3 pt-3 text-left transition hover:bg-white/5"
            >
              <span className="text-xs font-medium text-accent-bright">{t('profissional.rel.commissionReceived')}</span>
              <span key={revenue} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white">
                {moeda(revenue)}
              </span>
              {temCrescimento && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs text-white/70">
                  {growth > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  <span className="num font-semibold text-white">
                    {growth > 0 ? '+' : ''}
                    {growth.toFixed(1).replace('.', ',')}%
                  </span>
                  {t('profissional.rel.vsPrevious')}
                </span>
              )}
            </button>
            <div className="grid grid-cols-2 border-t border-white/10 pt-1">
              <Parte label={t('profissional.rel.completedAppts')} value={String(appointments)} onClick={() => goDetails('operacional')} />
              <Parte label={t('profissional.rel.avgCommission')} value={moeda(ticketMedio)} onClick={() => goDetails('comissoes')} />
            </div>
          </div>
        )}

        <section>
          <p className="eyebrow">{t('profissional.rel.byArea')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('profissional.rel.detailedReports')}</h2>
          <div className="flex flex-col gap-6">
            {Object.entries(grouped).map(([sectionKey, items]) => (
              <MenuList key={sectionKey} grupo={t(sectionKey)}>
                {items.map((r) => {
                  const Icon = r.icon;
                  return (
                    <MenuItem
                      key={r.id}
                      icone={<Icon />}
                      titulo={t(r.titleKey)}
                      descricao={t(r.descKey)}
                      onClick={() => goDetails(r.id)}
                    />
                  );
                })}
              </MenuList>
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
