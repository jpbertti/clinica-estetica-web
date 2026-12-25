// Quem vê o prontuário (auditoria de dezembro, P-07): só quem atende a paciente
// e o admin da clínica. Quem decide é o banco; a tela pergunta para explicar.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

export const prontuarioRepo = {
  async podeVer(clinicaId: string, clienteId: string): Promise<boolean> {
    return (await unwrap(supabase.rpc('pode_ver_prontuario', { p_clinica: clinicaId, p_cliente: clienteId }))) === true;
  },
};
