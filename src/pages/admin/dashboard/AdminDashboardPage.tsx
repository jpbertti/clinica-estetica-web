import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import {
  dashboardRepo,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Loading } from '@/components/common/Loading';
import { OnboardingChecklist } from '@/components/common/OnboardingChecklist';
import { ActivityRow } from '@/components/common/ActivityRow';
import { PendingAppointmentsCard } from '@/components/admin/PendingAppointmentsCard';
import { SuaPagina } from '@/features/pagina/SuaPagina';
import { ResumoRetornos } from '@/features/retornos/ResumoRetornos';
import { ResumoAniversarios } from '@/features/aniversarios/ResumoAniversarios';
import { ResumoOrcamentos } from '@/features/orcamentos/ResumoOrcamentos';
import { ResumoInsumos } from '@/features/insumos/ResumoInsumos';
import { ResumoSemConfirmacao } from '@/features/confirmacao/ResumoSemConfirmacao';
import { useCartoesProntos } from '@/features/painel/useCartoesProntos';
import { moeda, dataBR, diaMes, horaMin } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { textoIndice, textoMedia } from '@/features/satisfacao/satisfacao';

type Period =
  | 'Hoje'
  | 'Últimos 7 dias'
  | 'Últimos 30 dias'
  | 'Mês Atual'
  | 'Mês Passado'
  | 'Ano Atual'
  | 'Todo o período'
  | 'Personalizado';

const EMPTY_ACTIVITIES: DashboardAtividade[] = [];

const PERIODS: Period[] = [
  'Hoje',
  'Últimos 7 dias',
  'Últimos 30 dias',
  'Mês Atual',
  'Mês Passado',
  'Ano Atual',
  'Todo o período',
  'Personalizado',
];

const PERIOD_KEY: Record<Period, string> = {
  'Hoje': 'painel.period.hoje',
  'Últimos 7 dias': 'painel.period.7',
  'Últimos 30 dias': 'painel.period.30',
  'Mês Atual': 'painel.period.mesAtual',
  'Mês Passado': 'painel.period.mesPassado',
  'Ano Atual': 'painel.period.anoAtual',
  'Todo o período': 'painel.period.todo',
  'Personalizado': 'painel.period.custom',
};

function rangeFor(period: Period, customStart?: string, customEnd?: string): { start: Date; end: Date } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  let start: Date;
  switch (period) {
    case 'Hoje':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      break;
    case 'Últimos 7 dias':
      start = new Date(now);
      start.setDate(now.getDate() - 7);
      break;
    case 'Últimos 30 dias':
      start = new Date(now);
      start.setDate(now.getDate() - 30);
      break;
    case 'Mês Atual':
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'Mês Passado':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return { start, end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59) };
    case 'Ano Atual':
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case 'Personalizado': {
      const s = customStart ? new Date(`${customStart}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
      const e = customEnd ? new Date(`${customEnd}T23:59:59`) : end;
      return { start: s, end: e };
    }
    case 'Todo o período':
      start = new Date(2000, 0, 1);
      break;
  }
  return { start, end };
}

const CalendarioAgendar = iconeSistema('calendario-agendar');
const Brilho = iconeSistema('brilho');
const AdicionarProfissional = iconeSistema('adicionar-profissional');
const CaixaRegistradora = iconeSistema('caixa-registradora');
const Relatorios = iconeSistema('relatorios');
const Configuracoes = iconeSistema('configuracoes');
const VazioRelatorio = iconeSistema('vazio-relatorio');

export default function AdminDashboardPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  // Mantém o filtro ao voltar de um card (detalhe) — o estado vem via navegação.
  // Ao entrar por outra tela (caixa, produtos…) não há state → volta para "Hoje".
  const navState = useLocation().state as
    | { dashPeriod?: Period; dashCS?: string; dashCE?: string }
    | null;
  const [period, setPeriod] = useState<Period>(navState?.dashPeriod ?? 'Hoje');
  const [customStart, setCustomStart] = useState(navState?.dashCS ?? '');
  const [customEnd, setCustomEnd] = useState(navState?.dashCE ?? '');
  const [periodOpen, setPeriodOpen] = useState(false);
  const periodRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (periodRef.current && !periodRef.current.contains(e.target as Node)) {
        setPeriodOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Em "Personalizado" só busca quando as duas datas estão definidas.
  const aguardandoDatas = period === 'Personalizado' && (!customStart || !customEnd);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'dashboard', clinicaAtivaId, period, customStart, customEnd],
    enabled: !!clinicaAtivaId && !aguardandoDatas,
    queryFn: async () => {
      const { start, end } = rangeFor(period, customStart, customEnd);
      const [s, acts] = await Promise.all([
        dashboardRepo.getStats(clinicaAtivaId as string, start, end),
        dashboardRepo.getRecentActivities(clinicaAtivaId as string, 5),
      ]);
      return { stats: s, activities: acts };
    },
  });

  const stats = data?.stats ?? null;
  const activities = data?.activities ?? EMPTY_ACTIVITIES;
  const cartoesProntos = useCartoesProntos(clinicaAtivaId);
  const loading = !!clinicaAtivaId && ((isLoading && !aguardandoDatas) || !cartoesProntos);

  const { start: rangeStart, end: rangeEnd } = rangeFor(period, customStart, customEnd);
  const periodLabel =
    period === 'Personalizado' && customStart && customEnd
      ? `${dataBR(customStart)} – ${dataBR(customEnd)}`
      : t(PERIOD_KEY[period]);
  const goDetail = (metric: string) =>
    navigate(
      `/admin/dashboard/detalhes/${metric}?ini=${rangeStart.toISOString()}&fim=${rangeEnd.toISOString()}&label=${encodeURIComponent(periodLabel)}`,
      { state: { dashPeriod: period, dashCS: customStart, dashCE: customEnd } },
    );

  const periodPicker = (
    <div ref={periodRef} className="relative">
      <button
        type="button"
        onClick={() => setPeriodOpen((v) => !v)}
        aria-expanded={periodOpen}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-divider bg-bg-card px-4 text-sm font-semibold text-primary shadow-card hover:bg-bg"
      >
        {periodLabel}
        <ChevronDown className="h-4 w-4" />
      </button>
      {periodOpen && (
        <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPeriod(p);
                if (p !== 'Personalizado') setPeriodOpen(false);
              }}
              className={cn(
                'flex w-full items-center px-3 py-2 text-left text-sm hover:bg-bg',
                p === period && 'font-bold text-primary'
              )}
            >
              {t(PERIOD_KEY[p])}
            </button>
          ))}
          {period === 'Personalizado' && (
            <div className="border-t border-divider px-3 py-2">
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('periodo.de')}</label>
              <input
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={(e) => setCustomStart(e.target.value)}
                className="input-field mb-2"
              />
              <label className="mb-1 block text-xs font-semibold text-ink-muted">{t('periodo.ate')}</label>
              <input
                type="date"
                value={customEnd}
                min={customStart || undefined}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  const acoesRapidas = (
    <section>
      <p className="eyebrow">{t('painel.shortcuts')}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('painel.quickActions')}</h2>
      <div className="grid grid-cols-3 gap-3">
        <ActionTile icon={<CalendarioAgendar />} title={t('painel.newAppointment')} onClick={() => navigate('/admin/agendamentos/novo')} />
        <ActionTile icon={<Brilho />} title={t('painel.newProcedure')} onClick={() => navigate('/admin/servicos/novo')} />
        <ActionTile icon={<AdicionarProfissional />} title={t('painel.newProfessional')} onClick={() => navigate('/admin/profissionais/novo')} />
        <ActionTile icon={<CaixaRegistradora />} title={t('painel.viewCash')} onClick={() => navigate('/admin/caixa')} />
        <ActionTile icon={<Relatorios />} title={t('painel.viewReports')} onClick={() => navigate('/admin/reports-admin')} />
        <ActionTile icon={<Configuracoes />} title={t('navegacao.configuracoes')} onClick={() => navigate('/admin/configuracoes')} />
      </div>
    </section>
  );

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('navegacao.painel')} actions={periodPicker} />

      {loading ? (
        <Loading variant="painel" />
      ) : (
        /*
         * Celular: uma coluna, na ordem dos `order-*`: faturamento, indicadores,
         * primeiros passos e ações rápidas (fechada a lista: ações e Meu plano), resumos e atividades.
         * No computador a coluna da direita fica na ordem do código (`lg:order-none`).
         * Computador: largura toda, em duas colunas: números e atividades à esquerda;
         * à direita, primeiros passos e ações rápidas no alto, depois os resumos.
         */
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="contents lg:flex lg:flex-col lg:gap-8">
            <div className="order-1 flex flex-col gap-3">
              {/* Faturamento: um cartão só, total em cima e as partes embaixo */}
              <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
                <button
                  type="button"
                  onClick={() => goDetail('fat_total')}
                  className="block w-full rounded-xl px-3 pb-3 pt-3 text-left transition hover:bg-white/5"
                >
                  <span className="text-xs font-medium text-accent-bright">{t('painel.revenue')}</span>
                  <span key={stats?.faturamento} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white lg:text-4xl">
                    {moeda(stats?.faturamento ?? 0)}
                  </span>
                </button>
                <div className="grid grid-cols-2 border-t border-white/10 pt-1">
                  <RevenuePart label={t('navegacao.servicos')} value={moeda(stats?.faturamentoProcedimentos ?? 0)} onClick={() => goDetail('fat_procedimentos')} />
                  <RevenuePart label={t('painel.products')} value={moeda(stats?.faturamentoProdutos ?? 0)} onClick={() => goDetail('fat_produtos')} />
                  {/* Pacotes e outras entradas só aparecem quando houve. */}
                  {!!stats?.faturamentoPacotes && (
                    <RevenuePart label={t('financeiro.res.receita_pacotes')} value={moeda(stats.faturamentoPacotes)} onClick={() => goDetail('fat_pacotes')} />
                  )}
                  {!!stats?.faturamentoOutras && (
                    <RevenuePart label={t('financeiro.res.receita_outras')} value={moeda(stats.faturamentoOutras)} onClick={() => goDetail('fat_outras')} />
                  )}
                </div>
              </div>

              {/* Só aparece quando há o que fazer */}
              <PendingAppointmentsCard variant="row" />
            </div>

            <section className="order-2">
              <p className="eyebrow">{t('painel.inPeriod')}</p>
              <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('painel.indicators')}</h2>
              <div className="anim-stagger grid grid-cols-3 gap-3">
                <StatTile label={t('painel.appts')} value={stats?.totalAtendimentos} onClick={() => goDetail('atendimentos')} />
                <StatTile label={t('painel.confirmed')} value={stats?.confirmados} onClick={() => goDetail('confirmados')} />
                <StatTile label={t('painel.completed')} value={stats?.totalProcedimentos} onClick={() => goDetail('concluidos')} />
                <StatTile label={t('painel.canceled')} value={stats?.cancelados} onClick={() => goDetail('cancelados')} />
                <StatTile label={t('painel.noShow')} value={stats?.noShow} onClick={() => goDetail('no_show')} />
                {/* Satisfação (12.5): índice em cima; média e total no rótulo. */}
                <StatTile
                  label={t('painel.satisfaction')}
                  value={textoIndice(stats?.satisfacao.indice ?? null)}
                  detalhe={
                    stats?.satisfacao.total
                      ? stats.satisfacao.total === 1
                        ? t('painel.satisfactionUm', { media: textoMedia(stats.satisfacao.media, lang) })
                        : t('painel.satisfactionN', { media: textoMedia(stats.satisfacao.media, lang), n: stats.satisfacao.total })
                      : undefined
                  }
                  onClick={() => goDetail('avaliacoes')}
                />
                <StatTile label={t('painel.clientsBase')} value={stats?.totalClientes} onClick={() => goDetail('clientes')} />
                <StatTile label={t('painel.remindersSent')} value={stats?.lembretesEnviados} onClick={() => goDetail('lembretes_enviados')} />
                <StatTile label={t('painel.remindersNotSent')} value={stats?.lembretesNaoEnviados} alert={!!stats?.lembretesNaoEnviados} onClick={() => goDetail('lembretes_nao_enviados')} />
              </div>
            </section>

            <section className="order-6">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="eyebrow">{t('painel.latest')}</p>
                  <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('painel.recentActivities')}</h2>
                </div>
                <button type="button" onClick={() => navigate('/admin/atividades')} className="link-action text-sm">
                  {t('painel.viewAll')}
                </button>
              </div>
              {activities.length === 0 ? (
                <EmptyState icon={<VazioRelatorio />} variant="compact" title={t('painel.noActivity')} />
              ) : (
                <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                  {activities.slice(0, 3).map((a) => (
                    <ActivityRow key={a.id} a={a} quando={relativeTime(new Date(a.criadoEm), t)} onClick={() => navigate(`/admin/atividades/${a.id}`)} />
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="contents lg:flex lg:flex-col lg:gap-8">
            {/* Sua página, primeiros passos e ações rápidas: lista e ações; fechada ou pronta, ações e Meu plano. */}
            <div className="order-3 lg:order-none flex flex-col gap-8">
              {clinicaAtivaId && <SuaPagina clinicaId={clinicaAtivaId} />}
              {clinicaAtivaId ? <OnboardingChecklist clinicaId={clinicaAtivaId} acoes={acoesRapidas} /> : acoesRapidas}
            </div>

            {/* Sem confirmação (13.6): só aparece quando há quem ligar. */}
            {clinicaAtivaId && (
              <div className="order-4 lg:order-none empty:hidden">
                <ResumoSemConfirmacao clinicaId={clinicaAtivaId} />
              </div>
            )}

            {clinicaAtivaId && (
              <div className="order-5 lg:order-none empty:hidden">
                <ResumoRetornos clinicaId={clinicaAtivaId} />
              </div>
            )}

            {clinicaAtivaId && (
              <div className="order-5 lg:order-none empty:hidden">
                <ResumoAniversarios clinicaId={clinicaAtivaId} />
              </div>
            )}

            {clinicaAtivaId && (
              <div className="order-5 lg:order-none empty:hidden">
                <ResumoOrcamentos clinicaId={clinicaAtivaId} />
              </div>
            )}

            {clinicaAtivaId && (
              <div className="order-5 lg:order-none empty:hidden">
                <ResumoInsumos clinicaId={clinicaAtivaId} />
              </div>
            )}

          </aside>
        </div>
      )}
    </div>
  );
}

function RevenuePart({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl px-3 py-2 text-left transition hover:bg-white/5">
      <span className="block text-xs text-white/70">{label}</span>
      <span key={value} className="anim-swap num block text-base font-semibold text-white">{value}</span>
    </button>
  );
}

/** Indicador (DESIGN.md › Painel): número em cima, rótulo embaixo; âmbar só quando há algo a fazer. */
function StatTile({
  label,
  value,
  detalhe,
  alert,
  onClick,
}: {
  label: string;
  value?: number | string;
  /** Linha pequena embaixo do rótulo (ex.: média e total da satisfação). */
  detalhe?: string;
  alert?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
        alert ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
      )}
    >
      <span key={value} className={cn('anim-swap num text-2xl font-bold leading-tight', alert ? 'text-status-warning' : 'text-ink')}>
        {value ?? 0}
      </span>
      <span className={cn('mt-1 text-xs leading-snug', alert ? 'font-semibold text-status-warning' : 'text-ink-muted')}>
        {label}
        {detalhe && <span className="num block">{detalhe}</span>}
      </span>
    </button>
  );
}

function ActionTile({ icon, title, onClick }: { icon: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-bg-card p-3 text-center shadow-card transition hover:bg-bg"
    >
      <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      <span className="text-xs font-semibold leading-snug text-primary">{title}</span>
    </button>
  );
}

function relativeTime(d: Date, t: (k: string) => string) {
  const now = Date.now();
  const diff = Math.floor((now - d.getTime()) / 60_000);
  if (diff < 60) return `${Math.max(diff, 0)} ${t('painel.minAgo')}`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)} ${t('painel.hourAgo')}`;
  return `${diaMes(d)} ${horaMin(d)}`;
}
