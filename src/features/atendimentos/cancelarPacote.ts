import toast from 'react-hot-toast';
import { packagesRepo } from '@/repositories/packages';

type T = (key: string, params?: Record<string, string | number>) => string;

/** Texto para o erro devolvido pela RPC cliente_cancelar_pacote. */
export function erroCancelarPacote(t: T, e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'sessoes_realizadas') return t('appCliente.pkg.errSessions');
  if (code === 'status_invalido') return t('appCliente.pkg.errStatus');
  return t('appCliente.pkg.cancelError');
}

/**
 * Cancela o pacote da cliente e avisa o resultado.
 * Se já tinha sido pago, o aviso diz que a clínica combina o reembolso.
 */
export async function cancelarPacoteDaCliente(t: T, contratoId: string): Promise<void> {
  const { pago } = await packagesRepo.cancelarPeloCliente(contratoId);
  toast.success(pago ? t('appCliente.pkg.cancelledPaid') : t('appCliente.pkg.cancelled'));
}
