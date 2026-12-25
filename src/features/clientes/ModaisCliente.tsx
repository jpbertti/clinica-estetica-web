// Diálogos da ficha: resumo da avaliação, detalhe da compra e sessões do pacote.
import { CalendarPlus, MessageSquare, Star } from 'lucide-react';
import type { CompraCliente } from '@/repositories/products';
import type { AppointmentModel, EvaluationModel, PacoteContratadoModel } from '@/types/models';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { moeda, dataBR, dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import { tomStatusAgendamento } from '@/utils/statusAgendamento';
import { proximaSessao } from '@/features/atendimentos/proximaSessao';
import { formaLabel, statusLabel } from './fichaCliente';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Pacotes = iconeSistema('vazio-pacotes');
const VendaProdutos = iconeSistema('venda-produtos');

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
      title={t('clienteDetalhe.evalSummary')}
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
            <p><strong className="text-ink-muted">{t('comum.servico')}:</strong> {evaluation.serviceName ?? t('comum.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('comum.profissional')}:</strong> {evaluation.professionalName ?? t('comum.naoInformado')}</p>
            {evaluation.appointmentDate && (
              <p><strong className="text-ink-muted">{t('comum.data')}:</strong> {dataBR(evaluation.appointmentDate)}</p>
            )}
            <p><strong className="text-ink-muted">{t('clienteDetalhe.reviewedOn')}:</strong> {dataHoraBR(evaluation.criadoEm)}</p>
          </div>
          {evaluation.comentario && (
            <div className="rounded-lg bg-bg p-3">
              <p className="mb-1 text-xs font-semibold text-ink-muted">
                <MessageSquare className="mr-1 inline h-3 w-3" /> {t('clienteDetalhe.comment')}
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
      title={t('clienteDetalhe.purchaseDetails')}
      icon={<VendaProdutos />}
      size="sm"
    >
      {product && (
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <p><strong className="text-ink-muted">{t('comum.produto')}:</strong> {product.produtos?.nome ?? t('comum.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('comum.quantidade')}:</strong> {product.quantidade ?? 1}</p>
            <p><strong className="text-ink-muted">{t('clienteDetalhe.paymentMethod')}:</strong> {product.forma_pagamento ? formaLabel(t, product.forma_pagamento) : t('comum.naoInformado')}</p>
            <p><strong className="text-ink-muted">{t('comum.data')}:</strong> {dataHoraBR(product.criado_em)}</p>
          </div>
          <div className="rounded-lg bg-soft-green px-4 py-3">
            <p className="text-xs text-primary/70">{t('clienteDetalhe.totalPaid')}</p>
            <p className="num text-2xl font-bold text-primary">
              {moeda(Number(product.valor_total ?? 0))}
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
  onCancel,
  onRefund,
  onSchedule,
  onClose,
}: {
  pkg: PacoteContratadoModel | null;
  appts: AppointmentModel[];
  loading: boolean;
  canReceive: boolean;
  onReceivePayment: (p: PacoteContratadoModel) => void;
  /** Admin cancela o pacote sem pagamento registrado (o servidor confere). */
  onCancel?: (p: PacoteContratadoModel) => void;
  /** Registra a devolução do pacote que a cliente cancelou depois de pagar. */
  onRefund?: (p: PacoteContratadoModel) => void;
  /** Marca a próxima sessão que ainda não tem horário. */
  onSchedule?: (p: PacoteContratadoModel) => void;
  onClose: () => void;
}) {
  const t = useT();
  const pago = !!pkg?.pago || !!pkg?.caixaId;
  const cancelado = pkg?.status === 'cancelado';
  const temPagamento = pago || !!pkg?.pagoOnline || appts.some((a) => a.pago || Number(a.valorPagoOnline ?? 0) > 0);
  // Só com pagamento online não há o que registrar no caixa (o banco confere).
  const parteOnline = Number(pkg?.valorPagoOnline ?? 0) > 0;
  const soOnline = !!pkg?.pagoOnline || (parteOnline && !pago);
  const textoDevolucao = soOnline
    ? 'clienteDetalhe.pkgRefundOnline'
    : parteOnline
      ? 'clienteDetalhe.pkgRefundParte'
      : 'clienteDetalhe.pkgRefundHint';
  const podeAgendar =
    !!onSchedule && !loading && pkg?.status === 'ativo' && !!pkg.template && proximaSessao(pkg.template, appts) !== null;
  const podeCancelar = !!onCancel && canReceive && pkg?.status === 'ativo' && !temPagamento;
  return (
    <Modal
      open={!!pkg}
      onClose={onClose}
      title={pkg?.template?.titulo ?? t('clienteDetalhe.pkgFallback')}
      subtitle={pkg ? `${pkg.sessoesRealizadas ?? 0}/${pkg.sessoesTotais} ${t('clienteDetalhe.sessionsDone')}` : undefined}
      icon={<Pacotes />}
      size="lg"
    >
      {pkg && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg px-4 py-3">
          <div>
            <p className="text-xs text-ink-muted">{t('clienteDetalhe.payment')}</p>
            {pago ? (
              <p className="text-sm font-bold text-status-success">
                {t('clienteDetalhe.paidLabel')}{pkg.formaPagamento ? ` · ${formaLabel(t, pkg.formaPagamento)}` : ''}
                {pkg.parcelas && pkg.parcelas > 1 ? ` em ${pkg.parcelas}x` : ''}
              </p>
            ) : (
              <p className="text-sm font-bold text-status-error">{t('clienteDetalhe.notPaid')}</p>
            )}
            <p className="mt-0.5 text-xs text-ink-muted">{t('comum.valor')}: {moeda(Number(pkg.valorPago ?? pkg.template?.valorTotal ?? 0))}</p>
          </div>
          {!pago && !cancelado && canReceive && (
            <Button size="sm" onClick={() => onReceivePayment(pkg)}>
              {t('clienteDetalhe.receivePayment')}
            </Button>
          )}
        </div>
      )}
      {pkg?.reembolsoPendente && (
        <div className="mb-4 rounded-xl bg-status-warning-light px-4 py-3">
          <p className="text-sm font-semibold text-status-warning">{t('clienteDetalhe.pkgRefundPending')}</p>
          <p className="mt-0.5 text-sm text-ink">
            {t(textoDevolucao)}
          </p>
          {canReceive && onRefund && !soOnline && (
            <Button size="sm" className="mt-3" onClick={() => onRefund(pkg)}>
              {t('clienteDetalhe.pkgRefundTitle')}
            </Button>
          )}
        </div>
      )}
      {pkg?.reembolsadoEm && (
        <p className="mb-4 text-sm text-ink-muted">{t('clienteDetalhe.pkgRefundedOn', { data: dataBR(pkg.reembolsadoEm) })}</p>
      )}
      {loading ? (
        <Loading />
      ) : appts.length === 0 ? (
        <EmptyState title={t('clienteDetalhe.noSessions')} />
      ) : (
        <ul className="divide-y divide-divider">
          {appts.map((a, idx) => (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-soft-green text-xs font-bold text-primary">
                {a.sessaoNumero ?? idx + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-bold text-primary">{a.servicoNome ?? t('clienteDetalhe.session')}</p>
                <p className="text-xs text-ink-muted">
                  {dataHoraBR(a.dataHora)}
                  {a.profissionalNome ? ` · ${t('clienteDetalhe.with')} ${a.profissionalNome}` : ''}
                </p>
              </div>
              <Badge tone={tomStatusAgendamento(a.status)}>{statusLabel(t, a.status)}</Badge>
            </li>
          ))}
        </ul>
      )}
      {pkg && podeAgendar && (
        <Button className="mt-4 w-full" leftIcon={<CalendarPlus className="h-4 w-4" />} onClick={() => onSchedule?.(pkg)}>
          {t('clienteDetalhe.scheduleSession')}
        </Button>
      )}
      {pkg && podeCancelar && (
        <div className="mt-4 border-t border-divider pt-4">
          <Button variant="text" className="w-full text-status-error hover:bg-status-error-light" onClick={() => onCancel?.(pkg)}>
            {t('appCliente.pkg.cancelTitle')}
          </Button>
          <p className="mt-1 text-center text-xs text-ink-muted">{t('clienteDetalhe.pkgCancelHint')}</p>
        </div>
      )}
    </Modal>
  );
}
