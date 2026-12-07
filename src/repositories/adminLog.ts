import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { AdminLogModel } from '@/types/models';

const map = (row: Tables<'logs_admin'>): AdminLogModel => ({
  id: row.id,
  adminId: row.admin_id,
  acao: row.acao,
  descricao: row.detalhes,
  timestamp: row.criado_em,
});

export const adminLogRepo = {
  async list(clinicaId: string, limit = 50): Promise<AdminLogModel[]> {
    const { data, error } = await supabase
      .from('logs_admin')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async log(clinicaId: string, adminId: string, acao: string, descricao?: string) {
    const { error } = await supabase.from('logs_admin').insert({
      clinica_id: clinicaId,
      admin_id: adminId,
      acao,
      detalhes: descricao,
    });
    if (error) throw error;
  },
};
