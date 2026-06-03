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
  Users,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { reportsRepo } from '@/repositories/reports';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import {
  PeriodFilter,
  buildRange,
  type PeriodKey,
} from '@/pages/profissional/relatorios/_periodFilter';

const REPORTS: {
  id: string;
  section: string;
  title: string;
  description: string;
  icon: React.ComponentType<any>;
}[] = [
  {
    id: 'financeiro',
    section: 'Financeiro',
    title: 'Relatório Financeiro',
    description: 'Receita, descontos, margens e crescimento.',
    icon: Wallet,
  },
  {
    id: 'comissoes',
    section: 'Financeiro',
    title: 'Comissões de atendimentos',
    description: 'Repasse por profissional e % (com faixas por período).',
    icon: PiggyBank,
  },
  {
    id: 'comissoes_produtos',
    section: 'Financeiro',
    title: 'Comissões de produtos',
    description: 'Repasse das vendas de produtos por profissional e %.',
    icon: ShoppingBag,
  },
  {
    id: 'operacional',
    section: 'Operacional',
    title: 'Performance Operacional',
    description: 'Cancelamentos, no-shows e taxa de ocupação.',
    icon: Activity,
  },
  {
    id: 'pico',
    section: 'Operacional',
    title: 'Horário de Pico',
    description: 'Dias e horários com maior volume.',
    icon: Clock,
  },
  {
    id: 'clientes',
    section: 'Clientes',
    title: 'Clientes',
    description: 'Aquisição, retenção e recorrência.',
    icon: Users,
  },
  {
    id: 'vendas_produtos',
    section: 'Vendas',
    title: 'Vendas de Produtos',
    description: 'Top produtos por receita e quantidade.',
    icon: ShoppingBag,
  },
  {
    id: 'vendas_servicos',
    section: 'Vendas',
    title: 'Vendas de Serviços',
    description: 'Top serviços por receita.',
    icon: BarChart3,
  },
];

export default function AdminRelatoriosPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [periodKey, setPeriodKey] = useState<PeriodKey>('mes_atual');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [loading, setLoading] = useState(true);
  const [revenue, setRevenue] = useState(0);
  const [revenueProdutos, setRevenueProdutos] = useState(0);
  const [appointments, setAppointments] = useState(0);
  const [averageTicket, setAverageTicket] = useState(0);
  const [growth, setGrowth] = useState(0);
  const [novos, setNovos] = useState(0);

  useEffect(() => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    if (periodKey === 'personalizado' && (!customStart || !customEnd)) {
      setLoading(false);
      return;
    }
    const range = buildRange(periodKey, customStart, customEnd);
    setLoading(true);
    (async () => {
      try {
        const [fin, op, clients, produtos] = await Promise.all([
          reportsRepo.getAdminFinancial(clinicaAtivaId, range),
          reportsRepo.getAdminOperational(clinicaAtivaId, range),
          reportsRepo.getAdminClientReport(clinicaAtivaId, range),
          reportsRepo.getAdminProductSales(clinicaAtivaId, range),
        ]);
        setRevenue(fin.totalRevenue);
        setRevenueProdutos(produtos.reduce((acc, r) => acc + r.totalRevenue, 0));
        setAppointments(op.concluidos);
        setAverageTicket(fin.averageTicket);
        setGrowth(fin.revenueGrowth);
        setNovos(clients.newPatients);
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar relatórios.');
      } finally {
        setLoading(false);
      }
    })();
  }, [periodKey, customStart, customEnd, clinicaAtivaId]);

  const goDetails = (cat: string) => {
    const extra = periodKey === 'personalizado' ? `&ini=${customStart}&fim=${customEnd}` : '';
    navigate(`/admin/reports-admin/detalhes/${cat}?periodo=${periodKey}${extra}`);
  };

  const grouped = REPORTS.reduce<Record<string, typeof REPORTS>>((acc, r) => {
    (acc[r.section] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader
        title="Relatórios"
        subtitle="Visão consolidada da clínica"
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
              title="Faturamento total"
              value={currency(revenue + revenueProdutos)}
              icon={<DollarSign className="h-5 w-5" />}
              trendLabel="procedimentos + produtos"
            />
            <SummaryCard
              title="Fat. Procedimentos"
              value={currency(revenue)}
              icon={<CalendarDays className="h-5 w-5" />}
              trendLabel="no período"
              growth={growth}
            />
            <SummaryCard
              title="Fat. Produtos"
              value={currency(revenueProdutos)}
              icon={<ShoppingBag className="h-5 w-5" />}
              trendLabel="no período"
            />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            <SummaryCard
              title="Atendimentos"
              value={String(appointments)}
              icon={<CalendarDays className="h-5 w-5" />}
              trendLabel="concluídos"
            />
            <SummaryCard
              title="Ticket médio"
              value={currency(averageTicket)}
              icon={<Wallet className="h-5 w-5" />}
              trendLabel="por atendimento"
            />
            <SummaryCard
              title="Novos clientes"
              value={String(novos)}
              icon={<Users className="h-5 w-5" />}
              trendLabel="no período"
            />
          </div>
        </>
      )}

      <div className="mb-2">
        <h2 className="font-display text-2xl font-bold text-primary">Relatórios detalhados</h2>
        <p className="text-sm text-ink-muted">Selecione uma área para visualizar gráficos e tabelas.</p>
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
