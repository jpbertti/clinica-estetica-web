import { supabase } from '@/lib/supabase';
import type { NotificationModel } from '@/types/models';

const map = (row: any): NotificationModel => ({
  id: row.id,
  userId: row.user_id,
  titulo: row.titulo,
  mensagem: row.mensagem,
  tipo: row.tipo,
  isLida: row.is_lida ?? false,
  dataCriacao: row.data_criacao,
  metadata: row.metadata,
});

export const notificationsRepo = {
  async listForUser(userId: string): Promise<NotificationModel[]> {
    const { data, error } = await supabase
      .from('notificacoes')
      .select('*')
      .eq('user_id', userId)
      .order('data_criacao', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async getUnreadCount(userId: string): Promise<number> {
    const { count, error } = await supabase
      .from('notificacoes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_lida', false);
    if (error) return 0;
    return count ?? 0;
  },

  async markRead(id: string) {
    const { error } = await supabase.from('notificacoes').update({ is_lida: true }).eq('id', id);
    if (error) throw error;
  },

  async markAllRead(userId: string) {
    const { error } = await supabase
      .from('notificacoes')
      .update({ is_lida: true })
      .eq('user_id', userId)
      .eq('is_lida', false);
    if (error) throw error;
  },

  async create(input: {
    userId: string;
    titulo: string;
    mensagem: string;
    tipo?: string;
    metadata?: any;
    clinicaId?: string | null;
  }) {
    const { error } = await supabase.from('notificacoes').insert({
      user_id: input.userId,
      clinica_id: input.clinicaId ?? null,
      titulo: input.titulo,
      mensagem: input.mensagem,
      tipo: input.tipo,
      metadata: input.metadata,
      is_lida: false,
      data_criacao: new Date().toISOString(),
    });
    if (error) throw error;
  },

  /** Notifica os admins de UMA clínica específica. */
  async notifyClinicAdmins(
    clinicaId: string,
    input: { titulo: string; mensagem: string; tipo?: string },
  ) {
    const { data: pcs } = await supabase
      .from('profissional_clinicas')
      .select('profissional_id')
      .eq('clinica_id', clinicaId)
      .eq('papel', 'admin')
      .eq('ativo', true);
    if (!pcs || pcs.length === 0) return;
    const rows = pcs.map((p: any) => ({
      user_id: p.profissional_id,
      clinica_id: clinicaId,
      titulo: input.titulo,
      mensagem: input.mensagem,
      tipo: input.tipo ?? 'info',
      is_lida: false,
      data_criacao: new Date().toISOString(),
    }));
    await supabase.from('notificacoes').insert(rows);
  },
};
