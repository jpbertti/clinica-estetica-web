import { supabase } from '@/lib/supabase';

/** Dados de uma inscrição Web Push extraídos do `PushSubscription` do navegador. */
export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

export const pushSubscriptionsRepo = {
  /**
   * Salva (ou atualiza) a inscrição do dispositivo atual. `endpoint` é único,
   * então o upsert garante uma linha por navegador sem duplicar.
   */
  async upsert(userId: string, input: PushSubscriptionInput) {
    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(
        {
          user_id: userId,
          endpoint: input.endpoint,
          p256dh: input.p256dh,
          auth: input.auth,
          user_agent: input.userAgent ?? null,
          ultimo_uso: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      );
    if (error) throw error;
  },

  /** Remove a inscrição deste dispositivo (ao desativar o push). */
  async removeByEndpoint(endpoint: string) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint);
    if (error) throw error;
  },

  /** Conta quantas inscrições o usuário tem (qualquer dispositivo). */
  async countForUser(userId: string): Promise<number> {
    const { count, error } = await supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (error) return 0;
    return count ?? 0;
  },
};
