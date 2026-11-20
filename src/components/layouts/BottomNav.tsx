import { NavLink, useLocation } from 'react-router-dom';
import { Building2, CalendarDays, User } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useBottomNavOffset } from './useBottomNavOffset';

/**
 * Barra de navegação inferior do cliente — fixa: Clínicas, Agendamentos e Perfil.
 * Reutilizada pelo shell do cliente e pelas telas de Login/Cadastro (para que o
 * visitante consiga navegar de volta à lista de clínicas).
 */
const TABS = [
  { to: '/clinicas', labelKey: 'nav.clinicas', icon: Building2 },
  { to: '/agenda', labelKey: 'nav.agendamentos', icon: CalendarDays },
  { to: '/perfil', labelKey: 'nav.perfil', icon: User },
];

export function BottomNav() {
  const { pathname } = useLocation();
  const t = useT();
  const navRef = useBottomNavOffset();
  return (
    <nav ref={navRef} className="fixed bottom-0 left-0 right-0 z-20 border-t border-divider bg-white shadow-elev">
      <div className="mx-auto flex max-w-3xl items-stretch justify-around">
        {TABS.map((tab) => {
          const active = pathname === tab.to || pathname.startsWith(tab.to + '/');
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium transition-colors',
                active ? 'text-primary' : 'text-ink-muted hover:text-primary',
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{t(tab.labelKey)}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
