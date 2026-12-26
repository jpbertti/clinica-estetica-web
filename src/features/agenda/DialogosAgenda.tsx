// Diálogos da agenda: pagamento, reagendar, trocar profissional, "não pago",
// caixa fechado, mudar status e o recibo para imprimir.
import { useNavigate } from 'react-router-dom';
import { CheckCircle, Clock, UserX, XCircle } from 'lucide-react';
import { PaymentDialog } from '@/components/dialogs/PaymentDialog';
import { AdminRescheduleModal } from '@/components/agenda/AdminRescheduleModal';
import { SwitchProfessionalDialog } from '@/components/dialogs/SwitchProfessionalDialog';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import { useAppConfig } from '@/stores/appConfig';
import type { AppointmentStatus } from '@/types/models';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { EscopoAgenda } from './useAgenda';
import type { useAcoesAgenda } from './useAcoesAgenda';
import { CancelarAtendimentoDialog } from './CancelarAtendimentoDialog';
import { iconeSistema } from '@/components/icons/IconeSistema';

const CaixaFechado = iconeSistema('caixa-fechado');

/** Opções de "Alterar status" (todas as transições possíveis). */
const STATUS_OPCOES: { value: AppointmentStatus; labelKey: string; icon: typeof CheckCircle; color: string }[] = [
  { value: 'confirmado', labelKey: 'agenda.action.confirmar', icon: CheckCircle, color: 'text-status-info' },
  { value: 'concluido', labelKey: 'agenda.action.concluir', icon: CheckCircle, color: 'text-primary' },
  { value: 'pendente', labelKey: 'agenda.action.pendente', icon: Clock, color: 'text-accent' },
  { value: 'no_show', labelKey: 'agenda.action.noShow', icon: UserX, color: 'text-status-warning' },
  { value: 'cancelado', labelKey: 'agenda.action.cancelar', icon: XCircle, color: 'text-status-error' },
];

export function DialogosAgenda({
  escopo,
  userId,
  acoes,
  recarregar,
}: {
  escopo: EscopoAgenda;
  userId: string | null;
  acoes: ReturnType<typeof useAcoesAgenda>;
  recarregar: () => Promise<void>;
}) {
  const tr = useT();
  const navigate = useNavigate();
  const { nomeComercial, logoUrl, endereco, cidade, uf } = useAppConfig();
  const { dialogos, fechar } = acoes;
  const { recibo, pagamento, reagendar, trocarProfissional, naoPago, cancelar, caixaFechado, mudarStatus } = dialogos;
  const ehAdmin = escopo === 'admin';

  return (
    <>
      {recibo && recibo.valorTotal != null && (
        <ReciboPrint
          clienteNome={recibo.clienteNome ?? tr('comum.cliente')}
          servicoNome={recibo.servicoNome ?? tr('comum.atendimento')}
          valor={recibo.valorTotal ?? 0}
          formaPagamento={recibo.formaPagamento}
          data={recibo.dataPagamento ?? recibo.dataHora}
          profissionalNome={recibo.profissionalNome}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          endereco={endereco}
          cidade={cidade}
          uf={uf}
        />
      )}
      {pagamento && (
        <PaymentDialog
          open
          appointment={pagamento.appt}
          descontoMaximoPercentual={pagamento.descontoMaximo}
          valorOverride={pagamento.pkgCtx?.amount}
          jaPagoOnline={pagamento.pkgCtx?.jaPagoOnline}
          onClose={() => fechar('pagamento')}
          onConfirm={acoes.confirmarPagamento}
        />
      )}
      {reagendar && (
        <AdminRescheduleModal
          appointment={reagendar}
          actorId={userId}
          onClose={() => fechar('reagendar')}
          onRescheduled={recarregar}
        />
      )}
      <SwitchProfessionalDialog
        open={!!trocarProfissional}
        appointment={trocarProfissional}
        onClose={() => fechar('trocarProfissional')}
        onSwitched={recarregar}
      />
      {cancelar && (
        <CancelarAtendimentoDialog appointment={cancelar} onClose={() => fechar('cancelar')} onConfirm={acoes.confirmarCancelamento} />
      )}
      <ConfirmDialog
        open={!!naoPago}
        title={tr('agenda.confirmChange')}
        message={tr(ehAdmin ? 'agenda.unpaidConfirmMsgAdmin' : 'agenda.unpaidConfirmMsg')}
        confirmLabel={tr('comum.confirmar')}
        variant="danger"
        onConfirm={acoes.confirmarNaoPago}
        onCancel={() => fechar('naoPago')}
      />
      <Modal
        open={caixaFechado}
        onClose={() => fechar('caixaFechado')}
        title={tr('agenda.caixaClosedTitle')}
        icon={<CaixaFechado />}
        size="sm"
        footer={
          ehAdmin ? (
            <div className="flex justify-end gap-2">
              <Button variant="text" onClick={() => fechar('caixaFechado')} className="text-accent hover:bg-accent/10">
                {tr('comum.fechar')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  fechar('caixaFechado');
                  navigate('/admin/caixa');
                }}
              >
                {tr('agenda.openCash')}
              </Button>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => fechar('caixaFechado')}>
                {tr('comum.fechar')}
              </Button>
            </div>
          )
        }
      >
        <p className="text-sm leading-relaxed">{tr(ehAdmin ? 'agenda.caixaClosedBodyShort' : 'agenda.caixaClosedBody')}</p>
      </Modal>
      {mudarStatus && (
        <Modal open onClose={() => fechar('mudarStatus')} title={tr('agenda.changeStatus')} size="sm">
          <ul className="divide-y divide-divider">
            {STATUS_OPCOES.filter((o) => o.value !== mudarStatus.status).map((o) => {
              const Icon = o.icon;
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    onClick={() => {
                      fechar('mudarStatus');
                      void acoes.mudarStatus(mudarStatus, o.value);
                    }}
                    className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm hover:bg-bg"
                  >
                    <Icon className={cn('h-4 w-4', o.color)} /> {tr(o.labelKey)}
                  </button>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
    </>
  );
}
