// Abas de lista da ficha: histórico de agendamentos, compras, pacotes e avaliações.
import { MoreVertical, ShoppingBag, Star } from 'lucide-react';
import type { CompraCliente } from '@/repositories/products';
import type { AppointmentModel, EvaluationModel, PacoteContratadoModel } from '@/types/models';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { moeda, dataBR, horaBR } from '@/utils/format';
import { getPaymentInfo } from '@/utils/formaPagamento';
import { faltaPacote, pctPagoOnlinePacote, seloAgendamento, seloPacote } from '@/utils/seloPagamento';
import { useT } from '@/i18n';
import { tomStatusAgendamento } from '@/utils/statusAgendamento';
import { progressoPacote, situacaoPacote, statusLabel } from './fichaCliente';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioAvaliacoes = iconeSistema('vazio-avaliacoes');
const VazioPacotes = iconeSistema('vazio-pacotes');
const VazioSacola = iconeSistema('vazio-sacola');
const VazioAgenda = iconeSistema('vazio-agenda');

export function AppointmentsList({
  appointments,
  onAction,
}: {
  appointments: AppointmentModel[];
  onAction: (a: AppointmentModel) => void;
}) {
  const t = useT();
  if (appointments.length === 0)
    return <EmptyState icon={<VazioAgenda />} title={t('clienteDetalhe.noAppts')} />;
  return (
    <section>
      <p className="eyebrow">
        {appointments.length === 1 ? t('agenda.countOne') : t('agenda.countMany', { n: appointments.length })}
      </p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('clienteDetalhe.history')}</h2>
      <ul className="anim-stagger divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        {appointments.map((a) => {
          const pi = getPaymentInfo(a);
          const selo = seloAgendamento(a);
          const blocked = a.status === 'no_show' || a.status === 'ausente';
          return (
            <li key={a.id} className="flex items-start gap-3 px-4 py-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-primary">{a.servicoNome ?? t('comum.servico')}</p>
                <p className="mt-1 truncate text-sm text-ink-muted">
                  <span className="num">{dataBR(a.dataHora)} · {horaBR(a.dataHora)}</span>
                  {a.profissionalNome ? ` · ${a.profissionalNome}` : ''}
                </p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge tone={tomStatusAgendamento(a.status)}>{statusLabel(t, a.status)}</Badge>
                    {selo?.tipo === 'online' && !blocked ? (
                      <Badge tone="success">{t('agendamentoDetalhe.paidOnline')}{pi.formaLabel ? ` · ${pi.formaLabel}` : ''}</Badge>
                    ) : selo?.tipo === 'parcial' && !blocked ? (
                      <Badge tone="warning">{t('agendamentoDetalhe.paidPartial', { pct: selo.pct })}</Badge>
                    ) : pi.isPaid && !blocked ? (
                      <Badge tone="success">{t('clienteDetalhe.paidBadge')}{pi.formaLabel ? ` · ${pi.formaLabel}` : ''}</Badge>
                    ) : pi.isSinal && !blocked ? (
                      <Badge tone="warning">{t('clienteDetalhe.sinalBadge')}{pi.formaLabel ? ` · ${pi.formaLabel}` : ''}</Badge>
                    ) : (
                      <Badge tone="neutral">{t('clienteDetalhe.unpaidBadge')}</Badge>
                    )}
                  </div>
                  {a.valorTotal != null && (
                    <span className="num shrink-0 text-base font-semibold text-ink">{moeda(a.valorTotal)}</span>
                  )}
                </div>
                {pi.isSinal && !blocked && (
                  <p className="mt-1 text-sm text-ink-muted">
                    {t('clienteDetalhe.paid')} <span className="num">{moeda(pi.paidAmount)}</span> · {t('clienteDetalhe.remaining')}{' '}
                    <span className="num">{moeda(pi.remaining)}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onAction(a)}
                aria-label={t('comum.acoes')}
                title={t('comum.acoes')}
                className="icon-btn shrink-0"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ProductsList({ products, onOpenDetail }: { products: CompraCliente[]; onOpenDetail: (p: CompraCliente) => void }) {
  const t = useT();
  if (products.length === 0)
    return <EmptyState icon={<VazioSacola />} title={t('clienteDetalhe.noProducts')} />;
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {products.map((p) => (
          <li key={p.id}>
            <button type="button"
              onClick={() => onOpenDetail(p)}
              className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-bg"
            >
              <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                {p.produtos?.imagem_url ? (
                  <img loading="lazy" decoding="async" src={p.produtos.imagem_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-primary">
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-base font-semibold text-primary">
                  {p.produtos?.nome ?? t('comum.produto')}
                </p>
                <p className="text-xs text-ink-muted">
                  {p.quantidade ?? 1}× · {dataBR(p.criado_em)}
                </p>
              </div>
              <p className="font-bold text-accent">{moeda(Number(p.valor_total ?? 0))}</p>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function PackagesList({
  packages,
  onOpenDetail,
}: {
  packages: PacoteContratadoModel[];
  onOpenDetail: (p: PacoteContratadoModel) => void;
}) {
  const t = useT();
  if (packages.length === 0)
    return <EmptyState icon={<VazioPacotes />} title={t('clienteDetalhe.noPackages')} />;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {packages.map((pkg) => {
        const progress = progressoPacote(pkg);
        return (
          <Card key={pkg.id}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-base font-semibold text-primary">
                {pkg.template?.titulo ?? t('clienteDetalhe.pkgFallback')}
              </p>
              <Badge tone={situacaoPacote(pkg.status).tom}>{t(situacaoPacote(pkg.status).chave)}</Badge>
            </div>
            <p className="mt-2 text-xs text-ink-muted">
              {(pkg.sessoesRealizadas ?? 0)}/{pkg.sessoesTotais} {t('clienteDetalhe.sessionsDone')}
            </p>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-divider">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-bold">
              {pkg.reembolsoPendente ? (
                <span className="text-status-warning">{t('clienteDetalhe.pkgRefundPending')}</span>
              ) : pkg.reembolsadoEm ? (
                <span className="text-ink-muted">{t('clienteDetalhe.pkgRefundedOn', { data: dataBR(pkg.reembolsadoEm) })}</span>
              ) : pkg.pagoOnline ? (
                <span className="text-status-success">{t('appCliente.pkg.paidOnline')}</span>
              ) : seloPacote(pkg) === 'misto' ? (
                <span className="text-status-success">{t('appCliente.pkg.paidMixed')}</span>
              ) : pkg.pago || pkg.caixaId ? (
                <span className="text-status-success">{t('clienteDetalhe.paidBadge')}</span>
              ) : seloPacote(pkg) === 'parcial' && pkg.status !== 'cancelado' ? (
                <span className="text-accent">
                  {t('agendamentoDetalhe.paidPartial', { pct: pctPagoOnlinePacote(pkg) })} ·{' '}
                  {t('orcamento.falta', { valor: moeda(faltaPacote(pkg)) })}
                </span>
              ) : pkg.status === 'cancelado' ? (
                <span className="text-ink-muted">{t('status.cancelado')}</span>
              ) : (
                <span className="text-status-error">{t('clienteDetalhe.unpaidBadge')}</span>
              )}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <p className="text-xs text-ink-muted">{t('clienteDetalhe.contractedOn')} {dataBR(pkg.dataContratacao)}</p>
              {(pkg.status !== 'cancelado' || pkg.reembolsoPendente || pkg.reembolsadoEm) && (
                <Button variant="text" size="sm" onClick={() => onOpenDetail(pkg)}>
                  {t('comum.verDetalhes')}
                </Button>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function EvaluationsList({
  evaluations,
  onOpenDetail,
}: {
  evaluations: EvaluationModel[];
  onOpenDetail: (e: EvaluationModel) => void;
}) {
  const t = useT();
  if (evaluations.length === 0)
    return <EmptyState icon={<VazioAvaliacoes />} title={t('clienteDetalhe.noEvaluations')} />;
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {evaluations.map((ev) => (
          <li key={ev.id}>
            <button type="button"
              onClick={() => onOpenDetail(ev)}
              className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-bg"
            >
              <div className="flex-1 min-w-0">
                <p className="truncate text-base font-semibold text-primary">
                  {ev.serviceName ?? t('comum.servico')}
                </p>
                <div className="mt-1 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Star
                      key={i}
                      className={cn(
                        'h-4 w-4',
                        i <= ev.nota ? 'fill-accent text-accent-bright' : 'text-divider'
                      )}
                    />
                  ))}
                </div>
                {ev.comentario && (
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{ev.comentario}</p>
                )}
                <p className="mt-1 text-xs text-ink-muted">{dataBR(ev.criadoEm)}</p>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
