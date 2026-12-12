import { professionalsRepo } from '@/repositories/professionals';
import { t } from '@/i18n';

/**
 * Comissão (%) do profissional na clínica do atendimento, para lançar um pagamento.
 * Sem a leitura, o lançamento para: gravar 0 deixaria o profissional sem a
 * comissão do atendimento sem ninguém perceber.
 */
export async function comissaoParaLancamento(
  profissionalId: string,
  clinicaId: string | null | undefined,
): Promise<number> {
  try {
    // A comissão é do vínculo com a clínica: sem ela não há o que ler.
    if (!clinicaId) throw new Error('Atendimento sem clínica.');
    return await professionalsRepo.getCommissionPct(profissionalId, clinicaId);
  } catch (e) {
    throw new Error(t('registrarPagamento.commissionError'), { cause: e });
  }
}
