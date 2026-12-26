import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ChevronRight } from 'lucide-react';
import { GraficoBarras } from '@/components/charts/Graficos';
import { superAdminRepo } from '@/repositories/superAdmin';
import type { AssinaturaStatus } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  linhasDoMes,
  listarMensalidades,
  mesAtual,
  totaisDoMes,
  type MensalidadeClinica,
} from '@/features/mensalidades/mensalidades';
import { ClinicaMensalidadeModal, LinhaMensalidade } from '@/features/mensalidades/MensalidadesUI';
import { Destaque, Grafico, Secao } from '@/features/relatorios/RelatorioUI';
import { moeda, dataBR, mesCurto } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { COLOR_ACCENT } from '@/theme/tokens';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');

type Period = '30' | '90' | '365' | 'all';
type Tom = 'success' | 'warning' | 'error' | 'info' | 'neutral';

/** desde (ISO) para um período relativo; null = tudo. */
function desdeFromPeriod(p: Period): string | null {
  if (p === 'all') return null;
  const d = new Date();
  d.setDate(d.getDate() - Number(p));
  return d.toISOString();
}

const STATUS_TOM: Record<string, Tom> = {
  ativa: 'success',
  trial: 'info',
  inadimplente: 'error',
  cancelada: 'error',
  expirada: 'warning',
};
const STATUS_ORDEM = ['ativa', 'trial', 'inadimplente', 'cancelada', 'expirada'] as const;

export default function SuperDashboardPage() {
  const t = useT();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('30');
  const desde = useMemo(() => desdeFromPeriod(period), [period]);

  const { data, isLoading, isError, refetch } = useQuery({
    ...DE_APOIO,
    queryKey: ['super', 'dashboard', period],
    queryFn: () => superAdminRepo.getDashboard(desde),
    staleTime: 60 * 1000,
  });

  const statusLabel = (s: AssinaturaStatus | string | null) => (s ? t(`superPainel.status.${s}`) : t('superPainel.status.sem'));

  const periods: { key: Period; label: string }[] = [
    { key: '30', label: t('superPainel.period.30') },
    { key: '90', label: t('superPainel.period.90') },
    { key: '365', label: t('superPainel.period.365') },
    { key: 'all', label: t('superPainel.period.all') },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('superPainel.title')} subtitle={t('superPainel.subtitle')} />

      <GrupoDeslizante valor={period} role="radiogroup" aria-label={t('superPainel.periodLabel')} className="mb-6 flex flex-wrap gap-2">
        {periods.map((p) => (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={cn(
              'press h-9 shrink-0 rounded-full border px-4 text-sm font-semibold',
              period === p.key ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink-muted hover:text-primary',
            )}
          >
            <span className="relative">{p.label}</span>
          </button>
        ))}
      </GrupoDeslizante>

      {isLoading ? (
        <Loading variant="relatorio" />
      ) : isError || !data ? (
        <EmptyState
          title={t('superPainel.loadError')}
          action={
            <button type="button" className="btn-outline" onClick={() => refetch()}>
              {t('comum.tryAgain')}
            </button>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          <Destaque
            label={t('superPainel.kpi.faturamento')}
            value={moeda(data.kpis.faturamentoPeriodo)}
            partes={[
              { label: t('superPainel.kpi.mrr'), value: moeda(data.kpis.mrr) },
              { label: t('superPainel.kpi.inadimplentes'), value: String(data.kpis.assinaturas.inadimplente) },
              { label: t('superPainel.kpi.atRiskLabel'), value: moeda(data.kpis.inadimplentesValor) },
            ]}
          />

          <ResumoMensalidades />

          <Secao eyebrow={t('superPainel.eyebrowPlatform')} titulo={t('superPainel.numbersTitle')}>
            <dl className="grid grid-cols-3 divide-x divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <Numero label={t('superPainel.kpi.clinicas')} valor={data.kpis.clinicasTotal} apoio={`${data.kpis.clinicasAtivas} ${t('superPainel.kpi.activeSuffix')}`} />
              <Numero label={t('superPainel.kpi.profissionais')} valor={data.kpis.profissionaisTotal} apoio={`${data.kpis.adminsTotal} ${t('superPainel.kpi.admins')}`} />
              <Numero label={t('superPainel.kpi.clientes')} valor={data.kpis.clientesTotal} />
            </dl>
          </Secao>

          <Secao eyebrow={t('superPainel.eyebrowSubs')} titulo={t('superPainel.byStatus')}>
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {STATUS_ORDEM.map((s) => (
                <li key={s} className="flex items-center justify-between gap-3 px-4 py-3">
                  <Badge tone={STATUS_TOM[s]}>{t(`superPainel.status.${s}`)}</Badge>
                  <span className="num text-base font-semibold text-ink">{data.kpis.assinaturas[s]}</span>
                </li>
              ))}
            </ul>
          </Secao>

          <Secao eyebrow={t('superPainel.eyebrowTrend')} titulo={t('superPainel.chart.faturamento')}>
            <Grafico>
              <GraficoBarras
                dados={data.serie.map((s) => ({ rotulo: s.mes, valor: s.faturamento }))}
                formatar={moeda}
                rotuloEixo={(m) => mesCurto(m)}
                titulo={t('superPainel.chart.faturamento')}
              />
            </Grafico>
          </Secao>

          <Secao eyebrow={t('superPainel.eyebrowTrend')} titulo={t('superPainel.chart.novasClinicas')}>
            <Grafico>
              <GraficoBarras
                dados={data.serie.map((s) => ({ rotulo: s.mes, valor: s.novasClinicas }))}
                inteiros
                cor={COLOR_ACCENT}
                rotuloEixo={(m) => mesCurto(m)}
                titulo={t('superPainel.chart.novasClinicas')}
              />
            </Grafico>
          </Secao>

          <Secao eyebrow={t('superPainel.eyebrowClinics')} titulo={t('superPainel.clinicsTitle')}>
            {data.clinicas.length === 0 ? (
              <EmptyState icon={<VazioRelatorio />} variant="compact" title={t('superPainel.empty')} />
            ) : (
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {data.clinicas.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/super/clinicas/${c.id}`)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg',
                        !c.ativo && 'opacity-60',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-lg font-bold text-primary">{c.nome}</span>
                          <Badge tone={STATUS_TOM[c.status ?? ''] ?? 'neutral'}>{statusLabel(c.status)}</Badge>
                          {!c.ativo && <Badge tone="neutral">{t('superPainel.inactive')}</Badge>}
                        </span>
                        <span className="block text-sm text-ink-muted">
                          {[
                            c.plano ?? t('comum.semPlano'),
                            c.proximoVencimento ? t('superPainel.dueOn', { data: dataBR(c.proximoVencimento) }) : null,
                          ].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block text-sm text-ink-muted">
                          {t('superPainel.rowCounts', { p: c.profissionais, c: c.clientes })}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="num block text-base font-semibold text-ink">{moeda(c.faturamento)}</span>
                        <span className="num block text-sm text-ink-muted">{t('superPainel.perMonth', { v: moeda(c.valorMensal) })}</span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Secao>
        </div>
      )}
    </div>
  );
}

/** Mensalidades do mês: quantas pagaram e quem precisa de contato (vencidas e em aberto). */
function ResumoMensalidades() {
  const t = useT();
  const navigate = useNavigate();
  const [aberta, setAberta] = useState<MensalidadeClinica | null>(null);
  const { data } = useQuery({ ...DE_APOIO, queryKey: ['super', 'mensalidades'], queryFn: listarMensalidades, staleTime: 60 * 1000 });
  const linhas = useMemo(() => linhasDoMes(data ?? [], mesAtual()), [data]);
  if (!data) return null;
  const totais = totaisDoMes(linhas);
  const atencao = linhas.filter((l) => l.situacao === 'vencido' || l.situacao === 'aberto');

  return (
    <Secao eyebrow={t('mensalidades.dash.eyebrow')} titulo={t('mensalidades.dash.title')}>
      <div className="flex flex-col gap-3">
        <dl className="grid grid-cols-3 divide-x divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <Numero label={t('mensalidades.f.pagas')} valor={totais.pagas} />
          <Numero label={t('mensalidades.f.abertas')} valor={totais.abertas} />
          <Numero label={t('mensalidades.f.vencidas')} valor={totais.vencidas} alerta={totais.vencidas > 0} />
        </dl>
        {atencao.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('mensalidades.dash.allPaid')}</p>
        ) : (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {atencao.map((l) => (
              <LinhaMensalidade key={l.clinica.id} linha={l} onAbrir={() => setAberta(l.clinica)} />
            ))}
          </ul>
        )}
        <Button variant="outline" className="w-full" onClick={() => navigate('/super/mensalidades')}>
          {t('mensalidades.dash.seeAll')}
        </Button>
      </div>
      <ClinicaMensalidadeModal clinica={aberta} onClose={() => setAberta(null)} />
    </Secao>
  );
}

function Numero({ label, valor, apoio, alerta }: { label: string; valor: number; apoio?: string; alerta?: boolean }) {
  return (
    <div className="min-w-0 px-3 py-4 text-center sm:px-4">
      <dt className="truncate text-sm text-ink-muted">{label}</dt>
      <dd className={cn('num text-2xl font-bold', alerta ? 'text-status-error' : 'text-ink')}>{valor}</dd>
      {apoio && <dd className="truncate text-xs text-ink-muted">{apoio}</dd>}
    </div>
  );
}
