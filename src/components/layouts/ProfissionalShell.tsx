import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { BarChart3, Bell, CalendarDays, Home, LogOut, Plus, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { notificationsRepo } from '@/repositories/notifications';
import { Avatar } from '@/components/common/Avatar';
import { ClinicSwitcher } from '@/components/common/ClinicSwitcher';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { UserNotificationsModal } from '@/components/common/UserNotificationsModal';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useBottomNavOffset } from './useBottomNavOffset';

const tabs = [
  { to: '/profissional/inicio', label: 'nav.inicio', icon: Home },
  { to: '/profissional/agenda', label: 'nav.agenda', icon: CalendarDays },
  { to: '/profissional/relatorios', label: 'nav.relatorios', icon: BarChart3 },
  { to: '/profissional/perfil', label: 'nav.perfil', icon: User },
];

export function ProfissionalShell() {
  const navRef = useBottomNavOffset();
  const { userId, userNome, userAvatarUrl } = useAuth();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const loadConfig = useAppConfig((s) => s.loadConfig);
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const [unread, setUnread] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  // Sincroniza configurações da clínica ativa sempre que ela muda.
  useEffect(() => {
    loadConfig(clinicaAtivaId);
  }, [clinicaAtivaId, loadConfig]);

  useEffect(() => {
    if (!userId) return;
    const refresh = () =>
      notificationsRepo
        .getUnreadCount(userId)
        .then(setUnread)
        .catch(() => setUnread(0));
    refresh();
    // Atualiza o badge quando a página de notificações marca itens como lidos.
    window.addEventListener('notif:changed', refresh);
    return () => window.removeEventListener('notif:changed', refresh);
  }, [userId, location.pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-divider bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 md:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            {/* Marca Vellora — escondida no mobile */}
            <img src="/vellora_escrito.png" alt="Vellora" className="hidden h-8 w-auto md:block" />
            <Avatar src={userAvatarUrl} name={userNome} size={40} />
            <div>
              <div className="eyebrow-sm truncate">
                {t('prof.role')}
              </div>
              <div className="font-display text-lg font-bold text-primary">{userNome}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex"><LanguageSwitcher compact /></span>
            <ClinicSwitcher compact />
            <button
              onClick={() => setNotifOpen(true)}
              className="relative rounded-full p-2 text-primary hover:bg-bg"
              title={t('common.notificacoes')}
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-xs font-bold leading-none text-white ring-2 ring-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
            <button
              onClick={() => navigate('/profissional/confirmacao-logout')}
              className="hidden rounded-full p-2 text-status-error md:inline-flex"
              title={t('common.sair')}
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo (com espaço pro bottom nav) */}
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-28 md:px-6 lg:px-8 focus:outline-none">
        <RouteErrorBoundary>
          <Outlet />
        </RouteErrorBoundary>
      </main>

      {/* Botão flutuante de novo agendamento (apenas na agenda) */}
      {location.pathname.startsWith('/profissional/agenda') && (
        <button
          onClick={() => navigate('/profissional/novo-agendamento')}
          className="fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-elev transition hover:opacity-90"
          title={t('prof.novoAgendamento')}
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Navegação inferior */}
      <nav ref={navRef} className="fixed inset-x-0 bottom-0 z-20 border-t border-divider bg-white shadow-[0_-4px_16px_rgba(0,0,0,0.05)]">
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2 py-2">
          {tabs.map((tt) => {
            const Icon = tt.icon;
            return (
              <NavLink
                key={tt.to}
                to={tt.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-1 flex-col items-center gap-1 rounded-lg py-2 text-xs font-semibold transition-colors',
                    isActive ? 'text-primary' : 'text-ink-muted hover:text-primary'
                  )
                }
              >
                <Icon className="h-6 w-6" />
                {t(tt.label)}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {notifOpen && userId && (
        <UserNotificationsModal userId={userId} onClose={() => setNotifOpen(false)} />
      )}
    </div>
  );
}
