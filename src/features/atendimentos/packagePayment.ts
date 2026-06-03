import { packagesRepo } from '@/repositories/packages';
import type { AppointmentModel, PacoteContratadoModel } from '@/types/models';

export interface PackagePayCtx {
  contract: PacoteContratadoModel;
  /** Valor a cobrar pelo pacote (promocional, se houver, senão o total). */
  amount: number;
  /** Pacote já foi pago (contrato com caixa/pago). */
  alreadyPaid: boolean;
}

/** Valor do pacote: promocional (se menor) ou total; cai no valor_pago do contrato. */
export function packageContractAmount(c: PacoteContratadoModel): number {
  const t = c.template;
  const total = t?.valorTotal ?? Number(c.valorPago ?? 0);
  const promo = t?.precoPromocional;
  return promo != null && promo < (total ?? Infinity) ? promo : (total ?? 0);
}

/**
 * Carrega o contexto de pagamento de pacote para um agendamento. Retorna null
 * quando o agendamento não é de pacote. Usado para que "lançar pagamento" de uma
 * sessão de pacote cobre o VALOR DO PACOTE (uma vez) em vez de R$ 0,00.
 */
export async function loadPackagePayCtx(appt: AppointmentModel): Promise<PackagePayCtx | null> {
  if (!appt.pacoteContratadoId) return null;
  const contract = await packagesRepo.getContractById(appt.pacoteContratadoId);
  if (!contract) return null;
  return {
    contract,
    amount: packageContractAmount(contract),
    alreadyPaid: !!contract.pago || !!contract.caixaId,
  };
}
