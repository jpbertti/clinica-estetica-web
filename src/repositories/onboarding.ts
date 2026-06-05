import { supabase } from '@/lib/supabase';
import { servicesRepo } from '@/repositories/services';
import { professionalsRepo } from '@/repositories/professionals';

/**
 * Status de configuração inicial de uma clínica (onboarding).
 * Cada flag indica se aquele passo já foi concluído. Os 3 primeiros são
 * essenciais (contam no progresso e definem a conclusão); pagamento e identidade
 * são opcionais (aparecem como sugestão, mas não bloqueiam).
 */
export interface OnboardingStatus {
  temServico: boolean;
  temProfissional: boolean;
  temHorario: boolean;
  // Opcionais
  temPagamento: boolean;
  temIdentidade: boolean;
  /** Quantos dos passos essenciais foram concluídos. */
  feitos: number;
  /** Total de passos essenciais. */
  total: number;
  /** Todos os passos essenciais concluídos? */
  completo: boolean;
}

const TOTAL_STEPS = 3;

export const onboardingRepo = {
  /**
   * Verifica, em paralelo, o que já foi configurado na clínica:
   * essenciais (1 serviço, 1 profissional, horários) + opcionais (pagamento
   * online ativo, identidade/logo).
   */
  async getStatus(clinicaId: string): Promise<OnboardingStatus> {
    const [servicos, profissionais, horarios, pagCfg, cfg] = await Promise.all([
      servicesRepo.listActive(clinicaId).catch(() => []),
      professionalsRepo.list(clinicaId).catch(() => []),
      professionalsRepo.getClinicHours(clinicaId).catch(() => ({})),
      supabase
        .from('pagamentos_config')
        .select('ativo')
        .eq('clinica_id', clinicaId)
        .maybeSingle()
        .then((r) => r.data, () => null),
      supabase
        .from('configuracoes_clinica')
        .select('logo_url')
        .eq('clinica_id', clinicaId)
        .maybeSingle()
        .then((r) => r.data, () => null),
    ]);

    const temServico = servicos.length > 0;
    const temProfissional = profissionais.length > 0;
    // Considera configurado se há ao menos um dia da semana com horário definido.
    const temHorario = Object.keys(horarios).length > 0;
    const temPagamento = !!(pagCfg as any)?.ativo;
    const temIdentidade = !!(cfg as any)?.logo_url;

    const feitos = [temServico, temProfissional, temHorario].filter(Boolean).length;

    return {
      temServico,
      temProfissional,
      temHorario,
      temPagamento,
      temIdentidade,
      feitos,
      total: TOTAL_STEPS,
      completo: feitos === TOTAL_STEPS,
    };
  },
};
