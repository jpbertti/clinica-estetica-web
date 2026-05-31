import { servicesRepo } from '@/repositories/services';
import { professionalsRepo } from '@/repositories/professionals';

/**
 * Status de configuração inicial de uma clínica (onboarding).
 * Cada flag indica se aquele passo essencial já foi concluído.
 */
export interface OnboardingStatus {
  temServico: boolean;
  temProfissional: boolean;
  temHorario: boolean;
  /** Quantos dos passos essenciais foram concluídos. */
  feitos: number;
  /** Total de passos essenciais. */
  total: number;
  /** Todos os passos concluídos? */
  completo: boolean;
}

const TOTAL_STEPS = 3;

export const onboardingRepo = {
  /**
   * Verifica, em paralelo, o que já foi configurado na clínica:
   * ao menos 1 serviço ativo, 1 profissional e horários de funcionamento.
   */
  async getStatus(clinicaId: string): Promise<OnboardingStatus> {
    const [servicos, profissionais, horarios] = await Promise.all([
      servicesRepo.listActive(clinicaId).catch(() => []),
      professionalsRepo.list(clinicaId).catch(() => []),
      professionalsRepo.getClinicHours(clinicaId).catch(() => ({})),
    ]);

    const temServico = servicos.length > 0;
    const temProfissional = profissionais.length > 0;
    // Considera configurado se há ao menos um dia da semana com horário definido.
    const temHorario = Object.keys(horarios).length > 0;

    const feitos = [temServico, temProfissional, temHorario].filter(Boolean).length;

    return {
      temServico,
      temProfissional,
      temHorario,
      feitos,
      total: TOTAL_STEPS,
      completo: feitos === TOTAL_STEPS,
    };
  },
};
