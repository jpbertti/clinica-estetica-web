import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { reportsRepo } from '@/repositories/reports';
import { useAuth } from '@/stores/auth';
import { Card } from '@/components/ui/Card';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { FeatureGate } from '@/features/flags/FeatureGate';
import {
  PeriodFilter,
  buildRange,
  type PeriodKey,
} from '@/components/common/PeriodFilter';

const RelFinanceiro = iconeSistema('relatorio-financeiro');
const ComAtendimentos = iconeSistema('comissao-atendimentos');
const ComProdutos = iconeSistema('comissao-produtos');
const Cupom = iconeSistema('cupom');
const Relogio = iconeSistema('relogio');
const Clientes2 = iconeSistema('clientes2');
const Faturamento = iconeSistema('faturamento');
const Calendario = iconeSistema('calendario');
const Produtos = iconeSistema('produtos');
const Pacotes = iconeSistema('vazio-pacotes');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const TicketMedio = iconeSistema('ticket-medio');
const VendaProdutos = iconeSistema('venda-produtos');
const VendaServico = iconeSistema('venda-servico');
const Orcamentos = iconeSistema('orcamentos');
const Insumos = iconeSistema('insumos');
const Desempenho = iconeSistema('desempenho-operacional');

/** Seções de relatório consideradas "avançadas" (gated por plano). */
const ADVANCED_SECTIONS = new Set([
  'relatorios.section.operacional',
  'relatorios.section.vendas',
]);

const REPORTS: {
  id: string;
  sectionKey: string;
  titleKey: string;
  descKey: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'financeiro', sectionKey: 'relatorios.section.financeiro', titleKey: 'adminRelatorios.fin.title', descKey: 'adminRelatorios.fin.desc', icon: RelFinanceiro },
  { id: 'comissoes', sectionKey: 'relatorios.section.financeiro', titleKey: 'adminRelatorios.com.title', descKey: 'adminRelatorios.com.desc', icon: ComAtendimentos },
  { id: 'comissoes_produtos', sectionKey: 'relatorios.section.financeiro', titleKey: 'adminRelatorios.comprod.title', descKey: 'adminRelatorios.comprod.desc', icon: ComProdutos },
  { id: 'cupons', sectionKey: 'relatorios.section.financeiro', titleKey: 'adminRelatorios.cupons.title', descKey: 'adminRelatorios.cupons.desc', icon: Cupom },
  { id: 'operacional', sectionKey: 'relatorios.section.operacional', titleKey: 'adminRelatorios.op.title', descKey: 'adminRelatorios.op.desc', icon: Desempenho },
  { id: 'pico', sectionKey: 'relatorios.section.operacional', titleKey: 'adminRelatorios.pico.title', descKey: 'adminRelatorios.pico.desc', icon: Relogio },
  { id: 'clientes', sectionKey: 'relatorios.section.clientes', titleKey: 'adminRelatorios.cli.title', descKey: 'adminRelatorios.cli.desc', icon: Clientes2 },
  { id: 'vendas_produtos', sectionKey: 'relatorios.section.vendas', titleKey: 'adminRelatorios.vprod.title', descKey: 'adminRelatorios.vprod.desc', icon: VendaProdutos },
  { id: 'vendas_servicos', sectionKey: 'relatorios.section.vendas', titleKey: 'adminRelatorios.vserv.title', descKey: 'adminRelatorios.vserv.desc', icon: VendaServico },
  { id: 'orcamentos', sectionKey: 'relatorios.section.vendas', titleKey: 'adminRelatorios.orc.title', descKey: 'adminRelatorios.orc.desc', icon: Orcamentos },
  { id: 'margem', sectionKey: 'relatorios.section.vendas', titleKey: 'insumos.margem.titulo', descKey: 'insumos.margem.desc', icon: Insumos },
];

export default function AdminRelatoriosPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [periodKey, setPeriodKey] = useState<PeriodKey>('mes_atual');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const aguardandoDatas = periodKey === 'personalizado' && (!customStart || !customEnd);

  const { data: resumo, isLoading } = useQuery({
    queryKey: ['admin', 'relatorios-resumo', clinicaAtivaId, periodKey, customStart, customEnd],
    enabled: !!clinicaAtivaId && !aguardandoDatas,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const range = buildRange(periodKey, customStart, customEnd);
      const [fin, op, clients] = await Promise.all([
        reportsRepo.getAdminFinancial(cId, range),
        reportsRepo.getAdminOperational(cId, range),
        reportsRepo.getAdminClientReport(cId, range),
      ]);
      return {
        revenue: fin.receitaTotal,
        porTipo: fin.receitaPorTipo,
        appointments: op.concluidos,
        ticketMedio: fin.ticketMedio,
        growth: fin.crescimentoReceita,
        novos: clients.novosPacientes,
      };
    },
  });

  const loading = isLoading && !aguardandoDatas && !!clinicaAtivaId;
  const revenue = resumo?.revenue ?? 0;
  const porTipo = resumo?.porTipo ?? { servicos: 0, pacotes: 0, produtos: 0, outras: 0 };
  const temMais = porTipo.pacotes > 0 || porTipo.outras > 0;
  const appointments = resumo?.appointments ?? 0;
  const ticketMedio = resumo?.ticketMedio ?? 0;
  const growth = resumo?.growth ?? 0;
  const novos = resumo?.novos ?? 0;

  const goDetails = (cat: string) => {
    const extra = periodKey === 'personalizado' ? `&ini=${customStart}&fim=${customEnd}` : '';
    navigate(`/admin/reports-admin/detalhes/${cat}?periodo=${periodKey}${extra}`);
  };

  const grouped = REPORTS.reduce<Record<string, typeof REPORTS>>((acc, r) => {
    (acc[r.sectionKey] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={t('navegacao.relatorios')}
        subtitle={t('adminRelatorios.subtitle')}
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
              title={t('adminRelatorios.sum.totalRevenue')}
              value={moeda(revenue)}
              icon={<Faturamento />}
              trendLabel={t('adminRelatorios.sum.tudoQueEntrou')}
              growth={growth}
            />
            <SummaryCard
              title={t('painel.revenueProc')}
              value={moeda(porTipo.servicos)}
              icon={<Calendario />}
              trendLabel={t('profissional.rel.inPeriod')}
            />
            <SummaryCard
              title={t('painel.revenueProd')}
              value={moeda(porTipo.produtos)}
              icon={<Produtos />}
              trendLabel={t('profissional.rel.inPeriod')}
            />
          </div>
          {temMais && (
            <div className={cn('mb-3 grid grid-cols-1 gap-3', porTipo.pacotes > 0 && porTipo.outras > 0 && 'md:grid-cols-2')}>
              {porTipo.pacotes > 0 && (
                <SummaryCard title={t('financeiro.res.receita_pacotes')} value={moeda(porTipo.pacotes)} icon={<Pacotes />} trendLabel={t('profissional.rel.inPeriod')} />
              )}
              {porTipo.outras > 0 && (
                <SummaryCard title={t('financeiro.res.receita_outras')} value={moeda(porTipo.outras)} icon={<Faturamento />} trendLabel={t('profissional.rel.inPeriod')} />
              )}
            </div>
          )}
          <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            <SummaryCard
              title={t('profissional.rel.appointments')}
              value={String(appointments)}
              icon={<CalendarioConfirmado />}
              trendLabel={t('profissional.rel.completed')}
            />
            <SummaryCard
              title={t('adminRelatorios.sum.avgTicket')}
              value={moeda(ticketMedio)}
              icon={<TicketMedio />}
              trendLabel={t('profissional.rel.perAppointment')}
            />
            <SummaryCard
              title={t('adminRelatorios.sum.newClients')}
              value={String(novos)}
              icon={<Clientes2 />}
              trendLabel={t('profissional.rel.inPeriod')}
            />
          </div>
        </>
      )}

      <div className="mb-2">
        <h2 className="font-display text-2xl font-bold text-primary">{t('profissional.rel.detailedReports')}</h2>
        <p className="text-sm text-ink-muted">{t('adminRelatorios.detailedDesc')}</p>
      </div>

      <div className="space-y-6">
        {Object.entries(grouped).map(([sectionKey, items]) => {
          const grid = (
            <MenuList>
              {items.map((r) => {
                const Icon = r.icon;
                return (
                  <MenuItem
                    key={r.id}
                    icone={<Icon />}
                    titulo={t(r.titleKey)}
                    descricao={t(r.descKey)}
                    onClick={() => goDetails(r.id)}
                  />
                );
              })}
            </MenuList>
          );
          return (
            <div key={sectionKey}>
              <p className="eyebrow mb-2">
                {t(sectionKey)}
              </p>
              {ADVANCED_SECTIONS.has(sectionKey) ? (
                <FeatureGate feature="relatorios_avancados">{grid}</FeatureGate>
              ) : (
                grid
              )}
            </div>
          );
        })}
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
        <p className="text-xs font-semibold text-ink-muted">{title}</p>
        <span className="text-accent">{icon}</span>
      </div>
      <p className="num text-2xl font-bold text-primary">{value}</p>
      {hasGrowth ? (
        <p
          className={cn(
            'mt-1 inline-flex items-center gap-1 text-xs font-bold',
            isPositive ? 'text-status-success' : 'text-status-error'
          )}
        >
          {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {growth!.toFixed(1)}% {trendLabel}
        </p>
      ) : (
        <p className="mt-1 text-xs font-semibold text-ink-muted">{trendLabel}</p>
      )}
    </Card>
  );
}
