import { packagesRepo } from '@/repositories/packages';
import type { AppointmentModel, PacoteContratadoModel, PacoteTemplateModel } from '@/types/models';

export interface PackagePayCtx {
  contract: PacoteContratadoModel;
  /** Valor a cobrar pelo pacote (o do contrato). */
  amount: number;
  /** Pacote já foi pago (contrato com caixa/pago). */
  alreadyPaid: boolean;
  /** Sinal já pago online: na clínica só se cobra o que falta. */
  jaPagoOnline: number;
}

type PrecoPacote = Pick<PacoteTemplateModel, 'valorTotal'> &
  Partial<Pick<PacoteTemplateModel, 'precoPromocional' | 'dataInicioPromocao' | 'dataFimPromocao'>>;

const diaSP = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/**
 * Preço do pacote agora: o promocional, se menor e dentro do prazo; senão o
 * total. A mesma regra do banco (fn_promo_vigente): começa no instante do
 * início e vale até o fim do dia (horário de Brasília) da data de fim.
 */
export function pacotePrecoVigente(t: PrecoPacote, agora: Date = new Date()): number {
  const total = Number(t.valorTotal ?? 0);
  const promo = t.precoPromocional;
  if (promo == null || !(promo < total)) return total;
  if (t.dataInicioPromocao && new Date(t.dataInicioPromocao) > agora) return total;
  if (t.dataFimPromocao && diaSP(new Date(t.dataFimPromocao)) < diaSP(agora)) return total;
  return promo;
}

/**
 * Valor a cobrar pelo pacote: o do contrato (`valor_pago`, gravado na
 * contratação), que não muda quando o modelo ganha ou perde promoção depois.
 * Só sem valor no contrato cai no preço vigente do modelo.
 */
export function packageContractAmount(c: PacoteContratadoModel): number {
  const contratado = Number(c.valorPago ?? 0);
  if (contratado > 0) return contratado;
  return c.template ? pacotePrecoVigente(c.template) : 0;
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
    jaPagoOnline: Number(contract.valorPagoOnline ?? 0),
  };
}
