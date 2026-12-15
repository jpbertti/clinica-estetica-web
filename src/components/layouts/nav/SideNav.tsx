import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { NavItem } from './types';
import { gravarLocal } from '@/lib/armazenamento';

const STORAGE_KEY = 'sidebar-pinned';

/**
 * Menu lateral do tablet e do computador (DESIGN.md › Navegação). Fica só com os
 * ícones e abre ao passar o mouse; o botão ☰ fixa aberto (lembrado no aparelho).
 * No celular não aparece: lá a navegação é a barra de baixo.
 *
 * Notebook de pouca altura: o topo é uma linha só (☰ + logo + nome), os itens
 * ficam mais baixos e a lista rola com barra fina e pontas que somem. O item
 * ativo rola para a vista ao trocar de tela.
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
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // Item ativo à vista: em tela baixa ele pode estar abaixo da dobra do menu.
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [pathname]);

  useEffect(() => {
    gravarLocal(STORAGE_KEY, fixado ? '1' : '0'); // sem armazenamento: só não lembra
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
        {/* Topo numa linha: ☰ + logo + nome. Fechado, só o ☰ (o logo volta ao abrir). */}
        <div className={cn('flex shrink-0 items-center gap-2 border-b border-divider px-3 py-3', !aberto && 'justify-center')}>
          <button type="button"
            onClick={() => setFixado((v) => !v)}
            className="icon-btn shrink-0 text-primary hover:bg-bg"
            title={fixado ? t('admin.shell.collapseMenu') : t('admin.shell.expandMenu')}
            aria-label={t('admin.shell.toggleMenu')}
            aria-pressed={fixado}
          >
            <Menu className="h-5 w-5" />
          </button>
          {marca && aberto && (
            <>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-divider bg-soft-green">
                {marca.logo}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-base font-bold leading-tight text-primary">{marca.titulo}</div>
                <div className="eyebrow-sm truncate">{marca.subtitulo}</div>
              </div>
            </>
          )}
        </div>

        <nav
          ref={navRef}
          aria-label={t('navegacao.principal')}
          className="fade-y min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin] [--fade-a:12px] [--fade-b:24px]"
        >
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
                    'relative mb-1 flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors [@media(max-height:820px)]:mb-0.5 [@media(max-height:820px)]:py-2',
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
        <div className="shrink-0 border-t border-divider p-2">
          <button type="button"
            onClick={onSair}
            title={aberto ? undefined : t('comum.sair')}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-status-error hover:bg-status-error-light [@media(max-height:820px)]:py-2',
              !aberto && 'justify-center px-2',
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {aberto && <span>{t('comum.sair')}</span>}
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
