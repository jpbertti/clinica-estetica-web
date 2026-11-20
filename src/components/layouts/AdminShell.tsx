import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  DollarSign,
  Hourglass,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  Sparkles,
  UserCog,
  Users,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { Avatar } from '@/components/common/Avatar';
import { ClinicSwitcher } from '@/components/common/ClinicSwitcher';
import { FitText } from '@/components/common/FitText';
import { NotificationBell } from '@/components/common/NotificationBell';
import { UserNotificationsBell } from '@/components/common/UserNotificationsBell';
import { TrialBanner } from '@/components/common/TrialBanner';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

const items = [
  { to: '/admin', label: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/agendamentos', label: 'nav.agendamentos', icon: CalendarDays },
  { to: '/admin/lembretes', label: 'nav.lembretes', icon: WhatsAppIcon },
  { to: '/admin/lista-espera', label: 'nav.lista_espera', icon: Hourglass },
  { to: '/admin/servicos', label: 'nav.servicos', icon: Sparkles },
  { to: '/admin/clientes', label: 'nav.clientes', icon: Users },
  { to: '/admin/profissionais', label: 'nav.profissionais', icon: UserCog },
  { to: '/admin/produtos', label: 'nav.produtos', icon: Package },
  { to: '/admin/caixa', label: 'nav.caixa', icon: DollarSign },
  { to: '/admin/reports-admin', label: 'nav.relatorios', icon: BarChart3 },
  { to: '/admin/assinatura', label: 'nav.assinatura', icon: CreditCard },
  { to: '/admin/configuracoes', label: 'nav.configuracoes', icon: Settings },
];

const STORAGE_KEY = 'admin-sidebar-pinned';

export function AdminShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const { userNome, userEmail, userAvatarUrl } = useAuth();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { nomeComercial, logoUrl, loadConfig } = useAppConfig();

  // Sincroniza configurações da clínica ativa sempre que ela muda.
  useEffect(() => {
    loadConfig(clinicaAtivaId);
  }, [clinicaAtivaId, loadConfig]);

  /** Fixado aberto em desktop (controlado pelo botão hambúrguer). */
  const [pinned, setPinned] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  });
  /** Expandido temporariamente ao passar o mouse (desktop). */
  const [hovered, setHovered] = useState(false);
  /** Aberto em mobile (overlay). */
  const [mobileOpen, setMobileOpen] = useState(false);

  // Em desktop: expande quando fixado OU ao passar o mouse; senão fica só ícones.
  const expanded = pinned || hovered;
  const collapsed = !expanded;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, pinned ? '1' : '0');
    } catch {/* ignora */}
  }, [pinned]);

  // Fecha overlay mobile ao navegar
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const sidebarWidth = collapsed ? 'md:w-20' : 'md:w-64';

  return (
    <div className="flex min-h-screen bg-bg">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      {/* Overlay mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-divider bg-white transition-transform duration-base',
          'md:top-0 md:h-screen md:translate-x-0 md:transition-[width] md:duration-base',
          sidebarWidth,
          // Quando expande só por hover (não fixado), sobrepõe o conteúdo com sombra.
          expanded && !pinned && 'md:shadow-elev',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        {/* Hamburguer no topo do sidebar — fixa/desafixa em desktop */}
        <div className={cn('flex px-3 pt-3', collapsed ? 'md:justify-center' : 'justify-start')}>
          <button
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileOpen(false);
              } else {
                setPinned((v) => !v);
              }
            }}
            className="rounded-md p-2 text-primary hover:bg-bg"
            title={pinned ? t('admin.shell.collapseMenu') : t('admin.shell.expandMenu')}
            aria-label={t('admin.shell.toggleMenu')}
            aria-pressed={pinned}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-3 p-4">
          <ClinicLogo logoUrl={logoUrl} collapsed={collapsed} />
          {/* Nome + "Painel Administrativo": sempre visível no drawer mobile;
              escondido apenas no desktop quando a barra está colapsada. */}
          <div className={cn('min-w-0 flex-1', collapsed && 'md:hidden')}>
            <div className="truncate font-display text-base font-bold text-primary">
              {nomeComercial}
            </div>
            <div className="eyebrow-sm truncate">
              {t('admin.shell.panel')}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                title={collapsed ? t(it.label) : undefined}
                className={({ isActive }) =>
                  cn(
                    'group relative mb-1 flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium transition-colors',
                    collapsed && 'md:justify-center md:px-2',
                    isActive
                      ? 'bg-primary-50 text-primary'
                      : 'text-ink hover:bg-bg hover:text-primary'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={cn(collapsed && 'md:hidden')}>{t(it.label)}</span>
                {/* Tooltip quando colapsado */}
                {collapsed && (
                  <span className="pointer-events-none absolute left-full top-1/2 ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-primary px-2 py-1 text-xs font-bold text-white opacity-0 shadow-elev transition-opacity md:group-hover:block md:group-hover:opacity-100">
                    {t(it.label)}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-divider p-2">
          <button
            onClick={() => navigate('/admin/confirmacao-logout')}
            title={collapsed ? t('common.sair') : undefined}
            className={cn(
              'group relative flex w-full items-center gap-3 rounded-md px-3 py-3 text-sm font-medium text-status-error hover:bg-status-error-light',
              collapsed && 'md:justify-center md:px-2'
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={cn(collapsed && 'md:hidden')}>{t('common.sair')}</span>
          </button>
        </div>
      </aside>

      {/* Espaçador: reserva a largura da barra no layout (desktop). Fica em
          w-20 enquanto não fixado, então o hover expande a barra SOBRE o
          conteúdo sem empurrar a página; ao fixar, vai para w-64. */}
      <div
        aria-hidden
        className={cn(
          'hidden shrink-0 transition-[width] duration-base md:block',
          pinned ? 'md:w-64' : 'md:w-20'
        )}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-divider bg-white px-4 py-3 md:gap-3 md:px-6">
          {/* Hamburguer só em mobile (abre overlay) */}
          <button
            onClick={() => setMobileOpen(true)}
            className="-ml-2 rounded-md p-2 text-primary hover:bg-bg md:hidden"
            aria-label={t('admin.shell.openMenu')}
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Nome da clínica visível no mobile */}
          <FitText className="flex-1 font-display text-primary md:hidden">{nomeComercial}</FitText>

          {/* Marca Vellora — lado esquerdo (desktop) */}
          <img src="/vellora_escrito.png" alt="Vellora" className="hidden h-8 w-auto md:block" />

          <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-3">
            <span className="hidden md:inline-flex"><LanguageSwitcher compact /></span>
            <UserNotificationsBell />
            <NotificationBell />
            <ClinicSwitcher compact />
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-ink">{userNome}</div>
              <div className="text-xs text-ink-muted">{userEmail}</div>
            </div>
            <Avatar src={userAvatarUrl} name={userNome} size={36} />
          </div>
        </header>

        {clinicaAtivaId && <TrialBanner clinicaId={clinicaAtivaId} />}

        <main id="conteudo" tabIndex={-1} className="flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 md:px-6 lg:px-8 focus:outline-none">
          <RouteErrorBoundary>
            <Outlet />
          </RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}

function ClinicLogo({ logoUrl, collapsed }: { logoUrl: string | null; collapsed: boolean }) {
  return (
    <div
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-divider bg-soft-green',
        collapsed && 'md:mx-auto'
      )}
    >
      {logoUrl ? (
        <img src={logoUrl} alt="Logo" className="h-full w-full object-cover" />
      ) : (
        <Building2 className="h-5 w-5 text-primary" />
      )}
    </div>
  );
}
