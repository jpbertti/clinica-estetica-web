import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Building2, LayoutDashboard, LogOut, Menu, Shield, Ticket, Users, X } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { Avatar } from '@/components/common/Avatar';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const items = [
  { to: '/super/dashboard', labelKey: 'sas.dashboard', icon: LayoutDashboard, end: true },
  { to: '/super/clinicas', labelKey: 'sas.clinics', icon: Building2, end: true },
  { to: '/super/clientes', labelKey: 'sas.clients', icon: Users, end: true },
  { to: '/super/cupons', labelKey: 'sas.coupons', icon: Ticket, end: true },
];

export function SuperAdminShell() {
  const navigate = useNavigate();
  const t = useT();
  const { userNome, userEmail, userAvatarUrl, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-bg">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-divider bg-white transition-transform duration-200',
          'md:sticky md:top-0 md:h-screen md:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        )}
      >
        <div className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-base font-bold text-primary">
              {t('sas.platform')}
            </div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-accent">
              {t('sas.superadmin')}
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-ink-muted hover:bg-bg md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  cn(
                    'mb-1 flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary-50 text-primary'
                      : 'text-ink hover:bg-bg hover:text-primary',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(it.labelKey)}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-divider p-2">
          <button
            onClick={() => logout().then(() => navigate('/login', { replace: true }))}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-status-error hover:bg-status-error-light"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>{t('common.sair')}</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-divider bg-white px-4 py-3 md:px-6">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-2 text-primary hover:bg-bg md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="font-display text-lg text-primary md:hidden">{t('sas.platform')}</div>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-ink">{userNome}</div>
              <div className="text-xs text-ink-muted">{userEmail}</div>
            </div>
            <Avatar src={userAvatarUrl} name={userNome} size={36} />
          </div>
        </header>
        <main className="flex-1 overflow-x-hidden overflow-y-auto p-4 md:p-6">
          <RouteErrorBoundary>
            <Outlet />
          </RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}
