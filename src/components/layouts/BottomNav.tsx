import { NavLink, useLocation } from 'react-router-dom';
import { Building2, CalendarDays, User } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Barra de navegação inferior do cliente — fixa: Clínicas, Agendamentos e Perfil.
 * Reutilizada pelo shell do cliente e pelas telas de Login/Cadastro (para que o
 * visitante consiga navegar de volta à lista de clínicas).
 */
const TABS = [
  { to: '/', label: 'Clínicas', icon: Building2 },
  { to: '/agenda', label: 'Agendamentos', icon: CalendarDays },
  { to: '/perfil', label: 'Perfil', icon: User },
];

export function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-20 border-t border-divider bg-white shadow-elev">
      <div className="mx-auto flex max-w-3xl items-stretch justify-around">
        {TABS.map((t) => {
          const active = pathname === t.to || pathname.startsWith(t.to + '/');
          const Icon = t.icon;
          return (
            <NavLink
              key={t.to}
              to={t.to}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-2 text-xs font-medium transition-colors',
                active ? 'text-primary' : 'text-ink-muted hover:text-primary',
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{t.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
