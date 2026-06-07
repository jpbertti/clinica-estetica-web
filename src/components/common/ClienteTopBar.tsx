import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronDown, LogIn, LogOut, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

/**
 * Cabeçalho do cliente (mesmo da home): marca Vellora à esquerda; à direita,
 * idioma + menu do usuário (logado) ou "Cadastre sua clínica" / idioma /
 * "Entrar" (visitante). Reutilizado na Home e na Minha Agenda.
 */
export function ClienteTopBar({ className }: { className?: string }) {
  const navigate = useNavigate();
  const t = useT();
  const { isAuthenticated, userNome, userAvatarUrl } = useAuth();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <img src="/vellora_escrito.png" alt="Vellora" className="h-7 w-auto md:h-8" />

      <div className="flex items-center gap-2">
        {isAuthenticated ? (
          <>
            <LanguageSwitcher compact />
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 shadow-card transition hover:shadow-elev"
              >
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-divider">
                  {userAvatarUrl ? (
                    <img src={userAvatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-soft-green">
                      <User className="h-4 w-4 text-primary" />
                    </span>
                  )}
                </span>
                <span className="hidden max-w-[140px] truncate text-sm font-semibold text-primary sm:block">
                  {userNome ?? t('home.myAccount')}
                </span>
                <ChevronDown
                  className={cn(
                    'h-4 w-4 text-ink-muted transition-transform',
                    userMenuOpen && 'rotate-180'
                  )}
                />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-xl bg-white py-1 shadow-elev">
                  <UserMenuItem
                    icon={<User className="h-4 w-4" />}
                    label={t('nav.perfil')}
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate('/perfil');
                    }}
                  />
                  <UserMenuItem
                    icon={<CalendarDays className="h-4 w-4" />}
                    label={t('nav.agendamentos')}
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate('/agenda');
                    }}
                  />
                  <div className="my-1 border-t border-divider" />
                  <UserMenuItem
                    icon={<LogOut className="h-4 w-4" />}
                    label={t('common.sair')}
                    danger
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate('/confirmacao-logout');
                    }}
                  />
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <Link
              to="/cadastro-clinica"
              className="hidden text-sm font-semibold text-primary hover:underline sm:inline"
            >
              {t('auth.login.registerClinic')} →
            </Link>
            <LanguageSwitcher />
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white shadow-card hover:bg-primary-600"
            >
              <LogIn className="h-4 w-4" />
              {t('auth.login.submit')}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

function UserMenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-bg',
        danger ? 'text-status-error' : 'text-primary'
      )}
    >
      <span className={danger ? 'text-status-error' : 'text-accent'}>{icon}</span>
      {label}
    </button>
  );
}
