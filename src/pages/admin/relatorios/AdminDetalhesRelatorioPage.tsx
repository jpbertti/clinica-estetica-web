import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Users } from 'lucide-react';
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
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';
import { relabelFormasPagamento } from '@/utils/formaPagamento';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { ComissaoPrint } from '@/features/relatorios/ComissaoPrint';
import { RelatorioPrint, type PrintStat, type PrintTable } from '@/features/relatorios/RelatorioPrint';
import { useT, useI18n } from '@/i18n';
import {
  PeriodFilter,
  buildRange,
  type PeriodKey,
} from '@/pages/profissional/relatorios/_periodFilter';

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

const CHART_COLORS = ['#2F5E46', '#C7A36B', '#6E8F7B', '#1976D2', '#ED6C02', '#B00020', '#5E35B1', '#00897B'];

/** Rótulos curtos dos dias da semana (0 = domingo), localizados e em maiúsculas. */
function weekdayShortLabels(lang: string) {
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' }).toUpperCase(),
  );
}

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

  const [financial, setFinancial] = useState<AdminFinancialReport | null>(null);
  const [operational, setOperational] = useState<OperationalReport | null>(null);
  const [peak, setPeak] = useState<PeakTimeReport | null>(null);
  const [clients, setClients] = useState<AdminClientReport | null>(null);
  const [serviceSales, setServiceSales] = useState<ServiceSaleRow[]>([]);
  const [productSales, setProductSales] = useState<ProductSaleRow[]>([]);
  const [commissions, setCommissions] = useState<CommissionLineRow[]>([]);
  const [comissaoProf, setComissaoProf] = useState<string>('');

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

  // Payload do PDF (categorias não-comissão; comissões usam ComissaoPrint).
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
      if (category === 'comissoes' || category === 'comissoes_produtos') {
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
      toast.error(e?.message ?? t('reldet.exportError'));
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
        setError(e?.message ?? '__LOAD_ERR__');
      } finally {
        setLoading(false);
      }
    })();
  }, [category, range, clinicaAtivaId]);

  return (
    <div>
      <PageHeader
        title={t(CATEGORY_TITLE_KEY[category] ?? 'reldet.fallbackTitle')}
        subtitle={`${range.start.toLocaleDateString(lang)} – ${range.end.toLocaleDateString(lang)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter
              value={periodKey}
              onChange={setPeriodKey}
              customStart={customStart}
              customEnd={customEnd}
              onCustomChange={(s, e) => { setCustomStart(s); setCustomEnd(e); }}
            />
            {(category === 'comissoes' || category === 'comissoes_produtos') && !loading && comissaoProfs.length > 0 && (
              <select
                value={comissaoProf}
                onChange={(e) => setComissaoProf(e.target.value)}
                className="input-field !w-auto !py-2"
                title={t('arepdet.filterByProf')}
              >
                <option value="">{t('arepdet.allProfessionals')}</option>
                {comissaoProfs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            )}
            {!loading && !error && (
              <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={handleExport}>
                {t('reldet.exportCsv')}
              </Button>
            )}
            {(category === 'comissoes' || category === 'comissoes_produtos') && !loading && commissionsView.length > 0 && (
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                {t('arepdet.fechamentoPdf')}
              </Button>
            )}
            {!loading && !error && printData && (
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                {t('reldet.exportPdf')}
              </Button>
            )}
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/admin/reports-admin')}
            >
              {t('common.voltar')}
            </Button>
          </div>
        }
      />

      {(category === 'comissoes' || category === 'comissoes_produtos') && commissionsView.length > 0 && (
        <ComissaoPrint
          lines={commissionsView}
          periodoLabel={periodoLabel}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          titulo={isComissaoProduto ? t('arepdet.comissaoTituloProd') : t('arepdet.comissaoTituloAtend')}
          quantidadeLabel={isComissaoProduto ? t('reldet.prod.units') : t('reldet.appointments')}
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
        <Loading />
      ) : error ? (
        <EmptyState title={t('reldet.errorTitle')} description={error === '__LOAD_ERR__' ? t('reldet.loadError') : error} />
      ) : category === 'financeiro' ? (
        <FinancialView report={financial} />
      ) : category === 'comissoes' || category === 'comissoes_produtos' ? (
        <CommissionsView rows={commissionsView} quantidadeLabel={isComissaoProduto ? t('reldet.prod.units') : t('reldet.appointments')} />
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

function FinancialView({ report }: { report: AdminFinancialReport | null }) {
  const t = useT();
  if (!report) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Stat label={t('common.faturamento')} value={currency(report.totalRevenue)} />
        <Stat label={t('reldet.fin.paidAppointments')} value={String(report.totalAppointments)} />
        <Stat label={t('arep.sum.avgTicket')} value={currency(report.averageTicket)} />
        <Stat label={t('arepdet.discounts')} value={currency(report.totalDiscounts)} tone="warning" />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label={t('arepdet.receivedOnline')} value={currency(report.revenueByOrigin.online)} />
        <Stat label={t('arepdet.receivedInPerson')} value={currency(report.revenueByOrigin.presencial)} />
        <Stat label={t('arepdet.commission')} value={currency(report.totalCommission)} tone="warning" />
      </div>

      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.fin.evolution')}</h3>
        {report.revenueByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('reldet.noDataPeriod')}</p>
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

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('arepdet.byProfessional')}</h3>
          <Breakdown data={report.revenueByProfessional} format="currency" />
        </Card>
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.byService')}</h3>
          <Breakdown data={report.revenueByService} format="currency" />
        </Card>
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.byPayment')}</h3>
          {Object.keys(report.revenueByPaymentMethod).length === 0 ? (
            <p className="text-sm text-ink-muted">{t('reldet.noData')}</p>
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
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('arepdet.commission')}</h3>
          {Object.keys(report.commissionByProfessional).length === 0 ? (
            <p className="text-sm text-ink-muted">{t('arepdet.noCommissions')}</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  dataKey="value"
                  data={Object.entries(report.commissionByProfessional).map(([name, value]) => ({
                    name,
                    value,
                  }))}
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {Object.keys(report.commissionByProfessional).map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => currency(v)} />
              </PieChart>
            </ResponsiveContainer>
          )}
          <Breakdown data={report.commissionByProfessional} format="currency" />
        </Card>
        {Object.keys(report.revenueByConvenio).length > 0 && (
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.byConvenio')}</h3>
            <Breakdown data={report.revenueByConvenio} format="currency" />
          </Card>
        )}
      </div>
    </div>
  );
}

function CommissionsView({
  rows,
  quantidadeLabel,
}: {
  rows: CommissionLineRow[];
  quantidadeLabel: string;
}) {
  const t = useT();
  if (rows.length === 0)
    return <EmptyState title={t('arepdet.noCommissionsReg')} />;
  const totalFat = rows.reduce((acc, r) => acc + r.faturamento, 0);
  const totalCom = rows.reduce((acc, r) => acc + r.comissao, 0);
  const totalQtd = rows.reduce((acc, r) => acc + r.quantidade, 0);
  const profSet = new Set(rows.map((r) => r.profissionalId));
  const fmtRange = (a: string, b: string) =>
    a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={t('arepdet.professionals')} value={String(profSet.size)} />
        <Stat label={quantidadeLabel} value={String(totalQtd)} />
        <Stat label={t('reldet.svc.totalCommission')} value={currency(totalCom)} />
      </div>
      <p className="text-xs text-ink-muted">
        {t('arepdet.commissionNote')}
      </p>
      <Card className="!p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
                <th className="px-4 py-3">{t('common.profissional')}</th>
                <th className="px-4 py-3 text-right">{quantidadeLabel}</th>
                <th className="px-4 py-3 text-right">{t('common.faturamento')}</th>
                <th className="px-4 py-3 text-right">{t('common.comissao')}</th>
                <th className="px-4 py-3 text-right">{t('arepdet.percentOnRev')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.profissionalId}-${r.percentual}-${i}`} className="border-b border-divider last:border-b-0">
                  <td className="px-4 py-3 font-semibold text-primary">{r.profissionalNome}</td>
                  <td className="px-4 py-3 text-right">{r.quantidade}</td>
                  <td className="px-4 py-3 text-right">{currency(r.faturamento)}</td>
                  <td className="px-4 py-3 text-right font-bold text-accent">{currency(r.comissao)}</td>
                  <td className="px-4 py-3 text-right text-ink-muted">
                    {r.percentual.toFixed(1)}%
                    <span className="ml-1 text-[11px] text-ink-muted/80">({fmtRange(r.dataInicio, r.dataFim)})</span>
                  </td>
                </tr>
              ))}
              <tr className="bg-soft-green font-bold">
                <td className="px-4 py-3 text-primary">{t('common.total')}</td>
                <td className="px-4 py-3 text-right">{totalQtd}</td>
                <td className="px-4 py-3 text-right">{currency(totalFat)}</td>
                <td className="px-4 py-3 text-right text-accent">{currency(totalCom)}</td>
                <td className="px-4 py-3 text-right text-ink-muted">
                  {totalFat > 0 ? `${((totalCom / totalFat) * 100).toFixed(1)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function OperationalView({ report }: { report: OperationalReport | null }) {
  const t = useT();
  if (!report) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t('reldet.op.total')} value={String(report.totalAgendamentos)} />
        <Stat label={t('reldet.op.completed')} value={String(report.concluidos)} tone="success" />
        <Stat label={t('reldet.op.canceled')} value={String(report.cancelados)} tone="error" />
        <Stat label={t('reldet.noShow')} value={String(report.ausentes)} tone="warning" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Stat label={t('reldet.op.cancelRate')} value={`${report.cancelRate.toFixed(1)}%`} tone="error" />
        <Stat label={t('reldet.op.noShowRate')} value={`${report.noShowRate.toFixed(1)}%`} tone="warning" />
      </div>
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.op.apptsByDay')}</h3>
        {report.appointmentsByDay.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('reldet.noData')}</p>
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

function PeakTimeView({ report, diasSemana }: { report: PeakTimeReport | null; diasSemana: string[] }) {
  const t = useT();
  if (!report) return <Loading />;
  const hourly = report.hourlyData.filter((h) => h.count > 0);
  return (
    <div className="space-y-6">
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.peak.byHour')}</h3>
        {hourly.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('reldet.noData')}</p>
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
        <h3 className="mb-3 font-display text-lg text-primary">{t('reldet.peak.byWeekday')}</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart
            data={report.dailyData.map((d) => ({ label: diasSemana[d.weekday], count: d.count }))}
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

function ClientsView({ report }: { report: AdminClientReport | null }) {
  const t = useT();
  if (!report) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Stat label={t('arepdet.totalRegistered')} value={String(report.totalPatients)} />
        <Stat label={t('arepdet.newInPeriod')} value={String(report.newPatients)} tone="success" />
        <Stat label={t('arepdet.recurringFull')} value={String(report.recurringCount)} />
        <Stat label={t('arepdet.retention')} value={`${report.retentionRate.toFixed(1)}%`} />
      </div>
      <Card>
        <h3 className="mb-3 font-display text-lg text-primary">{t('arepdet.newClientsByDay')}</h3>
        {report.newPatientsByDay.length === 0 ? (
          <EmptyState icon={<Users className="h-10 w-10" />} title={t('arepdet.noNewClients')} />
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={report.newPatientsByDay.map((d) => ({ ...d, label: shortDate(d.date) }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis dataKey="label" stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6E8F7B" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" fill="#C7A36B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>
    </div>
  );
}

function ServiceSalesView({ rows }: { rows: ServiceSaleRow[] }) {
  const t = useT();
  if (rows.length === 0) return <EmptyState title={t('reldet.svc.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={t('reldet.appointments')} value={String(totalCount)} />
        <Stat label={t('common.faturamento')} value={currency(totalRevenue)} />
        <Stat label={t('arepdet.topService')} value={rows[0]?.servicoNome ?? '—'} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">{t('common.servico')}</th>
              <th className="px-4 py-3 text-right">{t('reldet.appointments')}</th>
              <th className="px-4 py-3 text-right">{t('common.faturamento')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.servicoId} className="border-b border-divider last:border-b-0">
                <td className="px-4 py-3 font-semibold text-primary">{r.servicoNome}</td>
                <td className="px-4 py-3 text-right">{r.count}</td>
                <td className="px-4 py-3 text-right font-bold text-accent">
                  {currency(r.totalRevenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function ProductSalesView({ rows }: { rows: ProductSaleRow[] }) {
  const t = useT();
  if (rows.length === 0) return <EmptyState title={t('reldet.prod.empty')} />;
  const totalRevenue = rows.reduce((acc, r) => acc + r.totalRevenue, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantity, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat label={t('reldet.prod.units')} value={String(totalQty)} />
        <Stat label={t('common.faturamento')} value={currency(totalRevenue)} />
        <Stat label={t('arepdet.topProduct')} value={rows[0]?.produtoNome ?? '—'} />
      </div>
      <Card className="!p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-divider text-left text-[11px] uppercase tracking-widest text-ink-muted">
              <th className="px-4 py-3">{t('common.produto')}</th>
              <th className="px-4 py-3 text-right">{t('common.quantidade')}</th>
              <th className="px-4 py-3 text-right">{t('common.faturamento')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.produtoId} className="border-b border-divider last:border-b-0">
                <td className="px-4 py-3 font-semibold text-primary">{r.produtoNome}</td>
                <td className="px-4 py-3 text-right">{r.quantity}</td>
                <td className="px-4 py-3 text-right font-bold text-accent">
                  {currency(r.totalRevenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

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
      <p className={`mt-1 font-display text-2xl font-bold ${tone ? TONE[tone] : 'text-primary'}`}>
        {value}
      </p>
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
  const t = useT();
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="text-sm text-ink-muted">{t('reldet.noData')}</p>;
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
