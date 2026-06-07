import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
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
import { useT, useI18n } from '@/i18n';
import { PeriodFilter, buildRange, type PeriodKey } from './_periodFilter';

const CATEGORY_TITLE_KEYS: Record<string, string> = {
  financeiro: 'report.financeiro.title',
  comissoes: 'report.comissoes.title',
  operacional: 'report.operacional.title',
  pico: 'report.pico.title',
  vendas_produtos: 'report.vendas_produtos.title',
  vendas_servicos: 'report.vendas_servicos.title',
};

const CHART_COLORS = ['#2F5E46', '#C7A36B', '#6E8F7B', '#1976D2', '#ED6C02', '#B00020'];

/** Rótulos curtos dos dias da semana (0 = domingo), localizados e em maiúsculas. */
function weekdayShortLabels(lang: string) {
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' }).toUpperCase(),
  );
}

export default function ProfissionalDetalhesRelatorioPage() {
  const navigate = useNavigate();
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { category = '' } = useParams<{ category: string }>();
  const [searchParams] = useSearchParams();
  const { userId, clinicaAtivaId } = useAuth();
  const { nomeComercial, logoUrl } = useAppConfig();
  const DIAS_SEMANA = useMemo(() => weekdayShortLabels(lang), [lang]);

  const initialPeriod = (searchParams.get('periodo') as PeriodKey) || 'mes_atual';
  const [periodKey, setPeriodKey] = useState<PeriodKey>(initialPeriod);

  const range = useMemo(() => buildRange(periodKey), [periodKey]);

  const { data, isLoading: loading, error, refetch } = useQuery({
    queryKey: ['prof', 'relatorio', category, clinicaAtivaId, userId, periodKey],
    enabled: !!userId && !!clinicaAtivaId && !!category,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const uId = userId as string;
      if (category === 'financeiro' || category === 'comissoes') {
        return { financial: await reportsRepo.getProfessionalFinancial(cId, uId, range) };
      }
      if (category === 'operacional') {
        return { operational: await reportsRepo.getProfessionalOperational(cId, uId, range) };
      }
      if (category === 'pico') {
        return { peak: await reportsRepo.getProfessionalPeakTime(cId, uId, range) };
      }
      if (category === 'vendas_servicos') {
        return { serviceSales: await reportsRepo.getProfessionalServiceSales(cId, uId, range) };
      }
      if (category === 'vendas_produtos') {
        return { productSales: await reportsRepo.getProfessionalProductSales(cId, uId, range) };
      }
      return {};
    },
  });

  const financial: ProfessionalFinancialReport | null = data?.financial ?? null;
  const operational: OperationalReport | null = data?.operational ?? null;
  const peak: PeakTimeReport | null = data?.peak ?? null;
  const serviceSales: ServiceSaleRow[] = useMemo(() => data?.serviceSales ?? [], [data]);
  const productSales: ProductSaleRow[] = useMemo(() => data?.productSales ?? [], [data]);
  const errorMsg = error ? (error as Error)?.message ?? tr('reldet.loadError') : null;
  const slug = `${category}_${range.start.toLocaleDateString('pt-BR')}-${range.end.toLocaleDateString('pt-BR')}`.replace(/\//g, '');
  const periodoLabel = `${range.start.toLocaleDateString(lang)} – ${range.end.toLocaleDateString(lang)}`;

  // Payload do PDF (print nativo → "Salvar como PDF").
  const printData = useMemo<{ titulo: string; stats: PrintStat[]; tables: PrintTable[] } | null>(() => {
    const titulo = tr(CATEGORY_TITLE_KEYS[category] ?? 'reldet.fallbackTitle');
    const entries = (rec: Record<string, number>): (string | number)[][] =>
      Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, currency(v)]);

    if ((category === 'financeiro' || category === 'comissoes') && financial) {
      const comissaoMode = category === 'comissoes';
      const tables: PrintTable[] = [
        { title: comissaoMode ? tr('reldet.fin.commissionByDay') : tr('reldet.fin.revenueByDay'), columns: [tr('common.data'), comissaoMode ? tr('common.comissao') : tr('common.faturamento')], rows: financial.revenueByDay.map((d) => [shortDate(d.date), currency(d.value)]) },
        { title: tr('reldet.byService'), columns: [tr('common.servico'), tr('common.valor')], rows: entries(financial.revenueByService) },
        { title: tr('reldet.byPayment'), columns: [tr('common.forma'), tr('common.valor')], rows: entries(relabelFormasPagamento(financial.revenueByPaymentMethod)) },
      ];
      if (Object.keys(financial.revenueByConvenio).length > 0) {
        tables.push({ title: tr('reldet.byConvenio'), columns: [tr('common.convenio'), tr('common.valor')], rows: entries(financial.revenueByConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: comissaoMode ? tr('reldet.svc.totalCommission') : tr('reldet.fin.netRevenueShort'), value: currency(financial.totalRevenue) },
          { label: tr('reldet.fin.paidAppointments'), value: String(financial.totalAppointments) },
          { label: tr('reldet.fin.avgCommission'), value: currency(financial.averageTicket) },
        ],
        tables,
      };
    }
    if (category === 'operacional' && operational) {
      return {
        titulo,
        stats: [
          { label: tr('reldet.op.total'), value: String(operational.totalAgendamentos) },
          { label: tr('reldet.op.completed'), value: String(operational.concluidos) },
          { label: tr('reldet.op.canceled'), value: String(operational.cancelados) },
          { label: tr('reldet.noShow'), value: String(operational.ausentes) },
          { label: tr('reldet.op.cancelRateShort'), value: `${operational.cancelRate.toFixed(1)}%` },
          { label: tr('reldet.op.noShowRateShort'), value: `${operational.noShowRate.toFixed(1)}%` },
        ],
        tables: [
          { title: tr('reldet.op.apptsByDay'), columns: [tr('common.data'), tr('reldet.appointments')], rows: operational.appointmentsByDay.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'pico' && peak) {
      return {
        titulo,
        stats: [],
        tables: [
          { title: tr('reldet.peak.byHour'), columns: [tr('common.hora'), tr('reldet.appointments')], rows: peak.hourlyData.filter((h) => h.count > 0).map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]) },
          { title: tr('reldet.peak.byWeekday'), columns: [tr('common.dia'), tr('reldet.appointments')], rows: peak.dailyData.map((d) => [DIAS_SEMANA[d.weekday], d.count]) },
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
          { label: tr('reldet.appointments'), value: String(cnt) },
          { label: tr('common.faturamento'), value: currency(fat) },
          { label: tr('common.comissao'), value: currency(com) },
        ],
        tables: [
          { title: tr('reldet.svc.tableTitle'), columns: [tr('common.servico'), tr('reldet.appointments'), tr('common.faturamento'), tr('common.comissao')], rows: serviceSales.map((r) => [r.servicoNome, r.count, currency(r.totalRevenue), currency(r.totalCommission)]) },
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
          { label: tr('reldet.prod.units'), value: String(qty) },
          { label: tr('common.faturamento'), value: currency(fat) },
          { label: tr('common.comissao'), value: currency(com) },
        ],
        tables: [
          { title: tr('reldet.prod.tableTitle'), columns: [tr('common.produto'), tr('common.quantidade'), tr('common.faturamento'), tr('common.comissao')], rows: productSales.map((r) => [r.produtoNome, r.quantity, currency(r.totalRevenue), currency(r.totalCommission)]) },
        ],
      };
    }
    return null;
  }, [category, financial, operational, peak, serviceSales, productSales, tr, DIAS_SEMANA]);

  const handleExport = () => {
    try {
      if ((category === 'financeiro' || category === 'comissoes') && financial) {
        downloadCsv(slug, [tr('common.data'), category === 'comissoes' ? tr('common.comissao') : tr('common.faturamento')],
          financial.revenueByDay.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'vendas_servicos') {
        if (serviceSales.length === 0) return toast.error(tr('reldet.noExportData'));
        downloadCsv(slug, [tr('common.servico'), tr('reldet.appointments'), tr('common.faturamento'), tr('common.comissao')],
          serviceSales.map((r) => [r.servicoNome, r.count, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'vendas_produtos') {
        if (productSales.length === 0) return toast.error(tr('reldet.noExportData'));
        downloadCsv(slug, [tr('common.produto'), tr('common.quantidade'), tr('common.faturamento'), tr('common.comissao')],
          productSales.map((r) => [r.produtoNome, r.quantity, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'operacional' && operational) {
        downloadCsv(slug, [tr('common.data'), tr('reldet.appointments')], operational.appointmentsByDay.map((d) => [d.date, d.value]));
      } else if (category === 'pico' && peak) {
        downloadCsv(slug, [tr('common.hora'), tr('reldet.appointments')], peak.hourlyData.map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]));
      } else {
        toast.error(tr('reldet.exportUnavailable'));
      }
    } catch (e: any) {
      toast.error(e?.message ?? tr('reldet.exportError'));
    }
  };

  return (
    <div>
      <PageHeader
        title={tr(CATEGORY_TITLE_KEYS[category] ?? 'reldet.fallbackTitle')}
        subtitle={`${range.start.toLocaleDateString(lang)} – ${range.end.toLocaleDateString(lang)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter value={periodKey} onChange={setPeriodKey} />
            {!loading && !error && (
              <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={handleExport}>
                {tr('reldet.exportCsv')}
              </Button>
            )}
            {!loading && !error && printData && (
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                {tr('reldet.exportPdf')}
              </Button>
            )}
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/profissional/relatorios')}
            >
              {tr('common.voltar')}
            </Button>
          </div>
        }
      />

      {loading ? (
        <Loading />
      ) : errorMsg ? (
        <EmptyState
          title={tr('reldet.errorTitle')}
          description={errorMsg}
          action={
            <Button onClick={() => refetch()} variant="outline">
              {tr('common.tryAgain')}
            </Button>
          }
        />
      ) : category === 'financeiro' || category === 'comissoes' ? (
        <FinancialView report={financial} commissionMode={category === 'comissoes'} />
      ) : category === 'operacional' ? (
        <OperationalView report={operational} />
      ) : category === 'pico' ? (
        <PeakTimeView report={peak} diasSemana={DIAS_SEMANA} />
      ) : category === 'vendas_servicos' ? (
        <ServiceSalesView rows={serviceSales} />
      ) : category === 'vendas_produtos' ? (
        <ProductSalesView rows={productSales} />
      ) : (
        <EmptyState title={tr('reldet.notFound')} />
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
  const tr = useT();
  if (!report) return <Loading />;
  const totalLabel = commissionMode ? tr('reldet.fin.commissionTotal') : tr('reldet.fin.netRevenue');
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={totalLabel} value={currency(report.totalRevenue)} />
        <Stat label={tr('reldet.fin.paidAppointments')} value={String(report.totalAppointments)} />
        <Stat label={tr('reldet.fin.avgCommission')} value={currency(report.averageTicket)} />
      </div>

      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.fin.evolution')}</h3>
        {report.revenueByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">{tr('reldet.noDataPeriod')}</p>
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
          <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.byService')}</h3>
          <Breakdown data={report.revenueByService} format="currency" />
        </Card>
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.byPayment')}</h3>
          {Object.keys(report.revenueByPaymentMethod).length === 0 ? (
            <p className="text-sm text-ink-muted">{tr('reldet.noData')}</p>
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
          <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.byConvenio')}</h3>
          <Breakdown data={report.revenueByConvenio} format="currency" />
        </Card>
      )}
    </div>
  );
}

// ====== Operacional ==============================================
function OperationalView({ report }: { report: OperationalReport | null }) {
  const tr = useT();
  if (!report) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={tr('reldet.op.total')} value={String(report.totalAgendamentos)} />
        <Stat label={tr('reldet.op.completed')} value={String(report.concluidos)} tone="success" />
        <Stat label={tr('reldet.op.canceled')} value={String(report.cancelados)} tone="error" />
        <Stat label={tr('reldet.noShow')} value={String(report.ausentes)} tone="warning" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Stat label={tr('reldet.op.cancelRate')} value={`${report.cancelRate.toFixed(1)}%`} tone="error" />
        <Stat label={tr('reldet.op.noShowRate')} value={`${report.noShowRate.toFixed(1)}%`} tone="warning" />
      </div>
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.op.apptsByDay')}</h3>
        {report.appointmentsByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">{tr('reldet.noDataPeriod')}</p>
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
function PeakTimeView({ report, diasSemana }: { report: PeakTimeReport | null; diasSemana: string[] }) {
  const tr = useT();
  if (!report) return <Loading />;
  const hourly = report.hourlyData.filter((h) => h.count > 0);
  return (
    <div className="space-y-6">
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.peak.byHour')}</h3>
        {hourly.length === 0 ? (
          <p className="text-sm text-ink-muted">{tr('reldet.noDataPeriod')}</p>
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
        <h3 className="mb-3 font-display text-lg text-primary">{tr('reldet.peak.byWeekday')}</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart
            data={report.dailyData.map((d) => ({ label: diasSemana[d.weekday], count: d.count, revenue: d.revenue }))}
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
  const tr = useT();
  if (rows.length === 0) return <EmptyState title={tr('reldet.svc.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={tr('reldet.appointments')} value={String(totalCount)} />
        <Stat label={tr('reldet.svc.grossRevenue')} value={currency(totalRevenue)} />
        <Stat label={tr('reldet.svc.totalCommission')} value={currency(totalCommission)} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">{tr('common.servico')}</th>
              <th className="px-4 py-3 text-right">{tr('reldet.appointments')}</th>
              <th className="px-4 py-3 text-right">{tr('common.faturamento')}</th>
              <th className="px-4 py-3 text-right">{tr('common.comissao')}</th>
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
  const tr = useT();
  if (rows.length === 0) return <EmptyState title={tr('reldet.prod.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantity, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={tr('reldet.prod.units')} value={String(totalQty)} />
        <Stat label={tr('common.faturamento')} value={currency(totalRevenue)} />
        <Stat label={tr('reldet.svc.totalCommission')} value={currency(totalCommission)} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">{tr('common.produto')}</th>
              <th className="px-4 py-3 text-right">{tr('common.quantidade')}</th>
              <th className="px-4 py-3 text-right">{tr('common.faturamento')}</th>
              <th className="px-4 py-3 text-right">{tr('common.comissao')}</th>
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
  const tr = useT();
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="text-sm text-ink-muted">{tr('reldet.noData')}</p>;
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
