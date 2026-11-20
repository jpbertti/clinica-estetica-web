import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { notificationsRepo } from '@/repositories/notifications';
import { UserNotificationsModal } from '@/components/common/UserNotificationsModal';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';

/**
 * Sino com os avisos do próprio usuário (tabela notificacoes): novo
 * agendamento, cancelamento, pagamento etc. Mostra o total não lido e abre o
 * mesmo modal usado pelo profissional.
 */
export function UserNotificationsBell() {
  const t = useT();
  const location = useLocation();
  const userId = useAuth((s) => s.userId);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      notificationsRepo
        .getUnreadCount(userId)
        .then(setUnread)
        .catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('notif:changed', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('notif:changed', refresh);
    };
  }, [userId, location.pathname]);

  if (!userId) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative rounded-full p-2 text-primary transition-colors hover:bg-bg"
        title={t('common.notificacoes')}
        aria-label={t('common.notificacoes')}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && <UserNotificationsModal userId={userId} onClose={() => setOpen(false)} />}
    </>
  );
}
