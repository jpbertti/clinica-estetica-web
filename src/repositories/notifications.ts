import { supabase } from '@/lib/supabase';
import type { Json, Tables } from '@/types/database';
import type { NotificationModel } from '@/types/models';

const map = (row: Tables<'notificacoes'>): NotificationModel => ({
  id: row.id,
  userId: row.user_id,
  clinicaId: row.clinica_id ?? null,
  titulo: row.titulo,
  mensagem: row.mensagem,
  tipo: row.tipo,
  isLida: row.is_lida ?? false,
  dataCriacao: row.data_criacao ?? '',
  metadata: row.metadata as Record<string, unknown> | null,
});

export const notificationsRepo = {
  /** As `limite` notificações mais recentes (as antigas não fazem falta na tela). */
  async listForUser(userId: string, limite = 100): Promise<NotificationModel[]> {
    const { data, error } = await supabase
      .from('notificacoes')
      .select('*')
      .eq('user_id', userId)
      .order('data_criacao', { ascending: false })
      .limit(limite);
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
    metadata?: Json;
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

  /**
   * Cria a notificação de boas-vindas da Vellora (uma única vez por usuário).
   * Sem detalhes — apenas a saudação com o nome do cliente. Idempotente.
   */
  async ensureWelcome(userId: string, nome?: string | null) {
    const { data: existing } = await supabase
      .from('notificacoes')
      .select('id')
      .eq('user_id', userId)
      .eq('tipo', 'boas_vindas')
      .limit(1)
      .maybeSingle();
    if (existing) return;
    const primeiroNome = (nome ?? '').trim().split(' ')[0];
    await supabase.from('notificacoes').insert({
      user_id: userId,
      clinica_id: null,
      titulo: 'Boas-vindas à Vellora! 💚',
      mensagem: `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! Que bom ter você na Vellora. Aqui você agenda seus procedimentos, acompanha seus atendimentos e aproveita uma experiência de cuidado feita para você.`,
      tipo: 'boas_vindas',
      // Renderização bilíngue na exibição (só quando temos o primeiro nome).
      metadata: primeiroNome
        ? { i18n: { titleKey: 'notif.welcome.title', msgKey: 'notif.welcome.msg', params: { nome: primeiroNome } } }
        : null,
      is_lida: false,
      data_criacao: new Date().toISOString(),
    });
  },

  /**
   * Boas-vindas para o ADMIN da clínica (uma única vez por usuário). Explica que
   * o painel de notificações é onde ele recebe atualizações dos agendamentos da
   * clínica. Idempotente (não duplica se já houver uma 'boas_vindas').
   */
  async ensureWelcomeAdmin(userId: string, nome?: string | null) {
    const { data: existing } = await supabase
      .from('notificacoes')
      .select('id')
      .eq('user_id', userId)
      .eq('tipo', 'boas_vindas')
      .limit(1)
      .maybeSingle();
    if (existing) return;
    const primeiroNome = (nome ?? '').trim().split(' ')[0];
    await supabase.from('notificacoes').insert({
      user_id: userId,
      clinica_id: null,
      titulo: 'Boas-vindas à Vellora! 💚',
      mensagem: `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! Este é o seu painel de notificações. É aqui que você vai receber as atualizações sobre os agendamentos da sua clínica, lembretes e avisos importantes do sistema.`,
      tipo: 'boas_vindas',
      metadata: primeiroNome
        ? { i18n: { titleKey: 'notif.welcomeAdmin.title', msgKey: 'notif.welcomeAdmin.msg', params: { nome: primeiroNome } } }
        : null,
      is_lida: false,
      data_criacao: new Date().toISOString(),
    });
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
    const rows = pcs.map((p) => ({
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
