// Diálogos da ficha: resumo da avaliação, detalhe da compra e sessões do pacote.
import { Layers, MessageSquare, ShoppingBag, Star } from 'lucide-react';
import type { CompraCliente } from '@/repositories/products';
import type { AppointmentModel, EvaluationModel, PacoteContratadoModel } from '@/types/models';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { currency, dateBR, dateTimeBR } from '@/utils/format';
import { useT } from '@/i18n';
import { tomStatusAgendamento } from '@/utils/statusAgendamento';
import { formaLabel, statusLabel } from './fichaCliente';

export function EvaluationDetailModal({
  evaluation,
  onClose,
}: {
  evaluation: EvaluationModel | null;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal
      open={!!evaluation}
      onClose={onClose}
      title={t('clidet.evalSummary')}
      icon={<Star className="h-5 w-5" />}
      size="sm"
    >
      {evaluation && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star
                key={i}
                className={cn(
                  'h-6 w-6',
                  i <= evaluation.nota ? 'fill-accent text-accent-bright' : 'text-divider'
                )}
              />
            ))}
          </div>
          <div className="space-y-1">
            <p><strong className="text-ink-muted">{t('common.servico')}:</strong> {evaluation.serviceName ?? t('common.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('common.profissional')}:</strong> {evaluation.professionalName ?? t('common.naoInformado')}</p>
            {evaluation.appointmentDate && (
              <p><strong className="text-ink-muted">{t('common.data')}:</strong> {dateBR(evaluation.appointmentDate)}</p>
            )}
            <p><strong className="text-ink-muted">{t('clidet.reviewedOn')}:</strong> {dateTimeBR(evaluation.criadoEm)}</p>
          </div>
          {evaluation.comentario && (
            <div className="rounded-lg bg-bg p-3">
              <p className="mb-1 text-xs font-semibold text-ink-muted">
                <MessageSquare className="mr-1 inline h-3 w-3" /> {t('clidet.comment')}
              </p>
              <p className="whitespace-pre-line">{evaluation.comentario}</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function ProductDetailModal({ product, onClose }: { product: CompraCliente | null; onClose: () => void }) {
  const t = useT();
  return (
    <Modal
      open={!!product}
      onClose={onClose}
      title={t('clidet.purchaseDetails')}
      icon={<ShoppingBag className="h-5 w-5" />}
      size="sm"
    >
      {product && (
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <p><strong className="text-ink-muted">{t('common.produto')}:</strong> {product.produtos?.nome ?? t('common.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('common.quantidade')}:</strong> {product.quantidade ?? 1}</p>
            <p><strong className="text-ink-muted">{t('clidet.paymentMethod')}:</strong> {product.forma_pagamento ? formaLabel(t, product.forma_pagamento) : t('common.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('common.data')}:</strong> {dateTimeBR(product.criado_em)}</p>
          </div>
          <div className="rounded-lg bg-soft-green px-4 py-3">
            <p className="text-xs text-primary/70">{t('clidet.totalPaid')}</p>
            <p className="num text-2xl font-bold text-primary">
              {currency(Number(product.valor_total ?? 0))}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function PackageDetailModal({
  pkg,
  appts,
  loading,
  canReceive,
  onReceivePayment,
  onClose,
}: {
  pkg: PacoteContratadoModel | null;
  appts: AppointmentModel[];
  loading: boolean;
  canReceive: boolean;
  onReceivePayment: (p: PacoteContratadoModel) => void;
  onClose: () => void;
}) {
  const t = useT();
  const pago = !!pkg?.pago || !!pkg?.caixaId;
  const cancelado = pkg?.status === 'cancelado';
  return (
    <Modal
      open={!!pkg}
      onClose={onClose}
      title={pkg?.template?.titulo ?? t('clidet.pkgFallback')}
      subtitle={pkg ? `${pkg.sessoesRealizadas ?? 0}/${pkg.sessoesTotais} ${t('clidet.sessionsDone')}` : undefined}
      icon={<Layers className="h-5 w-5" />}
      size="lg"
    >
      {pkg && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg px-4 py-3">
          <div>
            <p className="text-xs text-ink-muted">{t('clidet.payment')}</p>
            {pago ? (
              <p className="text-sm font-bold text-status-success">
                {t('clidet.paidLabel')}{pkg.formaPagamento ? ` · ${formaLabel(t, pkg.formaPagamento)}` : ''}
                {pkg.parcelas && pkg.parcelas > 1 ? ` em ${pkg.parcelas}x` : ''}
              </p>
            ) : (
              <p className="text-sm font-bold text-status-error">{t('clidet.notPaid')}</p>
            )}
            <p className="mt-0.5 text-xs text-ink-muted">{t('common.valor')}: {currency(Number(pkg.valorPago ?? pkg.template?.valorTotal ?? 0))}</p>
          </div>
          {!pago && !cancelado && canReceive && (
            <Button size="sm" onClick={() => onReceivePayment(pkg)}>
              {t('clidet.receivePayment')}
            </Button>
          )}
        </div>
      )}
      {loading ? (
        <Loading />
      ) : appts.length === 0 ? (
        <EmptyState title={t('clidet.noSessions')} />
      ) : (
        <ul className="divide-y divide-divider">
          {appts.map((a, idx) => (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-soft-green text-xs font-bold text-primary">
                {a.sessaoNumero ?? idx + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-bold text-primary">{a.servicoNome ?? t('clidet.session')}</p>
                <p className="text-xs text-ink-muted">
                  {dateTimeBR(a.dataHora)}
                  {a.profissionalNome ? ` · ${t('clidet.with')} ${a.profissionalNome}` : ''}
                </p>
              </div>
              <Badge tone={tomStatusAgendamento(a.status)}>{statusLabel(t, a.status)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
