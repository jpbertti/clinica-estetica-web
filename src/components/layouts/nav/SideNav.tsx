import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { NavItem } from './types';

const STORAGE_KEY = 'sidebar-pinned';

/**
 * Menu lateral do tablet e do computador (DESIGN.md › Navegação). Fica só com os
 * ícones e abre ao passar o mouse; o botão ☰ fixa aberto (lembrado no aparelho).
 * No celular não aparece: lá a navegação é a barra de baixo.
 */
export function SideNav({
  items,
  marca,
  onSair,
}: {
  items: NavItem[];
  /** Bloco do topo: logo (40px) + nome + papel. */
  marca?: { logo: ReactNode; titulo: string; subtitulo: string };
  /** Sem `onSair` (visitante), o rodapé "Sair" não aparece. */
  onSair?: () => void;
}) {
  const t = useT();
  const [fixado, setFixado] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [hover, setHover] = useState(false);
  const aberto = fixado || hover;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, fixado ? '1' : '0');
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }, [fixado]);

  return (
    <>
      <aside
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-divider bg-bg-card transition-[width] duration-base md:flex',
          aberto ? 'w-64' : 'w-20',
          aberto && !fixado && 'shadow-elev',
        )}
      >
        <div className={cn('flex px-3 pt-3', !aberto && 'justify-center')}>
          <button type="button"
            onClick={() => setFixado((v) => !v)}
            className="icon-btn text-primary hover:bg-bg"
            title={fixado ? t('admin.shell.collapseMenu') : t('admin.shell.expandMenu')}
            aria-label={t('admin.shell.toggleMenu')}
            aria-pressed={fixado}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        {marca && (
          <div className={cn('flex items-center gap-3 p-4', !aberto && 'justify-center')}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-divider bg-soft-green">
              {marca.logo}
            </span>
            {aberto && (
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-base font-bold text-primary">{marca.titulo}</div>
                <div className="eyebrow-sm truncate">{marca.subtitulo}</div>
              </div>
            )}
          </div>
        )}

        <nav aria-label={t('nav.principal')} className="no-scrollbar flex-1 overflow-y-auto p-2">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                title={aberto ? undefined : t(it.label)}
                data-guia={it.to}
                className={({ isActive }) =>
                  cn(
                    'relative mb-1 flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors',
                    !aberto && 'justify-center px-2',
                    isActive ? 'bg-primary-50 font-semibold text-primary' : 'text-ink hover:bg-bg hover:text-primary',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {/* Mesmo sinal da barra de baixo: ponto dourado no item ativo. */}
                    {isActive && <span aria-hidden className="absolute left-1 h-1 w-1 rounded-full bg-accent" />}
                    <Icon className="h-5 w-5 shrink-0" />
                    {aberto && <span className="truncate">{t(it.label)}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {onSair && (
        <div className="border-t border-divider p-2">
          <button type="button"
            onClick={onSair}
            title={aberto ? undefined : t('common.sair')}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-status-error hover:bg-status-error-light',
              !aberto && 'justify-center px-2',
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {aberto && <span>{t('common.sair')}</span>}
          </button>
        </div>
        )}
      </aside>

      {/* Reserva a largura do menu: fechado ocupa 80px; o hover abre POR CIMA do
          conteúdo; fixado empurra a página para 256px. */}
      <div aria-hidden className={cn('hidden shrink-0 transition-[width] duration-base md:block', fixado ? 'w-64' : 'w-20')} />
    </>
  );
}
