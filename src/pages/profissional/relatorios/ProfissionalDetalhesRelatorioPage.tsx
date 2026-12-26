import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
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
import { moeda } from '@/utils/format';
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
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');
const Dinheiro = iconeSistema('dinheiro');

const CATEGORY_TITLE_KEYS: Record<string, string> = {
  financeiro: 'relatorios.financeiro.title',
  comissoes: 'relatorios.comissoes.title',
  operacional: 'relatorios.operacional.title',
  pico: 'relatorios.pico.title',
  vendas_produtos: 'relatorios.vendas_produtos.title',
  vendas_servicos: 'relatorios.vendas_servicos.title',
};

/** Título curto na tela (o longo continua no PDF): já se está dentro de Relatórios. */
const CATEGORY_SHORT_KEYS: Record<string, string> = {
  financeiro: 'relatorioDetalhe.short.financeiro',
  comissoes: 'relatorioDetalhe.short.comissoes',
  operacional: 'relatorioDetalhe.short.operacional',
  pico: 'relatorioDetalhe.short.pico',
  vendas_produtos: 'relatorioDetalhe.short.vendas_produtos',
  vendas_servicos: 'relatorioDetalhe.short.vendas_servicos',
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
    ...DE_APOIO,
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
  const errorMsg = error ? (error as Error)?.message ?? tr('relatorioDetalhe.loadError') : null;
  const slug = `${category}_${range.start.toLocaleDateString('pt-BR')}-${range.end.toLocaleDateString('pt-BR')}`.replace(/\//g, '');
  const periodoLabel = `${range.start.toLocaleDateString(lang)} – ${range.end.toLocaleDateString(lang)}`;

  // Payload do PDF (print nativo → "Salvar como PDF").
  const printData = useMemo<{ titulo: string; stats: PrintStat[]; tables: PrintTable[] } | null>(() => {
    const titulo = tr(CATEGORY_TITLE_KEYS[category] ?? 'relatorioDetalhe.fallbackTitle');
    const entries = (rec: Record<string, number>): (string | number)[][] =>
      Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, moeda(v)]);

    if (category === 'financeiro' && financial) {
      const tables: PrintTable[] = [
        { title: tr('relatorioDetalhe.fin.revenueByDay'), columns: [tr('comum.data'), tr('comum.faturamento')], rows: financial.brutoPorDia.map((d) => [shortDate(d.date), moeda(d.value)]) },
        { title: tr('relatorioDetalhe.byService'), columns: [tr('comum.servico'), tr('comum.valor')], rows: entries(financial.brutoPorServico) },
        { title: tr('relatorioDetalhe.byPayment'), columns: [tr('comum.forma'), tr('comum.valor')], rows: entries(relabelFormasPagamento(financial.brutoPorFormaPagamento)) },
      ];
      if (Object.keys(financial.brutoPorConvenio).length > 0) {
        tables.push({ title: tr('relatorioDetalhe.byConvenio'), columns: [tr('comum.convenio'), tr('comum.valor')], rows: entries(financial.brutoPorConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: tr('relatorioDetalhe.fin.grossGenerated'), value: moeda(financial.receitaBrutaTotal) },
          { label: tr('relatorioDetalhe.fin.paidAppointments'), value: String(financial.totalAtendimentos) },
          { label: tr('relatorioDetalhe.fin.avgTicket'), value: moeda(ticketMedio(financial)) },
          { label: tr('relatorioDetalhe.fin.discounts'), value: moeda(financial.descontosTotais) },
        ],
        tables,
      };
    }
    if (category === 'comissoes' && commission) {
      const tables: PrintTable[] = [
        { title: tr('relatorioDetalhe.fin.commissionByDay'), columns: [tr('comum.data'), tr('comum.comissao')], rows: commission.porDia.map((d) => [shortDate(d.date), moeda(d.value)]) },
        { title: tr('relatorioDetalhe.byService'), columns: [tr('comum.servico'), tr('comum.comissao')], rows: entries(commission.porServico) },
      ];
      if (Object.keys(commission.porProduto).length > 0) {
        tables.push({ title: tr('relatorioDetalhe.com.byProduct'), columns: [tr('comum.produto'), tr('comum.comissao')], rows: entries(commission.porProduto) });
      }
      return {
        titulo,
        stats: [
          { label: tr('relatorioDetalhe.com.total'), value: moeda(commission.total) },
          { label: tr('relatorioDetalhe.com.fromAppointments'), value: moeda(commission.atendimentos) },
          { label: tr('relatorioDetalhe.com.fromProducts'), value: moeda(commission.produtos) },
          { label: tr('relatorioDetalhe.com.toReceive'), value: moeda(commission.aReceber) },
        ],
        tables,
      };
    }
    if (category === 'operacional' && operational) {
      return {
        titulo,
        stats: [
          { label: tr('relatorioDetalhe.op.total'), value: String(operational.totalAgendamentos) },
          { label: tr('relatorioDetalhe.op.completed'), value: String(operational.concluidos) },
          { label: tr('relatorioDetalhe.op.canceled'), value: String(operational.cancelados) },
          { label: tr('relatorioDetalhe.noShow'), value: String(operational.ausentes) },
          { label: tr('relatorioDetalhe.op.cancelRateShort'), value: `${operational.taxaCancelamento.toFixed(1)}%` },
          { label: tr('relatorioDetalhe.op.noShowRateShort'), value: `${operational.taxaAusencia.toFixed(1)}%` },
        ],
        tables: [
          { title: tr('relatorioDetalhe.op.apptsByDay'), columns: [tr('comum.data'), tr('relatorioDetalhe.appointments')], rows: operational.agendamentosPorDia.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'pico' && peak) {
      return {
        titulo,
        stats: [],
        tables: [
          { title: tr('relatorioDetalhe.peak.byHour'), columns: [tr('comum.hora'), tr('relatorioDetalhe.appointments')], rows: peak.dadosPorHora.filter((h) => h.count > 0).map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]) },
          { title: tr('relatorioDetalhe.peak.byWeekday'), columns: [tr('comum.dia'), tr('relatorioDetalhe.appointments')], rows: peak.dadosPorDiaSemana.map((d) => [DIAS_SEMANA[d.weekday], d.count]) },
        ],
      };
    }
    if (category === 'vendas_servicos' && serviceSales.length > 0) {
      const fat = serviceSales.reduce((a, r) => a + r.receitaTotal, 0);
      const com = serviceSales.reduce((a, r) => a + r.comissaoTotal, 0);
      const cnt = serviceSales.reduce((a, r) => a + r.count, 0);
      return {
        titulo,
        stats: [
          { label: tr('relatorioDetalhe.appointments'), value: String(cnt) },
          { label: tr('comum.faturamento'), value: moeda(fat) },
          { label: tr('comum.comissao'), value: moeda(com) },
        ],
        tables: [
          { title: tr('relatorioDetalhe.svc.tableTitle'), columns: [tr('comum.servico'), tr('relatorioDetalhe.appointments'), tr('comum.faturamento'), tr('comum.comissao')], rows: serviceSales.map((r) => [r.servicoNome, r.count, moeda(r.receitaTotal), moeda(r.comissaoTotal)]) },
        ],
      };
    }
    if (category === 'vendas_produtos' && productSales.length > 0) {
      const fat = productSales.reduce((a, r) => a + r.receitaTotal, 0);
      const com = productSales.reduce((a, r) => a + r.comissaoTotal, 0);
      const qty = productSales.reduce((a, r) => a + r.quantidade, 0);
      return {
        titulo,
        stats: [
          { label: tr('relatorioDetalhe.prod.units'), value: String(qty) },
          { label: tr('comum.faturamento'), value: moeda(fat) },
          { label: tr('comum.comissao'), value: moeda(com) },
        ],
        tables: [
          { title: tr('relatorioDetalhe.prod.tableTitle'), columns: [tr('comum.produto'), tr('comum.quantidade'), tr('comum.faturamento'), tr('comum.comissao')], rows: productSales.map((r) => [r.produtoNome, r.quantidade, moeda(r.receitaTotal), moeda(r.comissaoTotal)]) },
        ],
      };
    }
    return null;
  }, [category, financial, commission, operational, peak, serviceSales, productSales, tr, DIAS_SEMANA]);

  const handleExport = () => {
    try {
      if (category === 'financeiro' && financial) {
        downloadCsv(slug, [tr('comum.data'), tr('comum.faturamento')],
          financial.brutoPorDia.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'comissoes' && commission) {
        downloadCsv(slug, [tr('comum.data'), tr('comum.comissao')],
          commission.porDia.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'vendas_servicos') {
        if (serviceSales.length === 0) return toast.error(tr('relatorioDetalhe.noExportData'));
        downloadCsv(slug, [tr('comum.servico'), tr('relatorioDetalhe.appointments'), tr('comum.faturamento'), tr('comum.comissao')],
          serviceSales.map((r) => [r.servicoNome, r.count, csvMoney(r.receitaTotal), csvMoney(r.comissaoTotal)]));
      } else if (category === 'vendas_produtos') {
        if (productSales.length === 0) return toast.error(tr('relatorioDetalhe.noExportData'));
        downloadCsv(slug, [tr('comum.produto'), tr('comum.quantidade'), tr('comum.faturamento'), tr('comum.comissao')],
          productSales.map((r) => [r.produtoNome, r.quantidade, csvMoney(r.receitaTotal), csvMoney(r.comissaoTotal)]));
      } else if (category === 'operacional' && operational) {
        downloadCsv(slug, [tr('comum.data'), tr('relatorioDetalhe.appointments')], operational.agendamentosPorDia.map((d) => [d.date, d.value]));
      } else if (category === 'pico' && peak) {
        downloadCsv(slug, [tr('comum.hora'), tr('relatorioDetalhe.appointments')], peak.dadosPorHora.map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]));
      } else {
        toast.error(tr('relatorioDetalhe.exportUnavailable'));
      }
    } catch (e) {
      toast.error(humanizeError(e, tr('relatorioDetalhe.exportError')));
    }
  };

  const curto = (iso: Date) => iso.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/profissional/relatorios')}
        title={tr(CATEGORY_SHORT_KEYS[category] ?? 'relatorioDetalhe.fallbackTitle')}
      />

      {/* Período e exportar numa linha só */}
      <div className="mb-6 flex items-center gap-2">
        <PeriodFilter value={periodKey} onChange={setPeriodKey} />
        <span className="num min-w-0 flex-1 truncate text-sm text-ink-muted">
          {curto(range.start)} – {curto(range.end)}
        </span>
        {!loading && !error && (
          <button type="button" onClick={handleExport} className="icon-btn" aria-label={tr('relatorioDetalhe.exportCsv')} title={tr('relatorioDetalhe.exportCsv')}>
            <Download className="h-5 w-5" />
          </button>
        )}
        {!loading && !error && printData && (
          <button type="button" onClick={() => window.print()} className="icon-btn" aria-label={tr('relatorioDetalhe.exportPdf')} title={tr('relatorioDetalhe.exportPdf')}>
            <Printer className="h-5 w-5" />
          </button>
        )}
      </div>

      {loading ? (
        <Loading variant="relatorio" />
      ) : errorMsg ? (
        <EmptyState
          title={tr('relatorioDetalhe.errorTitle')}
          description={errorMsg}
          action={
            <Button onClick={() => refetch()} variant="outline">
              {tr('comum.tryAgain')}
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
        <EmptyState title={tr('relatorioDetalhe.notFound')} />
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
  return r.totalAtendimentos > 0 ? r.receitaBrutaTotal / r.totalAtendimentos : 0;
}

function FinancialView({ report }: { report: ProfessionalFinancialReport | null }) {
  const tr = useT();
  if (!report) return <Loading variant="relatorio" />;
  const porForma = relabelFormasPagamento(report.brutoPorFormaPagamento);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('relatorioDetalhe.fin.grossGenerated')}
        value={moeda(report.receitaBrutaTotal)}
        partes={[
          { label: tr('relatorioDetalhe.com.fromAppointments'), value: String(report.totalAtendimentos) },
          { label: tr('relatorioDetalhe.fin.avgTicket'), value: moeda(ticketMedio(report)) },
          { label: tr('relatorioDetalhe.fin.discounts'), value: moeda(report.descontosTotais) },
        ]}
      />

      <Secao eyebrow={tr('relatorioDetalhe.inPeriod')} titulo={tr('relatorioDetalhe.fin.evolution')}>
        {report.brutoPorDia.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.brutoPorDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={moeda}
              titulo={tr('relatorioDetalhe.fin.evolution')}
            />
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.origin')} titulo={tr('relatorioDetalhe.byService')}>
        <Breakdown data={report.brutoPorServico} format="currency" />
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.received')} titulo={tr('relatorioDetalhe.byPayment')}>
        {/* Com uma forma só, o anel repete a lista: mostra só a lista. */}
        {Object.keys(porForma).length > 1 && (
          <Grafico className="mb-3">
            <GraficoRosca
              dados={Object.entries(porForma).map(([nome, valor]) => ({ nome, valor }))}
              formatar={moeda}
              titulo={tr('relatorioDetalhe.byPayment')}
            />
          </Grafico>
        )}
        <Breakdown data={porForma} format="currency" />
      </Secao>

      {Object.keys(report.brutoPorConvenio).length > 0 && (
        <Secao eyebrow={tr('relatorioDetalhe.received')} titulo={tr('relatorioDetalhe.byConvenio')}>
          <Breakdown data={report.brutoPorConvenio} format="currency" />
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
        label={tr('relatorioDetalhe.com.total')}
        value={moeda(report.total)}
        partes={[
          { label: tr('relatorioDetalhe.com.fromAppointments'), value: moeda(report.atendimentos) },
          { label: tr('relatorioDetalhe.com.fromProducts'), value: moeda(report.produtos) },
          { label: tr('relatorioDetalhe.com.toReceive'), value: moeda(report.aReceber) },
        ]}
      />

      <Secao eyebrow={tr('relatorioDetalhe.com.howEyebrow')} titulo={tr('relatorioDetalhe.com.howTitle')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <li className="flex items-baseline justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-snug text-primary">{tr('relatorioDetalhe.com.pctAppointments')}</span>
              <span className="block text-sm text-ink-muted">{tr('relatorioDetalhe.com.pctAppointmentsSub')}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{report.pctAtendimentos}%</span>
          </li>
          <li className="flex items-baseline justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-snug text-primary">{tr('relatorioDetalhe.com.pctProducts')}</span>
              <span className="block text-sm text-ink-muted">{tr('relatorioDetalhe.com.pctProductsSub')}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{report.pctProdutos}%</span>
          </li>
        </ul>
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.inPeriod')} titulo={tr('relatorioDetalhe.com.byDayTitle')}>
        {report.porDia.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.porDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={moeda}
              titulo={tr('relatorioDetalhe.com.byDayTitle')}
            />
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.origin')} titulo={tr('relatorioDetalhe.byService')}>
        <Breakdown data={report.porServico} format="currency" />
      </Secao>

      {temProdutos && (
        <Secao eyebrow={tr('relatorioDetalhe.origin')} titulo={tr('relatorioDetalhe.com.byProduct')}>
          <Breakdown data={report.porProduto} format="currency" />
        </Secao>
      )}

      <Secao eyebrow={tr('relatorioDetalhe.com.toReceiveEyebrow')} titulo={tr('relatorioDetalhe.com.toReceiveTitle')}>
        {report.aReceberQtd === 0 ? (
          <EmptyState icon={<Dinheiro />} variant="compact" title={tr('relatorioDetalhe.com.nothingToReceive')} />
        ) : (
          <div className="rounded-2xl bg-bg-card px-4 py-3 shadow-card">
            <span className="num block text-2xl font-bold text-ink">{moeda(report.aReceber)}</span>
            <span className="block text-sm text-ink-muted">
              {tr(report.aReceberQtd === 1 ? 'relatorioDetalhe.com.toReceiveSubOne' : 'relatorioDetalhe.com.toReceiveSub', { n: report.aReceberQtd, pct: report.pctAtendimentos })}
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
  if (rows.length === 0) return <EmptyState icon={<VazioRelatorio />} title={tr('relatorioDetalhe.svc.empty')} />;
  const receitaTotal = rows.reduce((acc, r) => acc + r.receitaTotal, 0);
  const comissaoTotal = rows.reduce((acc, r) => acc + r.comissaoTotal, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('relatorioDetalhe.com.total')}
        value={moeda(comissaoTotal)}
        partes={[
          { label: tr('relatorioDetalhe.com.fromAppointments'), value: String(totalCount) },
          { label: tr('relatorioDetalhe.prod.sold'), value: moeda(receitaTotal) },
        ]}
      />
      <Secao eyebrow={tr('relatorioDetalhe.prod.topEyebrow')} titulo={tr('relatorioDetalhe.byService')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.comissaoTotal - a.comissaoTotal)
            .map((r) => ({
              id: r.servicoId,
              nome: r.servicoNome,
              valor: r.comissaoTotal,
              detalhe: tr('relatorioDetalhe.svc.rowDetail', { n: r.count, total: moeda(r.receitaTotal) }),
            }))}
        />
      </Secao>
    </div>
  );
}

// ====== Vendas de Produtos =======================================
function ProductSalesView({ rows }: { rows: ProductSaleRow[] }) {
  const tr = useT();
  if (rows.length === 0) return <EmptyState icon={<VazioRelatorio />} title={tr('relatorioDetalhe.prod.empty')} />;
  const receitaTotal = rows.reduce((acc, r) => acc + r.receitaTotal, 0);
  const comissaoTotal = rows.reduce((acc, r) => acc + r.comissaoTotal, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantidade, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('relatorioDetalhe.com.total')}
        value={moeda(comissaoTotal)}
        partes={[
          { label: tr('relatorioDetalhe.prod.units'), value: String(totalQty) },
          { label: tr('relatorioDetalhe.prod.sold'), value: moeda(receitaTotal) },
        ]}
      />
      <Secao eyebrow={tr('relatorioDetalhe.prod.topEyebrow')} titulo={tr('relatorioDetalhe.com.byProduct')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.comissaoTotal - a.comissaoTotal)
            .map((r) => ({
              id: r.produtoId,
              nome: r.produtoNome,
              valor: r.comissaoTotal,
              detalhe: tr('relatorioDetalhe.prod.rowDetail', { n: r.quantidade, total: moeda(r.receitaTotal) }),
            }))}
        />
      </Secao>
    </div>
  );
}
