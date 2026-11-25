import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useBottomNavOffset } from '../useBottomNavOffset';
import { navAtivo, type NavItem } from './types';

/**
 * Barra de baixo do celular (DESIGN.md › Navegação). Até 5 posições, todas iguais:
 * ícone + rótulo curto; a ativa fica em verde com o ponto dourado em cima.
 * Com `mais`, a última posição abre um modal com o resto do menu.
 * Some a partir do tablet (md), onde o menu é lateral.
 */
export function TabBar({ items, mais }: { items: NavItem[]; mais?: NavItem[] }) {
  const t = useT();
  const { pathname } = useLocation();
  const navRef = useBottomNavOffset();
  const [maisAberto, setMaisAberto] = useState(false);

  useEffect(() => setMaisAberto(false), [pathname]);

  const maisAtivo = !!mais?.some((it) => navAtivo(it, pathname));

  return (
    <>
      <nav
        ref={navRef}
        aria-label={t('nav.principal')}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-divider bg-bg-card pb-[env(safe-area-inset-bottom)] shadow-nav md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch">
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.end} className="flex-1" data-guia={it.to}>
              {({ isActive }) => <Aba icon={it.icon} rotulo={t(it.label)} ativo={isActive} />}
            </NavLink>
          ))}
          {mais && (
            <button type="button" onClick={() => setMaisAberto(true)} className="flex-1" aria-haspopup="dialog" data-guia="mais">
              <Aba icon={MoreHorizontal} rotulo={t('nav.mais')} ativo={maisAtivo} />
            </button>
          )}
        </div>
      </nav>

      {mais && (
        <Modal open={maisAberto} onClose={() => setMaisAberto(false)} title={t('nav.mais')} size="sm">
          <div className="grid grid-cols-2 gap-3">
            {mais.map((it) => {
              const Icon = it.icon;
              const ativo = navAtivo(it, pathname);
              return (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.end}
                  className={cn(
                    'press flex flex-col items-start gap-2 rounded-xl border p-4 text-sm font-semibold transition-colors',
                    ativo ? 'border-primary/30 bg-primary-50 text-primary' : 'border-divider bg-bg-card text-ink hover:bg-bg',
                  )}
                >
                  <Icon className={cn('h-5 w-5', ativo ? 'text-primary' : 'text-ink-muted')} />
                  {t(it.label)}
                </NavLink>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}

function Aba({ icon: Icon, rotulo, ativo }: { icon: NavItem['icon']; rotulo: string; ativo: boolean }) {
  return (
    <span
      className={cn(
        'press relative flex h-16 flex-col items-center justify-center gap-1 text-xs transition-colors duration-fast',
        ativo ? 'font-semibold text-primary' : 'font-medium text-ink-muted hover:text-primary',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute top-1.5 h-1 w-1 rounded-full bg-accent transition-opacity duration-fast',
          ativo ? 'opacity-100' : 'opacity-0',
        )}
      />
      <Icon className="h-5 w-5" />
      <span className="max-w-full truncate px-1">{rotulo}</span>
    </span>
  );
}
