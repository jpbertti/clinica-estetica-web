import { professionalsRepo } from '@/repositories/professionals';
import { t } from '@/i18n';

/**
 * Comissão (%) do profissional para lançar um pagamento.
 * Sem a leitura, o lançamento para: gravar 0 deixaria o profissional sem a
 * comissão do atendimento sem ninguém perceber.
 */
export async function comissaoParaLancamento(profissionalId: string): Promise<number> {
  try {
    return await professionalsRepo.getCommissionPct(profissionalId);
  } catch (e) {
    throw new Error(t('registrarPagamento.commissionError'), { cause: e });
  }
}
