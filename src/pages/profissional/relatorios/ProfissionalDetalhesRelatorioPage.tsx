import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { GraficoBarras, GraficoRosca } from '@/components/charts/Graficos';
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
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';
import { relabelFormasPagamento } from '@/utils/formaPagamento';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { useT, useI18n } from '@/i18n';
import { PeriodFilter, buildRange, type PeriodKey } from '@/components/common/PeriodFilter';
import {
  Breakdown,
  Destaque,
  Grafico,
  ListaVendas,
  OperationalView,
  PeakTimeView,
  Secao,
} from '@/features/relatorios/RelatorioUI';
import { shortDate, weekdayShortLabels } from '@/features/relatorios/relatorioUtils';
import { humanizeError } from '@/lib/errors';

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
    } catch (e) {
      toast.error(humanizeError(e, tr('reldet.exportError')));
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
        <Loading variant="relatorio" />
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
  if (!report) return <Loading variant="relatorio" />;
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
            <GraficoBarras
              dados={report.grossByDay.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={currency}
              titulo={tr('reldet.fin.evolution')}
            />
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
            <GraficoRosca
              dados={Object.entries(porForma).map(([nome, valor]) => ({ nome, valor }))}
              formatar={currency}
              titulo={tr('reldet.byPayment')}
            />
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
  if (!report) return <Loading variant="relatorio" />;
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
              <span className="block font-display text-lg font-bold leading-snug text-primary">{tr('reldet.com.pctAppointments')}</span>
              <span className="block text-sm text-ink-muted">{tr('reldet.com.pctAppointmentsSub')}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{report.pctAtendimentos}%</span>
          </li>
          <li className="flex items-baseline justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-snug text-primary">{tr('reldet.com.pctProducts')}</span>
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
            <GraficoBarras
              dados={report.porDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={currency}
              titulo={tr('reldet.com.byDayTitle')}
            />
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
              {tr(report.aReceberQtd === 1 ? 'reldet.com.toReceiveSubOne' : 'reldet.com.toReceiveSub', { n: report.aReceberQtd, pct: report.pctAtendimentos })}
            </span>
          </div>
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
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('reldet.com.total')}
        value={currency(totalCommission)}
        partes={[
          { label: tr('reldet.com.fromAppointments'), value: String(totalCount) },
          { label: tr('reldet.prod.sold'), value: currency(totalRevenue) },
        ]}
      />
      <Secao eyebrow={tr('reldet.prod.topEyebrow')} titulo={tr('reldet.byService')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.totalCommission - a.totalCommission)
            .map((r) => ({
              id: r.servicoId,
              nome: r.servicoNome,
              valor: r.totalCommission,
              detalhe: tr('reldet.svc.rowDetail', { n: r.count, total: currency(r.totalRevenue) }),
            }))}
        />
      </Secao>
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
        label={tr('reldet.com.total')}
        value={currency(totalCommission)}
        partes={[
          { label: tr('reldet.prod.units'), value: String(totalQty) },
          { label: tr('reldet.prod.sold'), value: currency(totalRevenue) },
        ]}
      />
      <Secao eyebrow={tr('reldet.prod.topEyebrow')} titulo={tr('reldet.com.byProduct')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.totalCommission - a.totalCommission)
            .map((r) => ({
              id: r.produtoId,
              nome: r.produtoNome,
              valor: r.totalCommission,
              detalhe: tr('reldet.prod.rowDetail', { n: r.quantity, total: currency(r.totalRevenue) }),
            }))}
        />
      </Secao>
    </div>
  );
}
