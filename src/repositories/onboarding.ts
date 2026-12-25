import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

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
   * Verifica, numa consulta só, o que já foi configurado na clínica:
   * essenciais (1 serviço, 1 profissional, horários) + opcionais (pagamento
   * online ativo, identidade/logo).
   */
  async getStatus(clinicaId: string): Promise<OnboardingStatus> {
    const data = await unwrap(supabase.rpc('clinica_primeiros_passos', { p_clinica: clinicaId }));
    const d = (data ?? {}) as Record<string, unknown>;
    const temServico = d.servico === true;
    const temProfissional = d.profissional === true;
    const temHorario = d.horario === true;
    const temPagamento = d.pagamento === true;
    const temIdentidade = d.identidade === true;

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
