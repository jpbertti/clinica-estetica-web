import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';
import { GraficoBarras, GraficoRosca } from '@/components/charts/Graficos';
import toast from 'react-hot-toast';
import {
  reportsRepo,
  type AdminClientReport,
  type AdminFinancialReport,
  type CommissionLineRow,
  type OperationalReport,
  type PeakTimeReport,
  type ProductSaleRow,
  type ServiceSaleRow,
} from '@/repositories/reports';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';
import { relabelFormasPagamento } from '@/utils/formaPagamento';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { ComissaoPrint } from '@/features/relatorios/ComissaoPrint';
import { RelatorioPrint, type PrintStat, type PrintTable } from '@/features/relatorios/RelatorioPrint';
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
import { useT, useI18n } from '@/i18n';
import {
  PeriodFilter,
  buildRange,
  type PeriodKey,
} from '@/pages/profissional/relatorios/_periodFilter';
import { COLOR_ACCENT } from '@/theme/tokens';
import { humanizeError } from '@/lib/errors';

/** Título longo: vai no PDF. */
const CATEGORY_TITLE_KEY: Record<string, string> = {
  financeiro: 'arep.fin.title',
  comissoes: 'arep.com.title',
  comissoes_produtos: 'arep.comprod.title',
  operacional: 'arep.op.title',
  pico: 'arep.pico.title',
  clientes: 'arep.cli.title',
  vendas_produtos: 'arep.vprod.title',
  vendas_servicos: 'arep.vserv.title',
};

/** Título curto na tela: já se está dentro de Relatórios (mesmo molde da profissional). */
const CATEGORY_SHORT_KEY: Record<string, string> = {
  financeiro: 'reldet.short.financeiro',
  comissoes: 'arep.com.title',
  comissoes_produtos: 'arep.comprod.title',
  operacional: 'reldet.short.operacional',
  pico: 'reldet.short.pico',
  clientes: 'arep.cli.title',
  vendas_produtos: 'reldet.short.vendas_produtos',
  vendas_servicos: 'reldet.short.vendas_servicos',
};

export default function AdminDetalhesRelatorioPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const DIAS_SEMANA = useMemo(() => weekdayShortLabels(lang), [lang]);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { nomeComercial, logoUrl } = useAppConfig();
  const { category = '' } = useParams<{ category: string }>();
  const [searchParams] = useSearchParams();

  const initialPeriod = (searchParams.get('periodo') as PeriodKey) || 'mes_atual';
  const [periodKey, setPeriodKey] = useState<PeriodKey>(initialPeriod);
  const [customStart, setCustomStart] = useState(searchParams.get('ini') ?? '');
  const [customEnd, setCustomEnd] = useState(searchParams.get('fim') ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  const [financial, setFinancial] = useState<AdminFinancialReport | null>(null);
  const [operational, setOperational] = useState<OperationalReport | null>(null);
  const [peak, setPeak] = useState<PeakTimeReport | null>(null);
  const [clients, setClients] = useState<AdminClientReport | null>(null);
  const [serviceSales, setServiceSales] = useState<ServiceSaleRow[]>([]);
  const [productSales, setProductSales] = useState<ProductSaleRow[]>([]);
  const [commissions, setCommissions] = useState<CommissionLineRow[]>([]);
  const [comissaoProf, setComissaoProf] = useState<string>('');

  const isComissao = category === 'comissoes' || category === 'comissoes_produtos';
  const isComissaoProduto = category === 'comissoes_produtos';

  // Profissionais distintos das comissões carregadas (para o filtro).
  const comissaoProfs = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of commissions) m.set(r.profissionalId, r.profissionalNome);
    return Array.from(m.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [commissions]);

  // Comissões aplicando o filtro por profissional (ou todas).
  const commissionsView = useMemo(
    () => (comissaoProf ? commissions.filter((r) => r.profissionalId === comissaoProf) : commissions),
    [commissions, comissaoProf],
  );
  const range = useMemo(
    () => buildRange(periodKey, customStart, customEnd),
    [periodKey, customStart, customEnd],
  );
  const periodoLabel = `${range.start.toLocaleDateString(lang)} – ${range.end.toLocaleDateString(lang)}`;
  const slug = `${category}_${range.start.toLocaleDateString('pt-BR')}-${range.end.toLocaleDateString('pt-BR')}`.replace(/\//g, '');

  // Payload do PDF (categorias que não são comissão; comissões usam ComissaoPrint).
  const printData = useMemo<{ titulo: string; stats: PrintStat[]; tables: PrintTable[] } | null>(() => {
    const titulo = t(CATEGORY_TITLE_KEY[category] ?? 'reldet.fallbackTitle');
    const entries = (rec: Record<string, number>): (string | number)[][] =>
      Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, currency(v)]);

    if (category === 'financeiro' && financial) {
      const tables: PrintTable[] = [
        { title: t('reldet.fin.evolution'), columns: [t('common.data'), t('common.faturamento')], rows: financial.revenueByDay.map((d) => [shortDate(d.date), currency(d.value)]) },
        { title: t('arepdet.byOrigin'), columns: [t('arepdet.origin'), t('common.faturamento')], rows: [
          [t('arepdet.online'), currency(financial.revenueByOrigin.online)],
          [t('arepdet.presencial'), currency(financial.revenueByOrigin.presencial)],
        ] },
        { title: t('arepdet.byProfessional'), columns: [t('common.profissional'), t('common.faturamento')], rows: entries(financial.revenueByProfessional) },
        { title: t('reldet.byService'), columns: [t('common.servico'), t('common.faturamento')], rows: entries(financial.revenueByService) },
        { title: t('reldet.byPayment'), columns: [t('common.forma'), t('common.faturamento')], rows: entries(relabelFormasPagamento(financial.revenueByPaymentMethod)) },
        { title: t('arepdet.commissionByProf'), columns: [t('common.profissional'), t('common.comissao')], rows: entries(financial.commissionByProfessional) },
      ];
      if (Object.keys(financial.revenueByConvenio).length > 0) {
        tables.push({ title: t('reldet.byConvenio'), columns: [t('common.convenio'), t('common.faturamento')], rows: entries(financial.revenueByConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: t('common.faturamento'), value: currency(financial.totalRevenue) },
          { label: t('reldet.fin.paidAppointments'), value: String(financial.totalAppointments) },
          { label: t('arep.sum.avgTicket'), value: currency(financial.averageTicket) },
          { label: t('arepdet.discounts'), value: currency(financial.totalDiscounts) },
          { label: t('arepdet.commission'), value: currency(financial.totalCommission) },
        ],
        tables,
      };
    }
    if (category === 'operacional' && operational) {
      return {
        titulo,
        stats: [
          { label: t('reldet.op.total'), value: String(operational.totalAgendamentos) },
          { label: t('reldet.op.completed'), value: String(operational.concluidos) },
          { label: t('reldet.op.canceled'), value: String(operational.cancelados) },
          { label: t('reldet.noShow'), value: String(operational.ausentes) },
          { label: t('reldet.op.cancelRateShort'), value: `${operational.cancelRate.toFixed(1)}%` },
          { label: t('reldet.op.noShowRateShort'), value: `${operational.noShowRate.toFixed(1)}%` },
        ],
        tables: [
          { title: t('reldet.op.apptsByDay'), columns: [t('common.data'), t('reldet.appointments')], rows: operational.appointmentsByDay.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'pico' && peak) {
      return {
        titulo,
        stats: [],
        tables: [
          { title: t('reldet.peak.byHour'), columns: [t('common.hora'), t('reldet.appointments')], rows: peak.hourlyData.filter((h) => h.count > 0).map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]) },
          { title: t('reldet.peak.byWeekday'), columns: [t('common.dia'), t('reldet.appointments')], rows: peak.dailyData.map((d) => [DIAS_SEMANA[d.weekday], d.count]) },
        ],
      };
    }
    if (category === 'clientes' && clients) {
      return {
        titulo,
        stats: [
          { label: t('arepdet.totalRegistered'), value: String(clients.totalPatients) },
          { label: t('arepdet.newInPeriod'), value: String(clients.newPatients) },
          { label: t('arepdet.recurring'), value: String(clients.recurringCount) },
          { label: t('arepdet.retention'), value: `${clients.retentionRate.toFixed(1)}%` },
        ],
        tables: [
          { title: t('arepdet.newClientsByDay'), columns: [t('common.data'), t('arepdet.newClients')], rows: clients.newPatientsByDay.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'vendas_servicos' && serviceSales.length > 0) {
      const fat = serviceSales.reduce((a, r) => a + r.totalRevenue, 0);
      const com = serviceSales.reduce((a, r) => a + r.totalCommission, 0);
      return {
        titulo,
        stats: [
          { label: t('reldet.svc.tableTitle'), value: String(serviceSales.length) },
          { label: t('common.faturamento'), value: currency(fat) },
          { label: t('common.comissao'), value: currency(com) },
        ],
        tables: [
          { title: t('reldet.svc.tableTitle'), columns: [t('common.servico'), t('reldet.appointments'), t('common.faturamento'), t('common.comissao')], rows: serviceSales.map((r) => [r.servicoNome, r.count, currency(r.totalRevenue), currency(r.totalCommission)]) },
        ],
      };
    }
    if (category === 'vendas_produtos' && productSales.length > 0) {
      const fat = productSales.reduce((a, r) => a + r.totalRevenue, 0);
      const com = productSales.reduce((a, r) => a + r.totalCommission, 0);
      return {
        titulo,
        stats: [
          { label: t('reldet.prod.tableTitle'), value: String(productSales.length) },
          { label: t('common.faturamento'), value: currency(fat) },
          { label: t('common.comissao'), value: currency(com) },
        ],
        tables: [
          { title: t('reldet.prod.tableTitle'), columns: [t('common.produto'), t('common.quantidade'), t('common.faturamento'), t('common.comissao')], rows: productSales.map((r) => [r.produtoNome, r.quantity, currency(r.totalRevenue), currency(r.totalCommission)]) },
        ],
      };
    }
    return null;
  }, [category, financial, operational, peak, clients, serviceSales, productSales, t, DIAS_SEMANA]);

  const handleExport = () => {
    try {
      if (isComissao) {
        if (commissionsView.length === 0) return toast.error(t('reldet.noExportData'));
        const qtdLabel = isComissaoProduto ? t('reldet.prod.units') : t('reldet.appointments');
        downloadCsv(slug, [t('common.profissional'), qtdLabel, t('common.faturamento'), t('common.comissao'), t('arepdet.percentOnRev'), t('period.label')],
          commissionsView.map((r) => [r.profissionalNome, r.quantidade, csvMoney(r.faturamento), csvMoney(r.comissao),
            `${r.percentual.toFixed(1)}%`, `${shortDate(r.dataInicio)} – ${shortDate(r.dataFim)}`]));
      } else if (category === 'vendas_servicos') {
        if (serviceSales.length === 0) return toast.error(t('reldet.noExportData'));
        downloadCsv(slug, [t('common.servico'), t('reldet.appointments'), t('common.faturamento'), t('common.comissao')],
          serviceSales.map((r) => [r.servicoNome, r.count, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'vendas_produtos') {
        if (productSales.length === 0) return toast.error(t('reldet.noExportData'));
        downloadCsv(slug, [t('common.produto'), t('common.quantidade'), t('common.faturamento'), t('common.comissao')],
          productSales.map((r) => [r.produtoNome, r.quantity, csvMoney(r.totalRevenue), csvMoney(r.totalCommission)]));
      } else if (category === 'financeiro' && financial) {
        downloadCsv(slug, [t('common.data'), t('common.faturamento')],
          financial.revenueByDay.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'operacional' && operational) {
        downloadCsv(slug, [t('common.data'), t('reldet.appointments')],
          operational.appointmentsByDay.map((d) => [d.date, d.value]));
      } else if (category === 'clientes' && clients) {
        downloadCsv(slug, [t('common.data'), t('arepdet.newClients')],
          clients.newPatientsByDay.map((d) => [d.date, d.value]));
      } else if (category === 'pico' && peak) {
        downloadCsv(slug, [t('common.hora'), t('reldet.appointments')],
          peak.hourlyData.map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]));
      } else {
        toast.error(t('reldet.exportUnavailable'));
      }
    } catch (e: any) {
      toast.error(humanizeError(e, t('reldet.exportError')));
    }
  };

  useEffect(() => {
    if (!category || !clinicaAtivaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setComissaoProf('');
    (async () => {
      try {
        if (category === 'financeiro') {
          setFinancial(await reportsRepo.getAdminFinancial(clinicaAtivaId, range));
        } else if (category === 'comissoes') {
          setCommissions(await reportsRepo.getAdminCommissionLinesAtendimentos(clinicaAtivaId, range));
        } else if (category === 'comissoes_produtos') {
          setCommissions(await reportsRepo.getAdminCommissionLinesProdutos(clinicaAtivaId, range));
        } else if (category === 'operacional') {
          setOperational(await reportsRepo.getAdminOperational(clinicaAtivaId, range));
        } else if (category === 'pico') {
          setPeak(await reportsRepo.getAdminPeakTime(clinicaAtivaId, range));
        } else if (category === 'clientes') {
          setClients(await reportsRepo.getAdminClientReport(clinicaAtivaId, range));
        } else if (category === 'vendas_servicos') {
          setServiceSales(await reportsRepo.getAdminServiceSales(clinicaAtivaId, range));
        } else if (category === 'vendas_produtos') {
          setProductSales(await reportsRepo.getAdminProductSales(clinicaAtivaId, range));
        }
      } catch (e: any) {
        setError(humanizeError(e, '__LOAD_ERR__'));
      } finally {
        setLoading(false);
      }
    })();
  }, [category, range, clinicaAtivaId, tentativa]);

  const curto = (d: Date) => d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });
  const podeImprimir = !loading && !error && (isComissao ? commissionsView.length > 0 : !!printData);
  const quantidadeLabel = isComissaoProduto ? t('reldet.prod.units') : t('reldet.appointments');

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={() => navigate('/admin/reports-admin')}
        title={t(CATEGORY_SHORT_KEY[category] ?? 'reldet.fallbackTitle')}
      />

      {/* Período, datas e exportar numa linha só (molde do relatório da profissional) */}
      <div className="mb-6 space-y-3">
        <div className="flex items-center gap-2">
          <PeriodFilter
            value={periodKey}
            onChange={setPeriodKey}
            customStart={customStart}
            customEnd={customEnd}
            onCustomChange={(s, e) => { setCustomStart(s); setCustomEnd(e); }}
          />
          <span className="num min-w-0 flex-1 truncate text-sm text-ink-muted">
            {curto(range.start)} – {curto(range.end)}
          </span>
          {!loading && !error && (
            <button type="button" onClick={handleExport} className="icon-btn" aria-label={t('reldet.exportCsv')} title={t('reldet.exportCsv')}>
              <Download className="h-5 w-5" />
            </button>
          )}
          {podeImprimir && (
            <button
              type="button"
              onClick={() => window.print()}
              className="icon-btn"
              aria-label={isComissao ? t('arepdet.fechamentoPdf') : t('reldet.exportPdf')}
              title={isComissao ? t('arepdet.fechamentoPdf') : t('reldet.exportPdf')}
            >
              <Printer className="h-5 w-5" />
            </button>
          )}
        </div>

        {isComissao && !loading && comissaoProfs.length > 1 && (
          <select
            value={comissaoProf}
            onChange={(e) => setComissaoProf(e.target.value)}
            className="input-field"
            aria-label={t('arepdet.filterByProf')}
          >
            <option value="">{t('arepdet.allProfessionals')}</option>
            {comissaoProfs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        )}
      </div>

      {isComissao && commissionsView.length > 0 && (
        <ComissaoPrint
          lines={commissionsView}
          periodoLabel={periodoLabel}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          titulo={isComissaoProduto ? t('arepdet.comissaoTituloProd') : t('arepdet.comissaoTituloAtend')}
          quantidadeLabel={quantidadeLabel}
        />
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

      {loading ? (
        <Loading variant="relatorio" />
      ) : error ? (
        <EmptyState
          title={t('reldet.errorTitle')}
          description={error === '__LOAD_ERR__' ? t('reldet.loadError') : error}
          action={
            <Button variant="outline" onClick={() => setTentativa((n) => n + 1)}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : category === 'financeiro' ? (
        <FinancialView report={financial} />
      ) : isComissao ? (
        <CommissionsView rows={commissionsView} produto={isComissaoProduto} quantidadeLabel={quantidadeLabel} />
      ) : category === 'operacional' ? (
        <OperationalView report={operational} />
      ) : category === 'pico' ? (
        <PeakTimeView report={peak} diasSemana={DIAS_SEMANA} />
      ) : category === 'clientes' ? (
        <ClientsView report={clients} />
      ) : category === 'vendas_servicos' ? (
        <ServiceSalesView rows={serviceSales} />
      ) : category === 'vendas_produtos' ? (
        <ProductSalesView rows={productSales} />
      ) : (
        <EmptyState title={t('arepdet.categoryNotFound')} />
      )}
    </div>
  );
}

// ====== Financeiro (o que a clínica faturou) =====================
function FinancialView({ report }: { report: AdminFinancialReport | null }) {
  const t = useT();
  if (!report) return <Loading variant="relatorio" />;
  const porForma = relabelFormasPagamento(report.revenueByPaymentMethod);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('common.faturamento')}
        value={currency(report.totalRevenue)}
        partes={[
          { label: t('reldet.fin.paidAppointments'), value: String(report.totalAppointments) },
          { label: t('arep.sum.avgTicket'), value: currency(report.averageTicket) },
          { label: t('arepdet.discounts'), value: currency(report.totalDiscounts) },
        ]}
      />

      <Secao eyebrow={t('reldet.inPeriod')} titulo={t('reldet.fin.evolution')}>
        {report.revenueByDay.length === 0 ? (
          <EmptyState variant="compact" title={t('reldet.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.revenueByDay.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={currency}
              titulo={t('reldet.fin.evolution')}
            />
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={t('reldet.received')} titulo={t('arepdet.byOrigin')}>
        <Breakdown
          data={{
            [t('arepdet.online')]: report.revenueByOrigin.online,
            [t('arepdet.presencial')]: report.revenueByOrigin.presencial,
          }}
          format="currency"
        />
      </Secao>

      <Secao eyebrow={t('reldet.received')} titulo={t('reldet.byPayment')}>
        {/* Com uma forma só, o anel repete a lista: mostra só a lista. */}
        {Object.keys(porForma).length > 1 && (
          <Grafico className="mb-3">
            <GraficoRosca
              dados={Object.entries(porForma).map(([nome, valor]) => ({ nome, valor }))}
              formatar={currency}
              titulo={t('reldet.byPayment')}
            />
          </Grafico>
        )}
        <Breakdown data={porForma} format="currency" />
      </Secao>

      <Secao eyebrow={t('reldet.origin')} titulo={t('arepdet.byProfessional')}>
        <Breakdown data={report.revenueByProfessional} format="currency" />
      </Secao>

      <Secao eyebrow={t('reldet.origin')} titulo={t('reldet.byService')}>
        <Breakdown data={report.revenueByService} format="currency" />
      </Secao>

      {Object.keys(report.revenueByConvenio).length > 0 && (
        <Secao eyebrow={t('reldet.received')} titulo={t('reldet.byConvenio')}>
          <Breakdown data={report.revenueByConvenio} format="currency" />
        </Secao>
      )}

      <Secao eyebrow={t('arepdet.payoutEyebrow')} titulo={t('arepdet.commission')}>
        {Object.keys(report.commissionByProfessional).length === 0 ? (
          <EmptyState variant="compact" title={t('arepdet.noCommissions')} />
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-bg-card px-4 py-3 shadow-card">
              <span className="num block text-2xl font-bold text-ink">{currency(report.totalCommission)}</span>
              <span className="block text-sm text-ink-muted">{t('arepdet.payoutSub')}</span>
            </div>
            <Breakdown data={report.commissionByProfessional} format="currency" />
          </div>
        )}
      </Secao>
    </div>
  );
}

// ====== Comissões (fechamento por profissional) ==================
function CommissionsView({
  rows,
  produto,
  quantidadeLabel,
}: {
  rows: CommissionLineRow[];
  produto: boolean;
  quantidadeLabel: string;
}) {
  const t = useT();
  if (rows.length === 0) return <EmptyState title={t('arepdet.noCommissionsReg')} />;
  const totalFat = rows.reduce((acc, r) => acc + r.faturamento, 0);
  const totalCom = rows.reduce((acc, r) => acc + r.comissao, 0);
  const totalQtd = rows.reduce((acc, r) => acc + r.quantidade, 0);
  const porProf = new Map<string, number>();
  for (const r of rows) porProf.set(r.profissionalId, (porProf.get(r.profissionalId) ?? 0) + 1);
  const fmtRange = (a: string, b: string) => (a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);

  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('reldet.svc.totalCommission')}
        value={currency(totalCom)}
        partes={[
          { label: t('arepdet.professionals'), value: String(porProf.size) },
          { label: quantidadeLabel, value: String(totalQtd) },
          { label: t('common.faturamento'), value: currency(totalFat) },
        ]}
      />

      <Secao eyebrow={t('arepdet.payoutEyebrow')} titulo={t('arepdet.byProfessional')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.comissao - a.comissao)
            .map((r, i) => {
              const detalhe = t(produto ? 'arepdet.comRowProd' : 'arepdet.comRowAtend', {
                n: r.quantidade,
                fat: currency(r.faturamento),
                pct: r.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
              });
              // Profissional com mais de uma faixa de %: mostra o intervalo de cada uma.
              const faixa = (porProf.get(r.profissionalId) ?? 0) > 1 ? ` · ${fmtRange(r.dataInicio, r.dataFim)}` : '';
              return {
                id: `${r.profissionalId}-${r.percentual}-${i}`,
                nome: r.profissionalNome,
                valor: r.comissao,
                detalhe: detalhe + faixa,
              };
            })}
        />
        <p className="mt-3 text-sm text-ink-muted">{t('arepdet.commissionNote')}</p>
      </Secao>
    </div>
  );
}

// ====== Clientes =================================================
function ClientsView({ report }: { report: AdminClientReport | null }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!report) return <Loading variant="relatorio" />;
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('arepdet.newInPeriod')}
        value={String(report.newPatients)}
        partes={[
          { label: t('arepdet.totalRegistered'), value: String(report.totalPatients) },
          { label: t('arepdet.recurring'), value: String(report.recurringCount) },
          { label: t('arepdet.retention'), value: `${report.retentionRate.toLocaleString(lang, { maximumFractionDigits: 1 })}%` },
        ]}
      />
      <Secao eyebrow={t('reldet.inPeriod')} titulo={t('arepdet.newClientsByDay')}>
        {report.newPatientsByDay.length === 0 ? (
          <EmptyState variant="compact" title={t('arepdet.noNewClients')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.newPatientsByDay.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              nome={t('arepdet.newClients')}
              inteiros
              cor={COLOR_ACCENT}
              titulo={t('arepdet.newClientsByDay')}
            />
          </Grafico>
        )}
      </Secao>
    </div>
  );
}

// ====== Vendas de serviços =======================================
function ServiceSalesView({ rows }: { rows: ServiceSaleRow[] }) {
  const t = useT();
  if (rows.length === 0) return <EmptyState title={t('reldet.svc.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('common.faturamento')}
        value={currency(totalRevenue)}
        partes={[
          { label: t('reldet.appointments'), value: String(totalCount) },
          { label: t('common.comissao'), value: currency(totalCommission) },
        ]}
      />
      <Secao eyebrow={t('reldet.prod.topEyebrow')} titulo={t('reldet.byService')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.totalRevenue - a.totalRevenue)
            .map((r) => ({
              id: r.servicoId,
              nome: r.servicoNome,
              valor: r.totalRevenue,
              detalhe: t('arepdet.svcRow', { n: r.count, com: currency(r.totalCommission) }),
            }))}
        />
      </Secao>
    </div>
  );
}

// ====== Vendas de produtos =======================================
function ProductSalesView({ rows }: { rows: ProductSaleRow[] }) {
  const t = useT();
  if (rows.length === 0) return <EmptyState title={t('reldet.prod.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCommission = rows.reduce((acc, r) => acc + r.totalCommission, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantity, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('common.faturamento')}
        value={currency(totalRevenue)}
        partes={[
          { label: t('reldet.prod.units'), value: String(totalQty) },
          { label: t('common.comissao'), value: currency(totalCommission) },
        ]}
      />
      <Secao eyebrow={t('reldet.prod.topEyebrow')} titulo={t('reldet.com.byProduct')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.totalRevenue - a.totalRevenue)
            .map((r) => ({
              id: r.produtoId,
              nome: r.produtoNome,
              valor: r.totalRevenue,
              detalhe: t('arepdet.prodRow', { n: r.quantity, com: currency(r.totalCommission) }),
            }))}
        />
      </Secao>
    </div>
  );
}
