import { supabase } from '@/lib/supabase';

/** Operações do próprio perfil do usuário autenticado. */
export const perfilRepo = {
  /** CPF salvo do usuário (somente dígitos) — null se ainda não cadastrado. */
  async getCpf(userId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from('perfis')
      .select('cpf')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data?.cpf ?? null;
  },

  /** Salva o CPF (somente dígitos) no perfil do usuário. */
  async setCpf(userId: string, cpf: string): Promise<void> {
    const digits = cpf.replace(/\D/g, '');
    const { error } = await supabase.from('perfis').update({ cpf: digits }).eq('id', userId);
    if (error) throw error;
  },
};
