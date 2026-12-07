import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  disablePush,
  enablePush,
  isPushConfigured,
  isPushSupported,
  isSubscribed,
} from '@/lib/push';
import { useAuth } from '@/stores/auth';
import { lerErro } from '@/lib/errors';

/**
 * Estado + ações das notificações push deste dispositivo.
 * `available` indica se faz sentido mostrar o controle (suporte do navegador +
 * VAPID configurado). `enabled` reflete se há inscrição ativa aqui.
 */
export function usePushNotifications() {
  const userId = useAuth((s) => s.userId);
  const [available] = useState(() => isPushSupported() && isPushConfigured());
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!available) return;
    let alive = true;
    isSubscribed()
      .then((v) => {
        if (alive) setEnabled(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [available]);

  const toggle = useCallback(async () => {
    if (!available || busy) return;
    setBusy(true);
    try {
      if (enabled) {
        await disablePush();
        setEnabled(false);
        toast.success('Notificações desativadas neste dispositivo.');
      } else {
        if (!userId) throw new Error('Faça login para ativar as notificações.');
        await enablePush(userId);
        setEnabled(true);
        toast.success('Notificações ativadas!');
      }
    } catch (e) {
      toast.error(lerErro(e).msg || 'Não foi possível alterar as notificações.');
    } finally {
      setBusy(false);
    }
  }, [available, busy, enabled, userId]);

  return { available, enabled, busy, toggle };
}
