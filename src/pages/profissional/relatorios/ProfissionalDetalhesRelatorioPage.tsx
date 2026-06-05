import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import {
  reportsRepo,
  type OperationalReport,
  type PeakTimeReport,
  type ProductSaleRow,
  type ProfessionalFinancialReport,
  type ServiceSaleRow,
} from '@/repositories/reports';
import { RelatorioPrint, type PrintStat, type PrintTable } from '@/features/relatorios/RelatorioPrint';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';
import { relabelFormasPagamento } from '@/utils/formaPagamento';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { PeriodFilter, buildRange, type PeriodKey } from './_periodFilter';

const CATEGORY_TITLES: Record<string, string> = {
  financeiro: 'Relatório Financeiro',
  comissoes: 'Relatório de Comissões',
  operacional: 'Performance Operacional',
  pico: 'Horário de Pico',
  vendas_produtos: 'Vendas de Produtos',
  vendas_servicos: 'Vendas de Serviços',
};

const CHART_COLORS = ['#2F5E46', '#C7A36B', '#6E8F7B', '#1976D2', '#ED6C02', '#B00020'];

const DIAS_SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

export default function ProfissionalDetalhesRelatorioPage() {
  const navigate = useNavigate();
  const { category = '' } = useParams<{ category: string }>();
  const [searchParams] = useSearchParams();
  const { userId, clinicaAtivaId } = useAuth();
  const { nomeComercial, logoUrl } = useAppConfig();

  const initialPeriod = (searchParams.get('periodo') as PeriodKey) || 'mes_atual';
  const [periodKey, setPeriodKey] = useState<PeriodKey>(initialPeriod);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [financial, setFinancial] = useState<ProfessionalFinancialReport | null>(null);
  const [operational, setOperational] = useState<OperationalReport | null>(null);
  const [peak, setPeak] = useState<PeakTimeReport | null>(null);
  const [serviceSales, setServiceSales] = useState<ServiceSaleRow[]>([]);
  const [productSales, setProductSales] = useState<ProductSaleRow[]>([]);

  const range = useMemo(() => buildRange(periodKey), [periodKey]);
  const slug = `${category}_${range.start.toLocaleDateString('pt-BR')}-${range.end.toLocaleDateString('pt-BR')}`.replace(/\//g, '');
  const periodoLabel = `${range.start.toLocaleDateString('pt-BR')} a ${range.end.toLocaleDateString('pt-BR')}`;

  // Payload do PDF (print nativo → "Salvar como PDF").
  const printData = useMemo<{ titulo: string; stats: PrintStat[]; tables: PrintTable[] } | null>(() => {
    const titulo = CATEGORY_TITLES[category] ?? 'Relatório';
    const entries = (rec: Record<string, number>): (string | number)[][] =>
      Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, currency(v)]);

    if ((category === 'financeiro' || category === 'comissoes') && financial) {
      const comissaoMode = category === 'comissoes';
      const tables: PrintTable[] = [
        { title: comissaoMode ? 'Comissão por dia' : 'Faturamento por dia', columns: ['Data', comissaoMode ? 'Comissão' : 'Faturamento'], rows: financial.revenueByDay.map((d) => [shortDate(d.date), currency(d.value)]) },
        { title: 'Por serviço', columns: ['Serviço', 'Valor'], rows: entries(financial.revenueByService) },
        { title: 'Por forma de pagamento', columns: ['Forma', 'Valor'], rows: entries(relabelFormasPagamento(financial.revenueByPaymentMethod)) },
      ];
      if (Object.keys(financial.revenueByConvenio).length > 0) {
        tables.push({ title: 'Por convênio', columns: ['Convênio', 'Valor'], rows: entries(financial.revenueByConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: comissaoMode ? 'Comissão total' : 'Faturamento líquido', value: currency(financial.totalRevenue) },
          { label: 'Atendimentos pagos', value: String(financial.totalAppointments) },
          { label: 'Comissão média', value: currency(financial.averageTicket) },
        ],
        tables,
      };
    }
    if (category === 'operacional' && operational) {
      return {
        titulo,
        stats: [
          { label: 'Total', value: String(operational.totalAgendamentos) },
          { label: 'Concluídos', value: String(operational.concluidos) },
          { label: 'Cancelados', value: String(operational.cancelados) },
          { label: 'No-show', value: String(operational.ausentes) },
          { label: 'Taxa cancelamento', value: `${operational.cancelRate.toFixed(1)}%` },
          { label: 'Taxa no-show', value: `${operational.noShowRate.toFixed(1)}%` },
        ],
        tables: [
          { title: 'Atendimentos por dia', columns: ['Data', 'Atendimentos'], rows: operational.appointmentsByDay.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'pico' && peak) {
      return {
        titulo,
        stats: [],
        tables: [
          { title: 'Por hora do dia', columns: ['Hora', 'Atendimentos'], rows: peak.hourlyData.filter((h) => h.count > 0).map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]) },
          { title: 'Por dia da semana', columns: ['Dia', 'Atendimentos'], rows: peak.dailyData.map((d) => [DIAS_SEMANA[d.weekday], d.count]) },
        ],
      };
    }
    if (category === 'vendas_servicos' && serviceSales.length > 0) {
      const fat = serviceSales.reduce((a, r) => a + r.totalRevenue, 0);
      const com = serviceSales.reduce((a, r) => a + r.totalCommission, 0);
      const cnt = serviceSales.reduce((a, r) => a + r.count, 0);
      return {
        titulo,
        stats: [
          { label: 'Atendimentos', value: String(cnt) },
          { label: 'Faturamento', value: currency(fat) },
          { label: 'Comissão', value: currency(com) },
        ],
        tables: [
          { title: 'Serviços', columns: ['Serviço', 'Atendimentos', 'Faturamento', 'Comissão'], rows: serviceSales.map((r) => [r.servicoNome, r.count, currency(r.totalRevenue), currency(r.totalCommission)]) },
        ],
      };
    }
    if (category === 'vendas_produtos' && productSales.length > 0) {
      const fat = productSales.reduce((a, r) => a + r.totalRevenue, 0);
      const com = productSales.reduce((a, r) => a + r.totalCommission, 0);
      const qty = productSales.reduce((a, r) => a + r.quantity, 0);
      return {
        titulo,
        stats: [
          { label: 'Unidades', value: String(qty) },
          { label: 'Faturamento', value: currency(fat) },
          { label: 'Comissão', value: currency(com) },
        ],
        tables: [
          { title: 'Produtos', columns: ['Produto', 'Quantidade', 'Faturamento', 'Comissão'], rows: productSales.map((r) => [r.produtoNome, r.quantity, currency(r.totalRevenue), currency(r.totalCommission)]) },
        ],
      };
    }
    return null;
  }, [category, financial, operational, peak, serviceSales, productSales]);

  const handleExport = () => {
    try {
      if ((category === 'financeiro' || category === 'comissoes') && financial) {
        downloadCsv(slug, ['Data', category === 'comissoes' ? 'Comissão' : 'Faturamento'],
          financial.revenueByDay.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'vendas_servicos') {
        if (serviceSales.length === 0) return toast.error('Sem dados para exportar.');
        downloadCsv(slug, ['Serviço', 'Atendimentos', 'Faturamento', 'Comissão'],
          serviceSales.map((r) => [r.servicoNome, r.count, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'vendas_produtos') {
        if (productSales.length === 0) return toast.error('Sem dados para exportar.');
        downloadCsv(slug, ['Produto', 'Quantidade', 'Faturamento', 'Comissão'],
          productSales.map((r) => [r.produtoNome, r.quantity, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'operacional' && operational) {
        downloadCsv(slug, ['Data', 'Atendimentos'], operational.appointmentsByDay.map((d) => [d.date, d.value]));
      } else if (category === 'pico' && peak) {
        downloadCsv(slug, ['Hora', 'Atendimentos'], peak.hourlyData.map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]));
      } else {
        toast.error('Exportação indisponível para esta categoria.');
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao exportar.');
    }
  };

  useEffect(() => {
    if (!userId || !category || !clinicaAtivaId) return;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        if (category === 'financeiro' || category === 'comissoes') {
          setFinancial(await reportsRepo.getProfessionalFinancial(clinicaAtivaId, userId, range));
        } else if (category === 'operacional') {
          setOperational(await reportsRepo.getProfessionalOperational(clinicaAtivaId, userId, range));
        } else if (category === 'pico') {
          setPeak(await reportsRepo.getProfessionalPeakTime(clinicaAtivaId, userId, range));
        } else if (category === 'vendas_servicos') {
          setServiceSales(await reportsRepo.getProfessionalServiceSales(clinicaAtivaId, userId, range));
        } else if (category === 'vendas_produtos') {
          setProductSales(await reportsRepo.getProfessionalProductSales(clinicaAtivaId, userId, range));
        }
      } catch (e: any) {
        setError(e?.message ?? 'Erro ao carregar o relatório.');
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, category, range, clinicaAtivaId]);

  return (
    <div>
      <PageHeader
        title={CATEGORY_TITLES[category] ?? 'Relatório'}
        subtitle={`${range.start.toLocaleDateString('pt-BR')} – ${range.end.toLocaleDateString('pt-BR')}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter value={periodKey} onChange={setPeriodKey} />
            {!loading && !error && (
              <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={handleExport}>
                Exportar CSV
              </Button>
            )}
            {!loading && !error && printData && (
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                Exportar PDF
              </Button>
            )}
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/profissional/relatorios')}
            >
              Voltar
            </Button>
          </div>
        }
      />

      {loading ? (
        <Loading />
      ) : error ? (
        <EmptyState
          title="Erro ao carregar o relatório"
          description={error}
          action={
            <Button onClick={() => setPeriodKey((k) => k)} variant="outline">
              Tentar novamente
            </Button>
          }
        />
      ) : category === 'financeiro' || category === 'comissoes' ? (
        <FinancialView report={financial} commissionMode={category === 'comissoes'} />
      ) : category === 'operacional' ? (
        <OperationalView report={operational} />
      ) : category === 'pico' ? (
        <PeakTimeView report={peak} />
      ) : category === 'vendas_servicos' ? (
        <ServiceSalesView rows={serviceSales} />
      ) : category === 'vendas_produtos' ? (
        <ProductSalesView rows={productSales} />
      ) : (
        <EmptyState title="Relatório não encontrado" />
      )}

      {printData && (
        <RelatorioPrint
          titulo={printData.titulo}
          periodoLabel={periodoLabel}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          stats={printData.stats}
          tables={printData.tables}
        />
      )}
    </div>
  );
}

// ====== Financeiro / Comissões ===================================
function FinancialView({
  report,
  commissionMode,
}: {
  report: ProfessionalFinancialReport | null;
  commissionMode: boolean;
}) {
  if (!report) return <Loading />;
  const totalLabel = commissionMode ? 'Comissão Total' : 'Faturamento Líquido (Comissão)';
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={totalLabel} value={currency(report.totalRevenue)} />
        <Stat label="Atendimentos pagos" value={String(report.totalAppointments)} />
        <Stat label="Comissão média" value={currency(report.averageTicket)} />
      </div>

      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">Evolução no período</h3>
        {report.revenueByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem dados no período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={report.revenueByDay.map((d) => ({ ...d, label: shortDate(d.date) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis dataKey="label" stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: number) => currency(v)} />
              <Line type="monotone" dataKey="value" stroke="#2F5E46" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">Por serviço</h3>
          <Breakdown data={report.revenueByService} format="currency" />
        </Card>
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">Por forma de pagamento</h3>
          {Object.keys(report.revenueByPaymentMethod).length === 0 ? (
            <p className="text-sm text-ink-muted">Sem dados.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  dataKey="value"
                  data={Object.entries(relabelFormasPagamento(report.revenueByPaymentMethod)).map(([name, value]) => ({
                    name,
                    value,
                  }))}
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {Object.keys(report.revenueByPaymentMethod).map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => currency(v)} />
              </PieChart>
            </ResponsiveContainer>
          )}
          <Breakdown data={relabelFormasPagamento(report.revenueByPaymentMethod)} format="currency" />
        </Card>
      </div>

      {Object.keys(report.revenueByConvenio).length > 0 && (
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">Por convênio</h3>
          <Breakdown data={report.revenueByConvenio} format="currency" />
        </Card>
      )}
    </div>
  );
}

// ====== Operacional ==============================================
function OperationalView({ report }: { report: OperationalReport | null }) {
  if (!report) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total" value={String(report.totalAgendamentos)} />
        <Stat label="Concluídos" value={String(report.concluidos)} tone="success" />
        <Stat label="Cancelados" value={String(report.cancelados)} tone="error" />
        <Stat label="No-show" value={String(report.ausentes)} tone="warning" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Stat label="Taxa de cancelamento" value={`${report.cancelRate.toFixed(1)}%`} tone="error" />
        <Stat label="Taxa de no-show" value={`${report.noShowRate.toFixed(1)}%`} tone="warning" />
      </div>
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">Atendimentos por dia</h3>
        {report.appointmentsByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem dados no período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={report.appointmentsByDay.map((d) => ({ ...d, label: shortDate(d.date) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis dataKey="label" stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" fill="#2F5E46" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>
    </div>
  );
}

// ====== Pico =====================================================
function PeakTimeView({ report }: { report: PeakTimeReport | null }) {
  if (!report) return <Loading />;
  const hourly = report.hourlyData.filter((h) => h.count > 0);
  return (
    <div className="space-y-6">
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">Por hora do dia</h3>
        {hourly.length === 0 ? (
          <p className="text-sm text-ink-muted">Sem dados no período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={hourly.map((h) => ({ label: `${String(h.hour).padStart(2, '0')}h`, count: h.count }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis dataKey="label" stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#C7A36B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">Por dia da semana</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart
            data={report.dailyData.map((d) => ({ label: DIAS_SEMANA[d.weekday], count: d.count, revenue: d.revenue }))}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
            <XAxis dataKey="label" stroke="#6E8F7B" tick={{ fontSize: 11 }} />
            <YAxis stroke="#6E8F7B" tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="count" fill="#2F5E46" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}

// ====== Vendas de Serviços =======================================
function ServiceSalesView({ rows }: { rows: ServiceSaleRow[] }) {
  if (rows.length === 0) return <EmptyState title="Sem vendas de serviços no período." />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label="Atendimentos" value={String(totalCount)} />
        <Stat label="Faturamento bruto" value={currency(totalRevenue)} />
        <Stat label="Comissão total" value={currency(totalCommission)} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">Serviço</th>
              <th className="px-4 py-3 text-right">Atendimentos</th>
              <th className="px-4 py-3 text-right">Faturamento</th>
              <th className="px-4 py-3 text-right">Comissão</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.servicoId} className="border-b border-divider last:border-b-0">
                <td className="px-4 py-3 font-semibold text-primary">{r.servicoNome}</td>
                <td className="px-4 py-3 text-right">{r.count}</td>
                <td className="px-4 py-3 text-right">{currency(r.totalRevenue)}</td>
                <td className="px-4 py-3 text-right font-bold text-accent">{currency(r.totalCommission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ====== Vendas de Produtos =======================================
function ProductSalesView({ rows }: { rows: ProductSaleRow[] }) {
  if (rows.length === 0) return <EmptyState title="Sem vendas de produtos no período." />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantity, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label="Unidades" value={String(totalQty)} />
        <Stat label="Faturamento" value={currency(totalRevenue)} />
        <Stat label="Comissão total" value={currency(totalCommission)} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3 text-right">Quantidade</th>
              <th className="px-4 py-3 text-right">Faturamento</th>
              <th className="px-4 py-3 text-right">Comissão</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.produtoId} className="border-b border-divider last:border-b-0">
                <td className="px-4 py-3 font-semibold text-primary">{r.produtoNome}</td>
                <td className="px-4 py-3 text-right">{r.quantity}</td>
                <td className="px-4 py-3 text-right">{currency(r.totalRevenue)}</td>
                <td className="px-4 py-3 text-right font-bold text-accent">{currency(r.totalCommission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ====== Helpers UI ===============================================
function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'error' | 'warning';
}) {
  const TONE: Record<string, string> = {
    success: 'text-status-success',
    error: 'text-status-error',
    warning: 'text-status-warning',
  };
  return (
    <Card>
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl font-bold ${tone ? TONE[tone] : 'text-primary'}`}>{value}</p>
    </Card>
  );
}

function Breakdown({
  data,
  format,
}: {
  data: Record<string, number>;
  format: 'currency' | 'number';
}) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="text-sm text-ink-muted">Sem dados.</p>;
  const total = entries.reduce((acc, [, v]) => acc + v, 0);
  return (
    <ul className="divide-y divide-divider">
      {entries.map(([name, value], i) => (
        <li key={name} className="flex items-center justify-between gap-2 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink">{name}</p>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-divider">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${total > 0 ? (value / total) * 100 : 0}%`,
                  background: CHART_COLORS[i % CHART_COLORS.length],
                }}
              />
            </div>
          </div>
          <span className="font-bold text-primary">
            {format === 'currency' ? currency(value) : value}
          </span>
        </li>
      ))}
    </ul>
  );
}

function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
