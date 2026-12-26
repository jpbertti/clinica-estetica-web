// Perguntas antes de ações difíceis de desfazer num atendimento (T-37, T-38):
// marcar falta e registrar a devolução. O cancelamento tem diálogo próprio
// (CancelarAtendimentoDialog), porque pode pedir a escolha da devolução.
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import type { AppointmentModel } from '@/types/models';
import { diaMes, horaMin } from '@/utils/format';

type Traduz = (chave: string, params?: Record<string, string | number>) => string;

const dados = (t: Traduz, a: Pick<AppointmentModel, 'clienteNome' | 'dataHora'>) => ({
  cliente: a.clienteNome ?? t('comum.cliente'),
  dia: diaMes(a.dataHora),
  hora: horaMin(a.dataHora),
});

export const confirmarFalta = (t: Traduz, a: Pick<AppointmentModel, 'clienteNome' | 'dataHora'>) =>
  confirmar({
    title: t('agenda.faltaTitulo'),
    message: t('agenda.faltaMsg', dados(t, a)),
    confirmLabel: t('agenda.faltaConfirmar'),
    cancelLabel: t('comum.voltar'),
    variant: 'danger',
  });

export const confirmarDevolucao = (t: Traduz, a: Pick<AppointmentModel, 'clienteNome' | 'dataHora'>) =>
  confirmar({
    title: t('agenda.devolucaoTitulo'),
    message: t('agenda.devolucaoMsg', dados(t, a)),
    confirmLabel: t('agenda.devolucaoConfirmar'),
    cancelLabel: t('comum.voltar'),
  });

/** Quanto a cliente já pagou deste atendimento. Sessão de pacote não tem pagamento próprio. */
export const jaPago = (a: Pick<AppointmentModel, 'pago' | 'valorTotal' | 'valorPago' | 'pacoteContratadoId'>): number =>
  a.pacoteContratadoId ? 0 : a.pago ? (a.valorTotal ?? 0) : (a.valorPago ?? 0);

/** Cancelado com dinheiro a devolver, ainda sem a devolução registrada. */
export const temDevolucaoPendente = (a: Pick<AppointmentModel, 'status' | 'reembolsoPendente' | 'pacoteContratadoId'>) =>
  a.status === 'cancelado' && !!a.reembolsoPendente && !a.pacoteContratadoId;
