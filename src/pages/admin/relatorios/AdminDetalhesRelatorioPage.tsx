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
import { dataCurta, dataHoraCurta, moeda } from '@/utils/format';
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
} from '@/components/common/PeriodFilter';
import { COLOR_ACCENT } from '@/theme/tokens';
import { humanizeError } from '@/lib/errors';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { resumoConversao, type ResumoConversao } from '@/features/orcamentos/conversao';
import { ConversaoView } from '@/features/orcamentos/ConversaoView';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { relatorioCupons, type RelatorioCupons } from '@/features/cuponsClinica/relatorio';
import { RelatorioCuponsView } from '@/features/cuponsClinica/RelatorioCuponsView';
import { insumosRepo } from '@/repositories/insumos';
import { periodoDaMargem, relatorioMargem, type RelatorioMargem } from '@/features/insumos/margem';
import { RelatorioMargemView } from '@/features/insumos/RelatorioMargemView';
import { FeatureGate } from '@/features/flags/FeatureGate';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');
const ComissaoAtendimentos = iconeSistema('comissao-atendimentos');

/** Título longo: vai no PDF. */
/** Nome do serviço, ou "Pacote X" quando o cupom foi num pacote. */
const itemCupom = (t: (k: string, v?: Record<string, string | number>) => string, tipo: 'servico' | 'pacote', nome: string) =>
  tipo === 'pacote' ? t('cupomClinica.usoPacote', { nome }) : nome;

const CATEGORY_TITLE_KEY: Record<string, string> = {
  financeiro: 'adminRelatorios.fin.title',
  comissoes: 'adminRelatorios.com.title',
  comissoes_produtos: 'adminRelatorios.comprod.title',
  operacional: 'adminRelatorios.op.title',
  pico: 'adminRelatorios.pico.title',
  clientes: 'adminRelatorios.cli.title',
  vendas_produtos: 'adminRelatorios.vprod.title',
  vendas_servicos: 'adminRelatorios.vserv.title',
  orcamentos: 'adminRelatorios.orc.title',
  cupons: 'adminRelatorios.cupons.title',
  margem: 'insumos.margem.titulo',
};

/** Título curto na tela: já se está dentro de Relatórios (mesmo molde da profissional). */
const CATEGORY_SHORT_KEY: Record<string, string> = {
  financeiro: 'relatorioDetalhe.short.financeiro',
  comissoes: 'adminRelatorios.com.title',
  comissoes_produtos: 'adminRelatorios.comprod.title',
  operacional: 'relatorioDetalhe.short.operacional',
  pico: 'relatorioDetalhe.short.pico',
  clientes: 'adminRelatorios.cli.title',
  vendas_produtos: 'relatorioDetalhe.short.vendas_produtos',
  vendas_servicos: 'relatorioDetalhe.short.vendas_servicos',
  orcamentos: 'adminRelatorios.orc.title',
  cupons: 'adminRelatorios.cupons.title',
  margem: 'insumos.margem.titulo',
};

/** Faturamento por tipo de entrada, sem os que não tiveram valor. */
const porTipo = (r: AdminFinancialReport, t: (k: string) => string): Record<string, number> =>
  Object.fromEntries(
    (['servicos', 'pacotes', 'produtos', 'outras'] as const)
      .filter((k) => r.receitaPorTipo[k] !== 0)
      .map((k) => [t(`financeiro.res.receita_${k}`), r.receitaPorTipo[k]]),
  );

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
  const [conversao, setConversao] = useState<ResumoConversao | null>(null);
  const [cupons, setCupons] = useState<RelatorioCupons | null>(null);
  const [margem, setMargem] = useState<{ relatorio: RelatorioMargem; cortado: boolean } | null>(null);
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
    const titulo = t(CATEGORY_TITLE_KEY[category] ?? 'relatorioDetalhe.fallbackTitle');
    const entries = (rec: Record<string, number>): (string | number)[][] =>
      Object.entries(rec)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, moeda(v)]);

    if (category === 'financeiro' && financial) {
      const tables: PrintTable[] = [
        { title: t('relatorioDetalhe.fin.evolution'), columns: [t('comum.data'), t('comum.faturamento')], rows: financial.receitaPorDia.map((d) => [shortDate(d.date), moeda(d.value)]) },
        { title: t('adminRelatorioDetalhe.byType'), columns: [t('adminRelatorioDetalhe.type'), t('comum.faturamento')], rows: entries(porTipo(financial, t)) },
        { title: t('adminRelatorioDetalhe.byOrigin'), columns: [t('adminRelatorioDetalhe.origin'), t('comum.faturamento')], rows: [
          [t('adminRelatorioDetalhe.online'), moeda(financial.receitaPorOrigem.online)],
          [t('adminRelatorioDetalhe.presencial'), moeda(financial.receitaPorOrigem.presencial)],
        ] },
        { title: t('adminRelatorioDetalhe.byProfessional'), columns: [t('comum.profissional'), t('comum.faturamento')], rows: entries(financial.receitaPorProfissional) },
        { title: t('relatorioDetalhe.byService'), columns: [t('comum.servico'), t('comum.faturamento')], rows: entries(financial.receitaPorServico) },
        { title: t('relatorioDetalhe.byPayment'), columns: [t('comum.forma'), t('comum.faturamento')], rows: entries(relabelFormasPagamento(financial.receitaPorFormaPagamento)) },
        { title: t('adminRelatorioDetalhe.commissionByProf'), columns: [t('comum.profissional'), t('comum.comissao')], rows: entries(financial.comissaoPorProfissional) },
      ];
      if (Object.keys(financial.receitaPorConvenio).length > 0) {
        tables.push({ title: t('relatorioDetalhe.byConvenio'), columns: [t('comum.convenio'), t('comum.faturamento')], rows: entries(financial.receitaPorConvenio) });
      }
      return {
        titulo,
        stats: [
          { label: t('comum.faturamento'), value: moeda(financial.receitaTotal) },
          { label: t('relatorioDetalhe.fin.paidAppointments'), value: String(financial.totalAtendimentos) },
          { label: t('adminRelatorios.sum.avgTicket'), value: moeda(financial.ticketMedio) },
          { label: t('adminRelatorioDetalhe.discounts'), value: moeda(financial.descontosTotais) },
          { label: t('adminRelatorioDetalhe.commission'), value: moeda(financial.comissaoTotal) },
          ...(financial.estornos > 0 ? [{ label: t('financeiro.res.estornos'), value: moeda(financial.estornos) }] : []),
        ],
        tables,
      };
    }
    if (category === 'operacional' && operational) {
      return {
        titulo,
        stats: [
          { label: t('relatorioDetalhe.op.total'), value: String(operational.totalAgendamentos) },
          { label: t('relatorioDetalhe.op.completed'), value: String(operational.concluidos) },
          { label: t('relatorioDetalhe.op.canceled'), value: String(operational.cancelados) },
          { label: t('relatorioDetalhe.noShow'), value: String(operational.ausentes) },
          { label: t('relatorioDetalhe.op.cancelRateShort'), value: `${operational.taxaCancelamento.toFixed(1)}%` },
          { label: t('relatorioDetalhe.op.noShowRateShort'), value: `${operational.taxaAusencia.toFixed(1)}%` },
        ],
        tables: [
          { title: t('relatorioDetalhe.op.apptsByDay'), columns: [t('comum.data'), t('relatorioDetalhe.appointments')], rows: operational.agendamentosPorDia.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'pico' && peak) {
      return {
        titulo,
        stats: [],
        tables: [
          { title: t('relatorioDetalhe.peak.byHour'), columns: [t('comum.hora'), t('relatorioDetalhe.appointments')], rows: peak.dadosPorHora.filter((h) => h.count > 0).map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]) },
          { title: t('relatorioDetalhe.peak.byWeekday'), columns: [t('comum.dia'), t('relatorioDetalhe.appointments')], rows: peak.dadosPorDiaSemana.map((d) => [DIAS_SEMANA[d.weekday], d.count]) },
        ],
      };
    }
    if (category === 'clientes' && clients) {
      return {
        titulo,
        stats: [
          { label: t('adminRelatorioDetalhe.totalRegistered'), value: String(clients.totalPacientes) },
          { label: t('adminRelatorioDetalhe.newInPeriod'), value: String(clients.novosPacientes) },
          { label: t('adminRelatorioDetalhe.recurring'), value: String(clients.recorrentes) },
          { label: t('adminRelatorioDetalhe.retention'), value: `${clients.taxaRetencao.toFixed(1)}%` },
        ],
        tables: [
          { title: t('adminRelatorioDetalhe.newClientsByDay'), columns: [t('comum.data'), t('adminRelatorioDetalhe.newClients')], rows: clients.novosPacientesPorDia.map((d) => [shortDate(d.date), d.value]) },
        ],
      };
    }
    if (category === 'vendas_servicos' && serviceSales.length > 0) {
      const fat = serviceSales.reduce((a, r) => a + r.receitaTotal, 0);
      const com = serviceSales.reduce((a, r) => a + r.comissaoTotal, 0);
      return {
        titulo,
        stats: [
          { label: t('relatorioDetalhe.svc.tableTitle'), value: String(serviceSales.length) },
          { label: t('comum.faturamento'), value: moeda(fat) },
          { label: t('comum.comissao'), value: moeda(com) },
        ],
        tables: [
          { title: t('relatorioDetalhe.svc.tableTitle'), columns: [t('comum.servico'), t('relatorioDetalhe.appointments'), t('comum.faturamento'), t('comum.comissao')], rows: serviceSales.map((r) => [r.servicoNome, r.count, moeda(r.receitaTotal), moeda(r.comissaoTotal)]) },
        ],
      };
    }
    if (category === 'vendas_produtos' && productSales.length > 0) {
      const fat = productSales.reduce((a, r) => a + r.receitaTotal, 0);
      const com = productSales.reduce((a, r) => a + r.comissaoTotal, 0);
      return {
        titulo,
        stats: [
          { label: t('relatorioDetalhe.prod.tableTitle'), value: String(productSales.length) },
          { label: t('comum.faturamento'), value: moeda(fat) },
          { label: t('comum.comissao'), value: moeda(com) },
        ],
        tables: [
          { title: t('relatorioDetalhe.prod.tableTitle'), columns: [t('comum.produto'), t('comum.quantidade'), t('comum.faturamento'), t('comum.comissao')], rows: productSales.map((r) => [r.produtoNome, r.quantidade, moeda(r.receitaTotal), moeda(r.comissaoTotal)]) },
        ],
      };
    }
    if (category === 'orcamentos' && conversao && conversao.enviados > 0) {
      const taxa = (n: number) => `${n.toFixed(1)}%`;
      return {
        titulo,
        stats: [
          { label: t('orcamento.conv.taxa'), value: taxa(conversao.taxa) },
          { label: t('orcamento.conv.enviados'), value: String(conversao.enviados) },
          { label: t('orcamento.conv.aprovados'), value: String(conversao.aprovados) },
          { label: t('orcamento.conv.valorAprovado'), value: moeda(conversao.valorAprovado) },
        ],
        tables: [
          {
            title: t('orcamento.conv.porProfTitulo'),
            columns: [t('comum.profissional'), t('orcamento.conv.enviados'), t('orcamento.conv.aprovados'), t('orcamento.conv.taxa'), t('orcamento.conv.valorAprovado')],
            rows: conversao.porProfissional.map((p) => [p.nome ?? t('orcamento.conv.semProfissional'), p.enviados, p.aprovados, taxa(p.taxa), moeda(p.valorAprovado)]),
          },
        ],
      };
    }
    if (category === 'cupons' && cupons && cupons.usos > 0) {
      return {
        titulo,
        stats: [
          { label: t('cupomClinica.rel.usos'), value: String(cupons.usos) },
          { label: t('cupomClinica.rel.clientes'), value: String(cupons.clientes) },
          { label: t('cupomClinica.descontoDado'), value: moeda(cupons.desconto) },
          { label: t('cupomClinica.rel.vendido'), value: moeda(cupons.vendido) },
        ],
        tables: [
          {
            title: t('cupomClinica.rel.maisTitulo'),
            columns: [t('cupomClinica.rel.colItem'), t('cupomClinica.usos'), t('cupomClinica.descontoDado')],
            rows: cupons.maisAgendados.map((i) => [itemCupom(t, i.tipo, i.nome), i.usos, moeda(i.desconto)]),
          },
          {
            title: t('cupomClinica.rel.porCupomTitulo'),
            columns: [t('cupomClinica.rel.colCupom'), t('cupomClinica.usos'), t('cupomClinica.rel.colClientes'), t('cupomClinica.descontoDado')],
            rows: cupons.porCupom.map((c) => [c.codigo, c.usos, c.clientes, moeda(c.desconto)]),
          },
          {
            title: t('cupomClinica.rel.quemTitulo'),
            columns: [t('cupomClinica.rel.colCliente'), t('cupomClinica.rel.colCupom'), t('cupomClinica.rel.colItem'), t('cupomClinica.rel.colUsadoEm'), t('cupomClinica.rel.colAtendimento'), t('cupomClinica.desconto')],
            rows: cupons.quemUsou.map((u) => [
              u.clienteNome,
              u.codigo,
              itemCupom(t, u.pacoteContratadoId ? 'pacote' : 'servico', u.servicoNome),
              dataCurta(u.criadoEm, lang),
              u.agendamentoId && u.dataHora ? dataHoraCurta(u.dataHora, lang) : '',
              moeda(u.desconto),
            ]),
          },
        ],
      };
    }
    if (category === 'margem' && margem && margem.relatorio.atendimentos > 0) {
      const m = margem.relatorio;
      const pct = (p: number | null) => (p == null ? t('insumos.margem.semReceita') : `${p.toFixed(1)}%`);
      return {
        titulo,
        stats: [
          { label: t('insumos.margem.total'), value: `${moeda(m.margem)} (${pct(m.pct)})` },
          { label: t('insumos.margem.receita'), value: moeda(m.receita) },
          { label: t('insumos.margem.insumos'), value: moeda(m.custoInsumos) },
          { label: t('insumos.margem.comissao'), value: moeda(m.comissao) },
          ...(m.aReceber > 0 ? [{ label: t('insumos.margem.aReceber'), value: moeda(m.aReceber) }] : []),
        ],
        tables: [
          {
            title: t('insumos.margem.porServico'),
            columns: [t('comum.servico'), t('relatorioDetalhe.appointments'), t('insumos.margem.receita'), t('insumos.margem.aReceber'), t('insumos.margem.insumos'), t('insumos.margem.comissao'), t('insumos.margem.margem'), '%'],
            rows: m.porServico.map((x) => [x.servicoNome ?? t('insumos.margem.semServico'), x.atendimentos, moeda(x.receita), moeda(x.aReceber), moeda(x.custoInsumos), moeda(x.comissao), moeda(x.margem), pct(x.pct)]),
          },
        ],
      };
    }
    return null;
  }, [category, financial, operational, peak, clients, serviceSales, productSales, conversao, cupons, margem, t, lang, DIAS_SEMANA]);

  const handleExport = () => {
    try {
      if (isComissao) {
        if (commissionsView.length === 0) return toast.error(t('relatorioDetalhe.noExportData'));
        const qtdLabel = isComissaoProduto ? t('relatorioDetalhe.prod.units') : t('relatorioDetalhe.appointments');
        downloadCsv(slug, [t('comum.profissional'), qtdLabel, t('comum.faturamento'), t('comum.comissao'), t('adminRelatorioDetalhe.percentOnRev'), t('periodo.label')],
          commissionsView.map((r) => [r.profissionalNome, r.quantidade, csvMoney(r.faturamento), csvMoney(r.comissao),
            `${r.percentual.toFixed(1)}%`, `${shortDate(r.dataInicio)} – ${shortDate(r.dataFim)}`]));
      } else if (category === 'vendas_servicos') {
        if (serviceSales.length === 0) return toast.error(t('relatorioDetalhe.noExportData'));
        downloadCsv(slug, [t('comum.servico'), t('relatorioDetalhe.appointments'), t('comum.faturamento'), t('comum.comissao')],
          serviceSales.map((r) => [r.servicoNome, r.count, csvMoney(r.receitaTotal), csvMoney(r.comissaoTotal)]));
      } else if (category === 'vendas_produtos') {
        if (productSales.length === 0) return toast.error(t('relatorioDetalhe.noExportData'));
        downloadCsv(slug, [t('comum.produto'), t('comum.quantidade'), t('comum.faturamento'), t('comum.comissao')],
          productSales.map((r) => [r.produtoNome, r.quantidade, csvMoney(r.receitaTotal), csvMoney(r.comissaoTotal)]));
      } else if (category === 'financeiro' && financial) {
        downloadCsv(slug, [t('comum.data'), t('comum.faturamento')],
          financial.receitaPorDia.map((d) => [d.date, csvMoney(d.value)]));
      } else if (category === 'operacional' && operational) {
        downloadCsv(slug, [t('comum.data'), t('relatorioDetalhe.appointments')],
          operational.agendamentosPorDia.map((d) => [d.date, d.value]));
      } else if (category === 'clientes' && clients) {
        downloadCsv(slug, [t('comum.data'), t('adminRelatorioDetalhe.newClients')],
          clients.novosPacientesPorDia.map((d) => [d.date, d.value]));
      } else if (category === 'orcamentos' && conversao && conversao.enviados > 0) {
        downloadCsv(slug, [t('comum.profissional'), t('orcamento.conv.enviados'), t('orcamento.conv.aprovados'), t('orcamento.conv.taxa'), t('orcamento.conv.valorAprovado')],
          conversao.porProfissional.map((p) => [p.nome ?? t('orcamento.conv.semProfissional'), p.enviados, p.aprovados, `${p.taxa.toFixed(1)}%`, csvMoney(p.valorAprovado)]));
      } else if (category === 'cupons' && cupons && cupons.usos > 0) {
        downloadCsv(slug, [t('cupomClinica.rel.colCliente'), t('cupomClinica.rel.colCupom'), t('cupomClinica.rel.colItem'), t('cupomClinica.rel.colUsadoEm'), t('cupomClinica.rel.colAtendimento'), t('cupomClinica.desconto')],
          cupons.quemUsou.map((u) => [
            u.clienteNome,
            u.codigo,
            itemCupom(t, u.pacoteContratadoId ? 'pacote' : 'servico', u.servicoNome),
            dataCurta(u.criadoEm, lang),
            u.agendamentoId && u.dataHora ? dataHoraCurta(u.dataHora, lang) : '',
            csvMoney(u.desconto),
          ]));
      } else if (category === 'margem' && margem && margem.relatorio.atendimentos > 0) {
        downloadCsv(slug, [t('comum.servico'), t('relatorioDetalhe.appointments'), t('insumos.margem.receita'), t('insumos.margem.recebido'), t('insumos.margem.aReceber'), t('insumos.margem.insumos'), t('insumos.margem.comissao'), t('insumos.margem.margem'), '%'],
          margem.relatorio.porServico.map((s) => [s.servicoNome ?? t('insumos.margem.semServico'), s.atendimentos, csvMoney(s.receita), csvMoney(s.recebido), csvMoney(s.aReceber), csvMoney(s.custoInsumos),
            csvMoney(s.comissao), csvMoney(s.margem), s.pct == null ? '' : `${s.pct.toFixed(1)}%`]));
      } else if (category === 'pico' && peak) {
        downloadCsv(slug, [t('comum.hora'), t('relatorioDetalhe.appointments')],
          peak.dadosPorHora.map((h) => [`${String(h.hour).padStart(2, '0')}h`, h.count]));
      } else {
        toast.error(t('relatorioDetalhe.exportUnavailable'));
      }
    } catch (e) {
      toast.error(humanizeError(e, t('relatorioDetalhe.exportError')));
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
    // Trocar o período rápido deixa duas buscas no ar: só a última escreve na tela.
    let atual = true;
    const guardar = <T,>(gravar: (v: T) => void, v: T) => { if (atual) gravar(v); };
    (async () => {
      try {
        if (category === 'financeiro') {
          guardar(setFinancial, await reportsRepo.getAdminFinancial(clinicaAtivaId, range));
        } else if (category === 'comissoes') {
          guardar(setCommissions, await reportsRepo.getAdminCommissionLinesAtendimentos(clinicaAtivaId, range));
        } else if (category === 'comissoes_produtos') {
          guardar(setCommissions, await reportsRepo.getAdminCommissionLinesProdutos(clinicaAtivaId, range));
        } else if (category === 'operacional') {
          guardar(setOperational, await reportsRepo.getAdminOperational(clinicaAtivaId, range));
        } else if (category === 'pico') {
          guardar(setPeak, await reportsRepo.getAdminPeakTime(clinicaAtivaId, range));
        } else if (category === 'clientes') {
          guardar(setClients, await reportsRepo.getAdminClientReport(clinicaAtivaId, range));
        } else if (category === 'vendas_servicos') {
          guardar(setServiceSales, await reportsRepo.getAdminServiceSales(clinicaAtivaId, range));
        } else if (category === 'vendas_produtos') {
          guardar(setProductSales, await reportsRepo.getAdminProductSales(clinicaAtivaId, range));
        } else if (category === 'orcamentos') {
          guardar(setConversao, resumoConversao(await orcamentosRepo.enviadosNoPeriodo(clinicaAtivaId, range.start, range.end)));
        } else if (category === 'cupons') {
          guardar(setCupons, relatorioCupons(await cuponsClinicaRepo.usosNoPeriodo(clinicaAtivaId, range.start, range.end)));
        } else if (category === 'margem') {
          const p = periodoDaMargem(range.start, range.end);
          guardar(setMargem, { relatorio: relatorioMargem(await insumosRepo.margem(clinicaAtivaId, p.de, p.ate)), cortado: p.cortado });
        }
      } catch (e) {
        if (atual) setError(humanizeError(e, '__LOAD_ERR__'));
      } finally {
        if (atual) setLoading(false);
      }
    })();
    return () => { atual = false; };
  }, [category, range, clinicaAtivaId, tentativa]);

  const curto = (d: Date) => d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });
  const podeImprimir = !loading && !error && (isComissao ? commissionsView.length > 0 : !!printData);
  const quantidadeLabel = isComissaoProduto ? t('relatorioDetalhe.prod.units') : t('relatorioDetalhe.appointments');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/admin/reports-admin')}
        title={t(CATEGORY_SHORT_KEY[category] ?? 'relatorioDetalhe.fallbackTitle')}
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
            <button type="button" onClick={handleExport} className="icon-btn" aria-label={t('relatorioDetalhe.exportCsv')} title={t('relatorioDetalhe.exportCsv')}>
              <Download className="h-5 w-5" />
            </button>
          )}
          {podeImprimir && (
            <button
              type="button"
              onClick={() => window.print()}
              className="icon-btn"
              aria-label={isComissao ? t('adminRelatorioDetalhe.fechamentoPdf') : t('relatorioDetalhe.exportPdf')}
              title={isComissao ? t('adminRelatorioDetalhe.fechamentoPdf') : t('relatorioDetalhe.exportPdf')}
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
            aria-label={t('adminRelatorioDetalhe.filterByProf')}
          >
            <option value="">{t('adminRelatorioDetalhe.allProfessionals')}</option>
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
          titulo={isComissaoProduto ? t('adminRelatorioDetalhe.comissaoTituloProd') : t('adminRelatorioDetalhe.comissaoTituloAtend')}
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
          title={t('relatorioDetalhe.errorTitle')}
          description={error === '__LOAD_ERR__' ? t('relatorioDetalhe.loadError') : error}
          action={
            <Button variant="outline" onClick={() => setTentativa((n) => n + 1)}>
              {t('comum.tryAgain')}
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
      ) : category === 'orcamentos' ? (
        <ConversaoView resumo={conversao} />
      ) : category === 'cupons' ? (
        <RelatorioCuponsView relatorio={cupons} />
      ) : category === 'margem' ? (
        <FeatureGate feature="relatorios_avancados">
          <RelatorioMargemView relatorio={margem?.relatorio ?? null} cortado={!!margem?.cortado} />
        </FeatureGate>
      ) : (
        <EmptyState title={t('adminRelatorioDetalhe.categoryNotFound')} />
      )}
    </div>
  );
}

// ====== Financeiro (o que a clínica faturou) =====================
function FinancialView({ report }: { report: AdminFinancialReport | null }) {
  const t = useT();
  if (!report) return <Loading variant="relatorio" />;
  const porForma = relabelFormasPagamento(report.receitaPorFormaPagamento);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('comum.faturamento')}
        value={moeda(report.receitaTotal)}
        partes={[
          { label: t('relatorioDetalhe.fin.paidAppointments'), value: String(report.totalAtendimentos) },
          { label: t('adminRelatorios.sum.avgTicket'), value: moeda(report.ticketMedio) },
          { label: t('adminRelatorioDetalhe.discounts'), value: moeda(report.descontosTotais) },
        ]}
      />

      <Secao eyebrow={t('relatorioDetalhe.inPeriod')} titulo={t('relatorioDetalhe.fin.evolution')}>
        {report.receitaPorDia.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={t('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.receitaPorDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              formatar={moeda}
              titulo={t('relatorioDetalhe.fin.evolution')}
            />
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={t('relatorioDetalhe.origin')} titulo={t('adminRelatorioDetalhe.byType')}>
        <Breakdown data={porTipo(report, t)} format="currency" />
        {report.estornos > 0 && (
          <p className="num mt-3 text-sm text-ink-muted">{t('adminRelatorioDetalhe.estornosNota', { valor: moeda(report.estornos) })}</p>
        )}
      </Secao>

      <Secao eyebrow={t('relatorioDetalhe.received')} titulo={t('adminRelatorioDetalhe.byOrigin')}>
        <Breakdown
          data={{
            [t('adminRelatorioDetalhe.online')]: report.receitaPorOrigem.online,
            [t('adminRelatorioDetalhe.presencial')]: report.receitaPorOrigem.presencial,
          }}
          format="currency"
        />
      </Secao>

      <Secao eyebrow={t('relatorioDetalhe.received')} titulo={t('relatorioDetalhe.byPayment')}>
        {/* Com uma forma só, o anel repete a lista: mostra só a lista. */}
        {Object.keys(porForma).length > 1 && (
          <Grafico className="mb-3">
            <GraficoRosca
              dados={Object.entries(porForma).map(([nome, valor]) => ({ nome, valor }))}
              formatar={moeda}
              titulo={t('relatorioDetalhe.byPayment')}
            />
          </Grafico>
        )}
        <Breakdown data={porForma} format="currency" />
      </Secao>

      <Secao eyebrow={t('relatorioDetalhe.origin')} titulo={t('adminRelatorioDetalhe.byProfessional')}>
        <Breakdown data={report.receitaPorProfissional} format="currency" />
      </Secao>

      <Secao eyebrow={t('relatorioDetalhe.origin')} titulo={t('relatorioDetalhe.byService')}>
        <Breakdown data={report.receitaPorServico} format="currency" />
      </Secao>

      {Object.keys(report.receitaPorConvenio).length > 0 && (
        <Secao eyebrow={t('relatorioDetalhe.received')} titulo={t('relatorioDetalhe.byConvenio')}>
          <Breakdown data={report.receitaPorConvenio} format="currency" />
        </Secao>
      )}

      <Secao eyebrow={t('adminRelatorioDetalhe.payoutEyebrow')} titulo={t('adminRelatorioDetalhe.commission')}>
        {Object.keys(report.comissaoPorProfissional).length === 0 ? (
          <EmptyState icon={<ComissaoAtendimentos />} variant="compact" title={t('adminRelatorioDetalhe.noCommissions')} />
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-bg-card px-4 py-3 shadow-card">
              <span className="num block text-2xl font-bold text-ink">{moeda(report.comissaoTotal)}</span>
              <span className="block text-sm text-ink-muted">{t('adminRelatorioDetalhe.payoutSub')}</span>
            </div>
            <Breakdown data={report.comissaoPorProfissional} format="currency" />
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
  if (rows.length === 0) return <EmptyState icon={<ComissaoAtendimentos />} title={t('adminRelatorioDetalhe.noCommissionsReg')} />;
  const totalFat = rows.reduce((acc, r) => acc + r.faturamento, 0);
  const totalCom = rows.reduce((acc, r) => acc + r.comissao, 0);
  const totalQtd = rows.reduce((acc, r) => acc + r.quantidade, 0);
  const porProf = new Map<string, number>();
  for (const r of rows) porProf.set(r.profissionalId, (porProf.get(r.profissionalId) ?? 0) + 1);
  const fmtRange = (a: string, b: string) => (a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);

  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('relatorioDetalhe.svc.totalCommission')}
        value={moeda(totalCom)}
        partes={[
          { label: t('adminRelatorioDetalhe.professionals'), value: String(porProf.size) },
          { label: quantidadeLabel, value: String(totalQtd) },
          { label: t('comum.faturamento'), value: moeda(totalFat) },
        ]}
      />

      <Secao eyebrow={t('adminRelatorioDetalhe.payoutEyebrow')} titulo={t('adminRelatorioDetalhe.byProfessional')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.comissao - a.comissao)
            .map((r, i) => {
              const detalhe = t(produto ? 'adminRelatorioDetalhe.comRowProd' : 'adminRelatorioDetalhe.comRowAtend', {
                n: r.quantidade,
                fat: moeda(r.faturamento),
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
        <p className="mt-3 text-sm text-ink-muted">{t('adminRelatorioDetalhe.commissionNote')}</p>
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
        label={t('adminRelatorioDetalhe.newInPeriod')}
        value={String(report.novosPacientes)}
        partes={[
          { label: t('adminRelatorioDetalhe.totalRegistered'), value: String(report.totalPacientes) },
          { label: t('adminRelatorioDetalhe.recurring'), value: String(report.recorrentes) },
          { label: t('adminRelatorioDetalhe.retention'), value: `${report.taxaRetencao.toLocaleString(lang, { maximumFractionDigits: 1 })}%` },
        ]}
      />
      <Secao eyebrow={t('relatorioDetalhe.inPeriod')} titulo={t('adminRelatorioDetalhe.newClientsByDay')}>
        {report.novosPacientesPorDia.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={t('adminRelatorioDetalhe.noNewClients')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.novosPacientesPorDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              nome={t('adminRelatorioDetalhe.newClients')}
              inteiros
              cor={COLOR_ACCENT}
              titulo={t('adminRelatorioDetalhe.newClientsByDay')}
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
  if (rows.length === 0) return <EmptyState icon={<VazioRelatorio />} title={t('relatorioDetalhe.svc.empty')} />;
  const receitaTotal = rows.reduce((acc, r) => acc + r.receitaTotal, 0);
  const comissaoTotal = rows.reduce((acc, r) => acc + r.comissaoTotal, 0);
  const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('comum.faturamento')}
        value={moeda(receitaTotal)}
        partes={[
          { label: t('relatorioDetalhe.appointments'), value: String(totalCount) },
          { label: t('comum.comissao'), value: moeda(comissaoTotal) },
        ]}
      />
      <Secao eyebrow={t('relatorioDetalhe.prod.topEyebrow')} titulo={t('relatorioDetalhe.byService')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.receitaTotal - a.receitaTotal)
            .map((r) => ({
              id: r.servicoId,
              nome: r.servicoNome,
              valor: r.receitaTotal,
              detalhe: t('adminRelatorioDetalhe.svcRow', { n: r.count, com: moeda(r.comissaoTotal) }),
            }))}
        />
      </Secao>
    </div>
  );
}

// ====== Vendas de produtos =======================================
function ProductSalesView({ rows }: { rows: ProductSaleRow[] }) {
  const t = useT();
  if (rows.length === 0) return <EmptyState icon={<VazioRelatorio />} title={t('relatorioDetalhe.prod.empty')} />;
  const receitaTotal = rows.reduce((acc, r) => acc + r.receitaTotal, 0);
  const comissaoTotal = rows.reduce((acc, r) => acc + r.comissaoTotal, 0);
  const totalQty = rows.reduce((acc, r) => acc + r.quantidade, 0);
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('comum.faturamento')}
        value={moeda(receitaTotal)}
        partes={[
          { label: t('relatorioDetalhe.prod.units'), value: String(totalQty) },
          { label: t('comum.comissao'), value: moeda(comissaoTotal) },
        ]}
      />
      <Secao eyebrow={t('relatorioDetalhe.prod.topEyebrow')} titulo={t('relatorioDetalhe.com.byProduct')}>
        <ListaVendas
          itens={[...rows]
            .sort((a, b) => b.receitaTotal - a.receitaTotal)
            .map((r) => ({
              id: r.produtoId,
              nome: r.produtoNome,
              valor: r.receitaTotal,
              detalhe: t('adminRelatorioDetalhe.prodRow', { n: r.quantidade, com: moeda(r.comissaoTotal) }),
            }))}
        />
      </Secao>
    </div>
  );
}
