import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  type ProfessionalCommissionReport,
  type ServiceSaleRow,
} from '@/repositories/reports';
import { RelatorioPrint, type PrintStat, type PrintTable } from '@/features/relatorios/RelatorioPrint';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { relabelFormasPagamento } from '@/utils/formaPagamento';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { useT, useI18n } from '@/i18n';
import { PeriodFilter, buildRange, type PeriodKey } from './_periodFilter';
import { CHART_PALETTE, COLOR_ACCENT, COLOR_DIVIDER, COLOR_INK_MUTED, COLOR_PRIMARY } from '@/theme/tokens';

const CATEGORY_TITLE_KEYS: Record<string, string> = {
  financeiro: 'report.financeiro.title',
  comissoes: 'report.comissoes.title',
  operacional: 'report.operacional.title',
  pico: 'report.pico.title',
  vendas_produtos: 'report.vendas_produtos.title',
  vendas_servicos: 'report.vendas_servicos.title',
};

/** Título curto na tela (o longo continua no PDF): já se está dentro de Relatórios. */
const CATEGORY_SHORT_KEYS: Record<string, string> = {
  financeiro: 'reldet.short.financeiro',
  comissoes: 'reldet.short.comissoes',
  operacional: 'reldet.short.operacional',
  pico: 'reldet.short.pico',
  vendas_produtos: 'reldet.short.vendas_produtos',
  vendas_servicos: 'reldet.short.vendas_servicos',
};

const CHART_COLORS = CHART_PALETTE;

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
      if (category === 'financeiro') {
        return { financial: await reportsRepo.getProfessionalFinancial(cId, uId, range) };
      }
      if (category === 'comissoes') {
        return { commission: await reportsRepo.getProfessionalCommissions(cId, uId, range) };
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
  const commission: ProfessionalCommissionReport | null = data?.commission ?? null;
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

    if (category === 'financeiro' && financial) {
      const tables: PrintTable[] = [
        { title: tr('reldet.fin.revenueByDay'), columns: [tr('common.data'), tr('common.faturamento')], rows: financial.grossByDay.map((d) => [shortDate(d.date), currency(d.value)]) },
        { title: tr('reldet.byService'), columns: [tr('common.servico'), tr('common.valor')], rows: entries(financial.grossByService) },
        { title: tr('reldet.byPayment'), columns: [tr('common.forma'), tr('common.valor')], rows: entries(relabelFormasPagamento(financial.grossByPaymentMethod)) },
      ];
      if (Object.keys(financial.grossByConvenio).length > 0) {
        tables.push({ title: tr('reldet.byConvenio'), columns: [tr('common.convenio'), tr('common.valor')], rows: entries(financial.grossByConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: tr('reldet.fin.grossGenerated'), value: currency(financial.totalGrossRevenue) },
          { label: tr('reldet.fin.paidAppointments'), value: String(financial.totalAppointments) },
          { label: tr('reldet.fin.avgTicket'), value: currency(ticketMedio(financial)) },
          { label: tr('reldet.fin.discounts'), value: currency(financial.totalDiscounts) },
        ],
        tables,
      };
    }
    if (category === 'comissoes' && commission) {
      const tables: PrintTable[] = [
        { title: tr('reldet.fin.commissionByDay'), columns: [tr('common.data'), tr('common.comissao')], rows: commission.porDia.map((d) => [shortDate(d.date), currency(d.value)]) },
        { title: tr('reldet.byService'), columns: [tr('common.servico'), tr('common.comissao')], rows: entries(commission.porServico) },
      ];
      if (Object.keys(commission.porProduto).length > 0) {
        tables.push({ title: tr('reldet.com.byProduct'), columns: [tr('common.produto'), tr('common.comissao')], rows: entries(commission.porProduto) });
      }
      return {
        titulo,
        stats: [
          { label: tr('reldet.com.total'), value: currency(commission.total) },
          { label: tr('reldet.com.fromAppointments'), value: currency(commission.atendimentos) },
          { label: tr('reldet.com.fromProducts'), value: currency(commission.produtos) },
          { label: tr('reldet.com.toReceive'), value: currency(commission.aReceber) },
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
  }, [category, financial, commission, operational, peak, serviceSales, productSales, tr, DIAS_SEMANA]);

  const handleExport = () => {
    try {
      if (category === 'financeiro' && financial) {
        downloadCsv(slug, [tr('common.data'), tr('common.faturamento')],
          financial.grossByDay.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'comissoes' && commission) {
        downloadCsv(slug, [tr('common.data'), tr('common.comissao')],
          commission.porDia.map((d) => [d.date, csvMoney(d.value)]));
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

  const curto = (iso: Date) => iso.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={() => navigate('/profissional/relatorios')}
        title={tr(CATEGORY_SHORT_KEYS[category] ?? 'reldet.fallbackTitle')}
      />

      {/* Período e exportar numa linha só */}
      <div className="mb-6 flex items-center gap-2">
        <PeriodFilter value={periodKey} onChange={setPeriodKey} />
        <span className="num min-w-0 flex-1 truncate text-sm text-ink-muted">
          {curto(range.start)} – {curto(range.end)}
        </span>
        {!loading && !error && (
          <button type="button" onClick={handleExport} className="icon-btn" aria-label={tr('reldet.exportCsv')} title={tr('reldet.exportCsv')}>
            <Download className="h-5 w-5" />
          </button>
        )}
        {!loading && !error && printData && (
          <button type="button" onClick={() => window.print()} className="icon-btn" aria-label={tr('reldet.exportPdf')} title={tr('reldet.exportPdf')}>
            <Printer className="h-5 w-5" />
          </button>
        )}
      </div>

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
      ) : category === 'financeiro' ? (
        <FinancialView report={financial} />
      ) : category === 'comissoes' ? (
        <CommissionView report={commission} />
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

// ====== Financeiro (o que ela gerou) =============================
function ticketMedio(r: ProfessionalFinancialReport) {
  return r.totalAppointments > 0 ? r.totalGrossRevenue / r.totalAppointments : 0;
}

function FinancialView({ report }: { report: ProfessionalFinancialReport | null }) {
  const tr = useT();
  if (!report) return <Loading />;
  const porForma = relabelFormasPagamento(report.grossByPaymentMethod);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('reldet.fin.grossGenerated')}
        value={currency(report.totalGrossRevenue)}
        partes={[
          { label: tr('reldet.com.fromAppointments'), value: String(report.totalAppointments) },
          { label: tr('reldet.fin.avgTicket'), value: currency(ticketMedio(report)) },
          { label: tr('reldet.fin.discounts'), value: currency(report.totalDiscounts) },
        ]}
      />

      <Secao eyebrow={tr('reldet.inPeriod')} titulo={tr('reldet.fin.evolution')}>
        {report.grossByDay.length === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={report.grossByDay.map((d) => ({ ...d, label: shortDate(d.date) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                <XAxis dataKey="label" stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} />
                <YAxis stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} width={40} />
                <Tooltip formatter={(v: number) => currency(v)} cursor={{ fill: COLOR_DIVIDER, opacity: 0.4 }} />
                <Bar dataKey="value" fill={COLOR_PRIMARY} radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('reldet.origin')} titulo={tr('reldet.byService')}>
        <Breakdown data={report.grossByService} format="currency" />
      </Secao>

      <Secao eyebrow={tr('reldet.received')} titulo={tr('reldet.byPayment')}>
        {/* Com uma forma só, o anel repete a lista: mostra só a lista. */}
        {Object.keys(porForma).length > 1 && (
          <Grafico className="mb-3">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  dataKey="value"
                  data={Object.entries(porForma).map(([name, value]) => ({ name, value }))}
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {Object.keys(porForma).map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => currency(v)} />
              </PieChart>
            </ResponsiveContainer>
          </Grafico>
        )}
        <Breakdown data={porForma} format="currency" />
      </Secao>

      {Object.keys(report.grossByConvenio).length > 0 && (
        <Secao eyebrow={tr('reldet.received')} titulo={tr('reldet.byConvenio')}>
          <Breakdown data={report.grossByConvenio} format="currency" />
        </Secao>
      )}
    </div>
  );
}

// ====== Comissões (o que ela ganha) ==============================
function CommissionView({ report }: { report: ProfessionalCommissionReport | null }) {
  const tr = useT();
  if (!report) return <Loading />;
  const temProdutos = Object.keys(report.porProduto).length > 0;
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('reldet.com.total')}
        value={currency(report.total)}
        partes={[
          { label: tr('reldet.com.fromAppointments'), value: currency(report.atendimentos) },
          { label: tr('reldet.com.fromProducts'), value: currency(report.produtos) },
          { label: tr('reldet.com.toReceive'), value: currency(report.aReceber) },
        ]}
      />

      <Secao eyebrow={tr('reldet.com.howEyebrow')} titulo={tr('reldet.com.howTitle')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <li className="flex items-baseline justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block text-base font-semibold text-primary">{tr('reldet.com.pctAppointments')}</span>
              <span className="block text-sm text-ink-muted">{tr('reldet.com.pctAppointmentsSub')}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{report.pctAtendimentos}%</span>
          </li>
          <li className="flex items-baseline justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block text-base font-semibold text-primary">{tr('reldet.com.pctProducts')}</span>
              <span className="block text-sm text-ink-muted">{tr('reldet.com.pctProductsSub')}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{report.pctProdutos}%</span>
          </li>
        </ul>
      </Secao>

      <Secao eyebrow={tr('reldet.inPeriod')} titulo={tr('reldet.com.byDayTitle')}>
        {report.porDia.length === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={report.porDia.map((d) => ({ ...d, label: shortDate(d.date) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                <XAxis dataKey="label" stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} />
                <YAxis stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} width={40} />
                <Tooltip formatter={(v: number) => currency(v)} cursor={{ fill: COLOR_DIVIDER, opacity: 0.4 }} />
                <Bar dataKey="value" fill={COLOR_PRIMARY} radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('reldet.origin')} titulo={tr('reldet.byService')}>
        <Breakdown data={report.porServico} format="currency" />
      </Secao>

      {temProdutos && (
        <Secao eyebrow={tr('reldet.origin')} titulo={tr('reldet.com.byProduct')}>
          <Breakdown data={report.porProduto} format="currency" />
        </Secao>
      )}

      <Secao eyebrow={tr('reldet.com.toReceiveEyebrow')} titulo={tr('reldet.com.toReceiveTitle')}>
        {report.aReceberQtd === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.com.nothingToReceive')} />
        ) : (
          <div className="rounded-2xl bg-bg-card px-4 py-3 shadow-card">
            <span className="num block text-2xl font-bold text-ink">{currency(report.aReceber)}</span>
            <span className="block text-sm text-ink-muted">
              {tr('reldet.com.toReceiveSub', { n: report.aReceberQtd, pct: report.pctAtendimentos })}
            </span>
          </div>
        )}
      </Secao>
    </div>
  );
}

// ====== Operacional ==============================================
function OperationalView({ report }: { report: OperationalReport | null }) {
  const tr = useT();
  if (!report) return <Loading />;
  const total = report.totalAgendamentos;
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('reldet.op.inPeriod')}
        value={String(total)}
        partes={[
          { label: tr('reldet.op.completed'), value: String(report.concluidos) },
          { label: tr('reldet.op.canceled'), value: String(report.cancelados) },
          { label: tr('reldet.op.noShows'), value: String(report.ausentes) },
        ]}
      />

      <Secao eyebrow={tr('reldet.op.howEyebrow')} titulo={tr('reldet.op.ratesTitle')}>
        {total === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <Taxa
              nome={tr('reldet.op.cancels')}
              detalhe={tr('reldet.op.ofTotal', { n: report.cancelados, total })}
              pct={report.cancelRate}
              cor="bg-status-error"
            />
            <Taxa
              nome={tr('reldet.op.noShows')}
              detalhe={tr('reldet.op.ofTotal', { n: report.ausentes, total })}
              pct={report.noShowRate}
              cor="bg-status-warning"
            />
          </ul>
        )}
      </Secao>

      <Secao eyebrow={tr('reldet.inPeriod')} titulo={tr('reldet.op.apptsByDay')}>
        {report.appointmentsByDay.length === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={report.appointmentsByDay.map((d) => ({ ...d, label: shortDate(d.date) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                <XAxis dataKey="label" stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} />
                <YAxis stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                <Tooltip cursor={{ fill: COLOR_DIVIDER, opacity: 0.4 }} />
                <Bar dataKey="value" name={tr('reldet.appointments')} fill={COLOR_PRIMARY} radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </Grafico>
        )}
      </Secao>
    </div>
  );
}

/** Linha de taxa: nome em verde, "n de total" em cinza, porcentagem e barra na cor do status. */
function Taxa({ nome, detalhe, pct, cor }: { nome: string; detalhe: string; pct: number; cor: string }) {
  const lang = useI18n((st) => st.lang);
  return (
    <li className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-base font-semibold text-primary">{nome}</span>
          <span className="block text-sm text-ink-muted">{detalhe}</span>
        </span>
        <span className="num shrink-0 text-base font-semibold text-ink">{pct.toLocaleString(lang, { maximumFractionDigits: 1 })}%</span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
        <div className={cn('h-full rounded-full', cor)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </li>
  );
}

// ====== Pico =====================================================
/** Nome do dia da semana por extenso (0 = domingo), no idioma da tela. */
function diaPorExtenso(weekday: number, lang: string) {
  const d = new Date(2026, 10, 1 + weekday); // 01/11/2026 é domingo
  // "terça-feira" vira "terça": cabe no cartão e se entende igual.
  const nome = d.toLocaleDateString(lang, { weekday: 'long' }).replace(/-feira$/, '');
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

function PeakTimeView({ report, diasSemana }: { report: PeakTimeReport | null; diasSemana: string[] }) {
  const tr = useT();
  const lang = useI18n((st) => st.lang);
  if (!report) return <Loading />;
  const hourly = report.hourlyData.filter((h) => h.count > 0);
  const total = hourly.reduce((acc, h) => acc + h.count, 0);
  const maxHora = Math.max(0, ...hourly.map((h) => h.count));
  const maxDia = Math.max(0, ...report.dailyData.map((d) => d.count));
  const horasPico = hourly.filter((h) => h.count === maxHora);
  const diasPico = maxDia > 0 ? report.dailyData.filter((d) => d.count === maxDia) : [];
  // Dourado só quando algo se destaca: se tudo empata, nenhuma barra é "a mais cheia".
  const destacaHora = horasPico.length < hourly.length;
  const destacaDia = diasPico.length < report.dailyData.filter((d) => d.count > 0).length;
  const fmtHora = (h: number) => `${String(h).padStart(2, '0')}h`;
  const valorHora =
    horasPico.length === 0 ? '—'
      : horasPico.length === 1 ? fmtHora(horasPico[0].hour)
        : tr('reldet.peak.tiedHours', { n: horasPico.length });
  const valorDia =
    diasPico.length === 0 ? '—'
      : diasPico.length <= 3
        ? new Intl.ListFormat(lang, { type: 'conjunction' }).format(
            diasPico.map((d, i) => (i === 0 ? diaPorExtenso(d.weekday, lang) : diaPorExtenso(d.weekday, lang).toLowerCase())),
          )
        : tr('reldet.peak.tiedDays', { n: diasPico.length });
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={horasPico.length > 1 ? tr('reldet.peak.busiestHours') : tr('reldet.peak.busiestHour')}
        value={valorHora}
        partes={[
          { label: diasPico.length > 1 ? tr('reldet.peak.busiestDays') : tr('reldet.peak.busiestDay'), value: valorDia },
          { label: tr('reldet.appointments'), value: String(total) },
        ]}
      />

      <Secao eyebrow={tr('reldet.peak.dayEyebrow')} titulo={tr('reldet.peak.byHour')}>
        {hourly.length === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={hourly.map((h) => ({ label: `${String(h.hour).padStart(2, '0')}h`, count: h.count }))}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                <XAxis dataKey="label" stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} />
                <YAxis stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                <Tooltip cursor={{ fill: COLOR_DIVIDER, opacity: 0.4 }} />
                <Bar dataKey="count" name={tr('reldet.appointments')} radius={[6, 6, 0, 0]} maxBarSize={36}>
                  {hourly.map((h) => (
                    <Cell key={h.hour} fill={destacaHora && h.count === maxHora ? COLOR_ACCENT : COLOR_PRIMARY} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-2 text-sm text-ink-muted">{tr(destacaHora ? 'reldet.peak.goldHint' : 'reldet.peak.tieHint')}</p>
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('reldet.peak.weekEyebrow')} titulo={tr('reldet.peak.byWeekday')}>
        {maxDia === 0 ? (
          <EmptyState variant="compact" title={tr('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={report.dailyData.map((d) => ({ label: diasSemana[d.weekday], count: d.count }))}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_DIVIDER} vertical={false} />
                <XAxis dataKey="label" stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} />
                <YAxis stroke={COLOR_INK_MUTED} tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                <Tooltip cursor={{ fill: COLOR_DIVIDER, opacity: 0.4 }} />
                <Bar dataKey="count" name={tr('reldet.appointments')} radius={[6, 6, 0, 0]} maxBarSize={36}>
                  {report.dailyData.map((d) => (
                    <Cell key={d.weekday} fill={destacaDia && d.count === maxDia ? COLOR_ACCENT : COLOR_PRIMARY} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-2 text-sm text-ink-muted">{tr(destacaDia ? 'reldet.peak.goldHint' : 'reldet.peak.tieHint')}</p>
          </Grafico>
        )}
      </Secao>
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
            <tr className="border-b border-divider text-left text-xs text-ink-muted">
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
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('reldet.prod.sold')}
        value={currency(totalRevenue)}
        partes={[
          { label: tr('reldet.prod.units'), value: String(totalQty) },
          { label: tr('reldet.com.total'), value: currency(totalCommission) },
        ]}
      />
      <Secao eyebrow={tr('reldet.prod.topEyebrow')} titulo={tr('reldet.com.byProduct')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.totalRevenue - a.totalRevenue)
            .map((r) => ({
              id: r.produtoId,
              nome: r.produtoNome,
              valor: r.totalRevenue,
              detalhe: tr('reldet.prod.rowDetail', { n: r.quantity, com: currency(r.totalCommission) }),
            }))}
        />
      </Secao>
    </div>
  );
}

/**
 * Lista de vendas (produtos ou serviços) em cartão único: nome em verde, detalhe em cinza
 * (quantidade e comissão), valor vendido à direita e barra de proporção. Substitui a tabela,
 * que vazava da tela no celular.
 */
function ListaVendas({ itens }: { itens: { id: string; nome: string; valor: number; detalhe: string }[] }) {
  const total = itens.reduce((acc, it) => acc + it.valor, 0);
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {itens.map((it, i) => (
        <li key={it.id} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-base font-semibold text-primary">{it.nome}</span>
              <span className="block text-sm text-ink-muted">{it.detalhe}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{currency(it.valor)}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
            <div
              className="h-full rounded-full"
              style={{
                width: `${total > 0 ? (it.valor / total) * 100 : 0}%`,
                background: CHART_COLORS[i % CHART_COLORS.length],
              }}
            />
          </div>
        </li>
      ))}
    </ul>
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
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
      <p className={`mt-1 num text-2xl font-bold ${tone ? TONE[tone] : 'text-primary'}`}>{value}</p>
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
  if (entries.length === 0) return <EmptyState variant="compact" title={tr('reldet.noData')} />;
  const total = entries.reduce((acc, [, v]) => acc + v, 0);
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {entries.map(([name, value], i) => (
        <li key={name} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-base font-semibold text-primary">{name}</span>
            <span className="num shrink-0 text-base font-semibold text-ink">
              {format === 'currency' ? currency(value) : value}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
            <div
              className="h-full rounded-full"
              style={{
                width: `${total > 0 ? (value / total) * 100 : 0}%`,
                background: CHART_COLORS[i % CHART_COLORS.length],
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Total do relatório no cartão escuro, com as partes embaixo (molde do Painel). */
function Destaque({ label, value, partes }: { label: string; value: string; partes: { label: string; value: string }[] }) {
  return (
    <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
      <div className="px-3 pb-3 pt-3">
        <span className="text-xs font-medium text-accent-bright">{label}</span>
        <span key={value} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white">{value}</span>
      </div>
      <div className={cn('grid border-t border-white/10 pt-1', partes.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {partes.map((p) => (
          <div key={p.label} className="px-3 py-2">
            <span className="block text-xs text-white/70">{p.label}</span>
            <span key={p.value} className="anim-swap num block text-base font-semibold text-white">{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Secao({ eyebrow, titulo, children }: { eyebrow: string; titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
      {children}
    </section>
  );
}

function Grafico({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('rounded-2xl bg-bg-card p-4 shadow-card', className)}>{children}</div>;
}

function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
