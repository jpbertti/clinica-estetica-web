import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useBottomNavOffset } from '../useBottomNavOffset';
import { navAtivo, type NavItem } from './types';

/**
 * Barra de baixo do celular (DESIGN.md › Navegação): pílula de vidro solta do rodapé,
 * com uma faixa desfocada atrás. Até 5 posições, todas iguais: ícone + rótulo curto;
 * a ativa ganha fundo verde e fica branca.
 * Com `mais`, a última posição abre um modal com o resto do menu.
 * Some a partir do tablet (md), onde o menu é lateral.
 */
/** Some de cima para baixo: o vidro começa transparente e fica cheio perto do rodapé. */
const FAIXA = 'linear-gradient(in oklch to top, black 45%, transparent)';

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
        aria-label={t('navegacao.principal')}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {/* Faixa de vidro: borra o que passa por trás, para o olhar ir para a barra. */}
        <div aria-hidden className="absolute inset-x-0 -top-6 bottom-0 bg-bg/40 backdrop-blur-md" style={{ WebkitMaskImage: FAIXA, maskImage: FAIXA }} />
        <div className="pointer-events-auto relative mx-auto flex max-w-md items-stretch gap-1 rounded-3xl border border-white/60 bg-bg-card/75 p-1.5 shadow-elev backdrop-blur-xl">
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.end} className="min-w-0 flex-1 rounded-2xl" data-guia={it.to}>
              {({ isActive }) => <Aba icon={it.icon} rotulo={t(it.label)} ativo={isActive} />}
            </NavLink>
          ))}
          {mais && (
            <button type="button" onClick={() => setMaisAberto(true)} className="min-w-0 flex-1 rounded-2xl" aria-haspopup="dialog" data-guia="mais">
              <Aba icon={MoreHorizontal} rotulo={t('navegacao.mais')} ativo={maisAtivo} />
            </button>
          )}
        </div>
      </nav>

      {mais && (
        <Modal open={maisAberto} onClose={() => setMaisAberto(false)} title={t('navegacao.mais')} size="sm">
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
        'press flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs transition-colors duration-fast',
        ativo ? 'bg-primary font-semibold text-white' : 'font-medium text-ink-muted hover:text-primary',
      )}
    >
      <Icon className="h-5 w-5" />
      <span className="max-w-full truncate px-1">{rotulo}</span>
    </span>
  );
}
