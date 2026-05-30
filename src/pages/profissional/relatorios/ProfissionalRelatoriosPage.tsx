import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { reportsRepo } from '@/repositories/reports';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { PeriodFilter, buildRange, type PeriodKey } from './_periodFilter';

const REPORTS: {
  id: string;
  section: 'Financeiro' | 'Operacional' | 'Vendas';
  title: string;
  description: string;
  icon: React.ComponentType<any>;
}[] = [
  {
    id: 'financeiro',
    section: 'Financeiro',
    title: 'Relatório Financeiro',
    description: 'Detalhamento de faturamento e margens no período.',
    icon: Wallet,
  },
  {
    id: 'comissoes',
    section: 'Financeiro',
    title: 'Relatório de Comissões',
    description: 'Cálculo detalhado das suas comissões no período.',
    icon: PiggyBank,
  },
  {
    id: 'operacional',
    section: 'Operacional',
    title: 'Performance Operacional',
    description: 'Taxa de ocupação, cancelamentos e no-shows.',
    icon: Activity,
  },
  {
    id: 'pico',
    section: 'Operacional',
    title: 'Horário de Pico',
    description: 'Seus horários e dias com maior volume.',
    icon: Clock,
  },
  {
    id: 'vendas_produtos',
    section: 'Vendas',
    title: 'Vendas de Produtos',
    description: 'Produtos vendidos por você no período.',
    icon: ShoppingBag,
  },
  {
    id: 'vendas_servicos',
    section: 'Vendas',
    title: 'Vendas de Serviços',
    description: 'Serviços realizados e faturamento por atendimento.',
    icon: BarChart3,
  },
];

export default function ProfissionalRelatoriosPage() {
  const { userId, clinicaAtivaId } = useAuth();
  const navigate = useNavigate();
  const [periodKey, setPeriodKey] = useState<PeriodKey>('mes_atual');
  const [loading, setLoading] = useState(true);
  const [revenue, setRevenue] = useState(0);
  const [appointments, setAppointments] = useState(0);
  const [averageTicket, setAverageTicket] = useState(0);
  const [growth, setGrowth] = useState(0);

  useEffect(() => {
    if (!userId || !clinicaAtivaId) return;
    const range = buildRange(periodKey);
    setLoading(true);
    (async () => {
      try {
        const [fin, op] = await Promise.all([
          reportsRepo.getProfessionalFinancial(clinicaAtivaId, userId, range),
          reportsRepo.getProfessionalOperational(clinicaAtivaId, userId, range),
        ]);
        setRevenue(fin.totalRevenue);
        setAppointments(op.concluidos);
        setAverageTicket(fin.averageTicket);
        setGrowth(fin.revenueGrowth);
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar relatórios.');
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, periodKey, clinicaAtivaId]);

  const goDetails = (cat: string) => {
    navigate(`/profissional/relatorios/detalhes/${cat}?periodo=${periodKey}`);
  };

  const grouped = REPORTS.reduce<Record<string, typeof REPORTS>>((acc, r) => {
    (acc[r.section] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader
        title="Meu Desempenho"
        subtitle="Seus indicadores e relatórios detalhados"
        actions={<PeriodFilter value={periodKey} onChange={setPeriodKey} />}
      />

      {/* Summary cards */}
      {loading ? (
        <Loading label="Carregando indicadores..." />
      ) : (
        <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
          <SummaryCard
            title="Comissão recebida"
            value={currency(revenue)}
            icon={<DollarSign className="h-5 w-5" />}
            trendLabel="no período"
            growth={growth}
          />
          <SummaryCard
            title="Atendimentos"
            value={String(appointments)}
            icon={<CalendarDays className="h-5 w-5" />}
            trendLabel="concluídos"
          />
          <SummaryCard
            title="Comissão média"
            value={currency(averageTicket)}
            icon={<Wallet className="h-5 w-5" />}
            trendLabel="por atendimento"
          />
        </div>
      )}

      <div className="mb-2">
        <h2 className="font-display text-2xl font-bold text-primary">Relatórios detalhados</h2>
        <p className="text-sm text-ink-muted">Selecione uma área para visualizar métricas avançadas.</p>
      </div>

      <div className="space-y-6">
        {Object.entries(grouped).map(([section, items]) => (
          <div key={section}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-accent">
              {section}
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
                      <p className="font-display text-base font-bold text-primary">{r.title}</p>
                      <p className="text-xs text-ink-muted">{r.description}</p>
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
