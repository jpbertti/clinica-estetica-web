import { supabase } from '@/lib/supabase';

/** Operações do próprio perfil do usuário autenticado. */
export const perfilRepo = {
  /** CPF salvo do usuário (somente dígitos) — null se ainda não cadastrado. */
  async getCpf(userId: string): Promise<string | null> {
    // CPF não é lido direto da tabela: a RPC só devolve o do próprio usuário.
    const { data, error } = await supabase.rpc('perfis_dados_internos', { p_ids: [userId] });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row?.cpf ?? null;
  },

  /** Salva o CPF (somente dígitos) no perfil do usuário. */
  async setCpf(userId: string, cpf: string): Promise<void> {
    const digits = cpf.replace(/\D/g, '');
    const { error } = await supabase.from('perfis').update({ cpf: digits }).eq('id', userId);
    if (error) throw error;
  },
};
