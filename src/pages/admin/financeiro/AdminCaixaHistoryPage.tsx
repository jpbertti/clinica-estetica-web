import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { caixaRepo, calcSaldoEsperado, type CaixaDetailedStats, type MudancaCaixa } from '@/repositories/caixa';
import { useAuth } from '@/stores/auth';
import type { CaixaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { moeda, dataBR, dataHoraBR, horaBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

const POR_PAGINA = 30;
const EMPTY_CAIXAS: CaixaModel[] = [];

const FORMA_KEY: Record<string, string> = {
  dinheiro: 'formaPagamento.dinheiro',
  pix: 'formaPagamento.pix',
  cartao_credito: 'formaPagamento.cartao_credito',
  cartao_debito: 'formaPagamento.cartao_debito',
  transferencia: 'formaPagamento.transferencia',
  convenio: 'formaPagamento.convenio',
  outro: 'formaPagamento.outro',
};

const CaixaFechado = iconeSistema('caixa-fechado');
const CaixaAberto = iconeSistema('caixa-aberto');
const VazioMovimentos = iconeSistema('vazio-movimentos');
const Historico = iconeSistema('historico');

export default function AdminCaixaHistoryPage() {
  const navigate = useNavigate();
  const t = useT();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  // Reabrir é só do admin (o banco também confere); a equipe com 'caixa' consulta.
  const podeReabrir = useAuth((s) => s.isAdmin());
  const [filterDate, setFilterDate] = useState<string>('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [detailTarget, setDetailTarget] = useState<CaixaModel | null>(null);
  const [detailStats, setDetailStats] = useState<CaixaDetailedStats | null>(null);
  const [mudancas, setMudancas] = useState<MudancaCaixa[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reopenTarget, setReopenTarget] = useState<CaixaModel | null>(null);
  const [motivo, setMotivo] = useState('');
  const [reabrindo, setReabrindo] = useState(false);
  const motivoValido = motivo.trim().length >= 3;

  const [limite, setLimite] = useState(POR_PAGINA);
  const { data: items = EMPTY_CAIXAS, isLoading: loading, isFetching, refetch } = useQuery({
    queryKey: ['admin', 'caixa-historico', clinicaAtivaId, filterDate, limite],
    enabled: !!clinicaAtivaId,
    // Ao pedir mais, mantém a lista na tela enquanto carrega.
    placeholderData: keepPreviousData,
    queryFn: () => caixaRepo.history(clinicaAtivaId as string, { limite, dia: filterDate || undefined }),
  });
  const load = async () => { await refetch(); };

  const filtered = useMemo(() => {
    if (!filterDate) return items;
    return items.filter((c) => {
      const d = new Date(c.abertoEm);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return key === filterDate;
    });
  }, [items, filterDate]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openDetail = async (c: CaixaModel) => {
    setDetailTarget(c);
    setDetailLoading(true);
    try {
      const [s, m] = await Promise.all([caixaRepo.getDetailedStats(c.id), caixaRepo.mudancas(c.id)]);
      setMudancas(m);
      setDetailStats(s);
    } catch (e) {
      toast.error(humanizeError(e, t('caixaHistorico.loadDetailError')));
    } finally {
      setDetailLoading(false);
    }
  };

  const fecharReabrir = () => {
    setReopenTarget(null);
    setMotivo('');
  };

  const handleReopen = async () => {
    if (!reopenTarget || !motivoValido) return;
    setReabrindo(true);
    try {
      await caixaRepo.reopen(reopenTarget.id, motivo);
      toast.success(t('caixaHistorico.reopened'));
      fecharReabrir();
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('caixaHistorico.reopenError')));
    } finally {
      setReabrindo(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(`${base}/caixa`)}
        title={t('caixaHistorico.title')}
      />

      {/* Filtro por data, sem moldura */}
      <div className="mb-8 flex items-end gap-2">
        <Input
          type="date"
          label={t('caixaHistorico.filterByDate')}
          value={filterDate}
          onChange={(e) => setFilterDate(e.target.value)}
          className="flex-1"
        />
        {filterDate && (
          <button
            type="button"
            onClick={() => setFilterDate('')}
            className="icon-btn mb-1"
            title={t('comum.limpar')}
            aria-label={t('comum.limpar')}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<VazioMovimentos />}
          title={filterDate ? `${t('caixaHistorico.noneOn')} ${dataBR(`${filterDate}T00:00:00`)}` : t('caixaHistorico.noHistory')}
          description={filterDate ? undefined : t('caixaHistorico.noHistoryDesc')}
        />
      ) : (
        <section>
          <p className="eyebrow">{filterDate ? dataBR(`${filterDate}T00:00:00`) : t('caixaHistorico.allEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {filtered.length === 1 ? t('caixaHistorico.countOne') : t('caixaHistorico.countMany', { n: filtered.length })}
          </h2>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {filtered.map((c) => {
              const isOpen = expanded.has(c.id);
              const isFechado = c.status === 'fechado';
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => toggle(c.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                  >
                    <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', isFechado ? 'bg-bg text-primary' : 'bg-soft-green text-primary')}>
                      {isFechado ? <CaixaFechado /> : <CaixaAberto />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="num text-base font-semibold text-primary">{dataBR(c.abertoEm)}</p>
                      <p className="truncate text-sm text-ink-muted">
                        {isFechado ? (
                          dataBR(c.fechadoEm) === dataBR(c.abertoEm) ? (
                            <>{t('caixaHistorico.closedAtShort')} <span className="num">{horaBR(c.fechadoEm)}</span></>
                          ) : (
                            <>{t('caixaHistorico.closedOn')} <span className="num">{dataHoraBR(c.fechadoEm)}</span></>
                          )
                        ) : (
                          <>{t('caixa.openedAtShort')} <span className="num">{horaBR(c.abertoEm)}</span></>
                        )}
                      </p>
                    </div>
                    <Badge tone={isFechado ? 'neutral' : 'success'}>
                      {isFechado ? t('caixaHistorico.closed') : t('caixaHistorico.open')}
                    </Badge>
                    <ChevronDown className={cn('h-5 w-5 shrink-0 text-ink-muted transition-transform', isOpen && 'rotate-180')} aria-hidden />
                  </button>
                  {isOpen && (
                    <div className="anim-swap border-t border-divider bg-bg/40 px-4 py-4">
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                        <Row label={t('caixa.initialBalance')} value={moeda(c.saldoInicial)} num />
                        <Row
                          label={t('caixaHistorico.finalBalanceReal')}
                          value={c.saldoFinalReal != null ? moeda(c.saldoFinalReal) : t('comum.naoInformado')}
                          num
                        />
                        <Row label={t('caixaHistorico.operator')} value={c.abertoPorNome ?? t('comum.naoInformado')} />
                        {c.observacoes && (
                          <div className="col-span-2">
                            <dt className="meta-label">{t('comum.observacoes')}</dt>
                            <dd className="text-sm text-ink">{c.observacoes}</dd>
                          </div>
                        )}
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button variant="primary" size="sm" onClick={() => openDetail(c)}>
                          {t('comum.verDetalhes')}
                        </Button>
                        {isFechado && podeReabrir && (
                          <Button variant="text" size="sm" leftIcon={<CaixaAberto />} onClick={() => setReopenTarget(c)}>
                            {t('caixaHistorico.reopen')}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {!filterDate && items.length >= limite && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" loading={isFetching} onClick={() => setLimite((n) => n + POR_PAGINA)}>
                {t('comum.showMore')}
              </Button>
            </div>
          )}
        </section>
      )}

      <Modal
        open={!!detailTarget}
        onClose={() => {
          setDetailTarget(null);
          setDetailStats(null);
          setMudancas([]);
        }}
        title={t('caixaHistorico.detailTitle')}
        subtitle={detailTarget ? dataHoraBR(detailTarget.abertoEm) : undefined}
        icon={<Historico />}
        size="lg"
      >
        {detailLoading || !detailStats ? (
          <Loading />
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg bg-soft-green p-4">
              <dl className="grid grid-cols-2 gap-y-1 text-sm">
                <dt className="text-primary/70">{t('caixaHistorico.opening')}</dt>
                <dd className="text-right font-bold text-primary">
                  {detailTarget ? dataHoraBR(detailTarget.abertoEm) : ''}
                </dd>
                <dt className="text-primary/70">{t('caixaHistorico.closing')}</dt>
                <dd className="text-right font-bold text-primary">
                  {detailTarget?.fechadoEm ? dataHoraBR(detailTarget.fechadoEm) : t('caixaHistorico.stillOpen')}
                </dd>
                <dt className="text-primary/70">{t('caixa.initialBalance')}</dt>
                <dd className="text-right font-bold text-primary">
                  {moeda(detailTarget?.saldoInicial ?? 0)}
                </dd>
                <dt className="text-primary/70">{t('caixaHistorico.entradasPlus')}</dt>
                <dd className="text-right font-bold text-status-success">
                  {moeda(detailStats.totalEntradas)}
                </dd>
                <dt className="text-primary/70">{t('caixaHistorico.saidasMinus')}</dt>
                <dd className="text-right font-bold text-status-error">
                  {moeda(detailStats.totalApenasSaidas)}
                </dd>
                <dt className="text-primary/70">{t('caixaHistorico.sangriasMinus')}</dt>
                <dd className="text-right font-bold text-status-warning">
                  {moeda(detailStats.totalSangrias)}
                </dd>
                <dt className="border-t border-primary/20 pt-2 font-bold text-primary">
                  {t('caixa.expectedBalance')}
                </dt>
                <dd className="border-t border-primary/20 pt-2 text-right num text-base font-bold text-primary">
                  {moeda(calcSaldoEsperado(detailTarget?.saldoInicial, detailStats))}
                </dd>
                <dt className="font-bold text-primary">{t('caixaHistorico.finalBalanceReal')}</dt>
                <dd className="text-right num text-base font-bold text-primary">
                  {detailTarget?.saldoFinalReal != null
                    ? moeda(detailTarget.saldoFinalReal)
                    : t('comum.naoInformado')}
                </dd>
              </dl>
            </div>

            {Object.entries(detailStats.porMeioPagamento).filter(([, v]) => v.valorTotal > 0).length > 0 && (
              <div>
                <p className="eyebrow mb-2">
                  {t('caixaHistorico.entradasByPayment')}
                </p>
                <ul className="divide-y divide-divider rounded-xl border border-divider bg-bg-card">
                  {Object.entries(detailStats.porMeioPagamento)
                    .filter(([, v]) => v.valorTotal > 0)
                    .sort((a, b) => b[1].valorTotal - a[1].valorTotal)
                    .map(([forma, v]) => (
                      <li key={forma} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span className="font-semibold text-primary">{FORMA_KEY[forma] ? t(FORMA_KEY[forma]) : forma}</span>
                        <span className="font-bold text-status-success">{moeda(v.valorTotal)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <SectionList
              title={t('caixa.entradas')}
              items={[
                ...detailStats.entradasAgendamentos.map((c) => ({
                  id: c.id,
                  title: c.titulo ?? 'Atendimento',
                  subtitle: c.cliente?.nome_completo ?? '',
                  value: Number(c.valor ?? 0),
                  positive: true,
                })),
                ...detailStats.entradasOutras.map((c) => ({
                  id: c.id,
                  title: c.titulo ?? 'Entrada',
                  subtitle: c.descricao ?? '',
                  value: Number(c.valor ?? 0),
                  positive: true,
                })),
              ]}
            />
            <SectionList
              title={t('caixa.saidas')}
              items={detailStats.saidasDetalhes.map((c) => ({
                id: c.id,
                title: c.titulo ?? 'Saída',
                subtitle: c.descricao ?? '',
                value: Number(c.valor ?? 0),
                positive: false,
              }))}
            />
            <SectionList
              title={t('caixa.sangrias')}
              items={detailStats.sangriasDetalhes.map((c) => ({
                id: c.id,
                title: c.titulo ?? 'Sangria',
                subtitle: c.descricao ?? '',
                value: Number(c.valor ?? 0),
                positive: false,
              }))}
            />
            {mudancas.length > 0 && (
              <div>
                <p className="eyebrow mb-2">{t('caixaHistorico.changes')}</p>
                <ul className="divide-y divide-divider rounded-xl border border-divider bg-bg-card">
                  {mudancas.map((m) => (
                    <li key={m.id} className="px-3 py-2 text-sm">
                      <p className="font-semibold text-primary">
                        {m.lancamento
                          ? t(m.acao === 'excluir' ? 'caixaHistorico.changeRemoved' : 'caixaHistorico.changeEdited')
                          : t('caixaHistorico.changeReopened')}
                        {m.valorAntes != null && (
                          <span className="num font-normal text-ink">
                            {' '}
                            {m.valorDepois != null && m.valorDepois !== m.valorAntes
                              ? t('caixaHistorico.changeFromTo', { de: moeda(m.valorAntes), para: moeda(m.valorDepois) })
                              : moeda(m.valorAntes)}
                          </span>
                        )}
                      </p>
                      {m.motivo && <p className="text-ink">{m.motivo}</p>}
                      <p className="text-ink-muted">
                        {[m.quem, dataHoraBR(m.quando)].filter(Boolean).join(' · ')}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!reopenTarget}
        onClose={reabrindo ? () => {} : fecharReabrir}
        title={t('caixaHistorico.reopenTitle')}
        subtitle={reopenTarget ? dataHoraBR(reopenTarget.abertoEm) : undefined}
        icon={<CaixaAberto />}
        size="sm"
      >
        <p className="text-sm text-ink-muted">{t('caixaHistorico.reopenMsg')}</p>
        <div className="mt-4">
          <Textarea
            id="motivo-reabrir"
            label={t('caixaHistorico.reopenReason')}
            placeholder={t('caixaHistorico.reopenReasonExample')}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={300}
            disabled={reabrindo}
          />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="cancel" onClick={fecharReabrir} disabled={reabrindo}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleReopen} loading={reabrindo} disabled={!motivoValido}>
            {t('caixaHistorico.reopen')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function Row({ label, value, num }: { label: string; value: string; num?: boolean }) {
  return (
    <div>
      <dt className="meta-label">{label}</dt>
      <dd className={cn('text-base text-ink', num && 'num')}>{value}</dd>
    </div>
  );
}

function SectionList({
  title,
  items,
}: {
  title: string;
  items: { id: string; title: string; subtitle: string; value: number; positive: boolean }[];
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="eyebrow mb-2">{title}</p>
      <ul className="divide-y divide-divider rounded-xl border border-divider bg-bg-card">
        {items.map((it) => (
          <li key={it.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <div className="flex-1 min-w-0">
              <p className="truncate text-base font-semibold text-primary">{it.title}</p>
              <p className="truncate text-sm text-ink-muted">{it.subtitle}</p>
            </div>
            <p className={cn('num font-semibold', it.positive ? 'text-status-success' : 'text-status-error')}>
              {it.positive ? '+' : '−'}
              {moeda(it.value)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
