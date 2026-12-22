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
 * Ao rolar para baixo a barra encolhe (some o rótulo, fica só o ícone); ao rolar para cima volta.
 */
/** Some de cima para baixo: o vidro começa transparente e fica cheio perto do rodapé. */
const FAIXA = 'linear-gradient(in oklch to top, black 45%, transparent)';

export function TabBar({ items, mais }: { items: NavItem[]; mais?: NavItem[] }) {
  const t = useT();
  const { pathname } = useLocation();
  const navRef = useBottomNavOffset();
  const [maisAberto, setMaisAberto] = useState(false);
  const compacta = useCompactaAoRolar(pathname);

  useEffect(() => setMaisAberto(false), [pathname]);

  const maisAtivo = !!mais?.some((it) => navAtivo(it, pathname));

  return (
    <>
      <nav
        ref={navRef}
        aria-label={t('navegacao.principal')}
        data-compacta={compacta || undefined}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {/* Faixa de vidro: borra o que passa por trás, para o olhar ir para a barra. */}
        <div aria-hidden className="absolute inset-x-0 -top-6 bottom-0 bg-bg/40 backdrop-blur-md" style={{ WebkitMaskImage: FAIXA, maskImage: FAIXA }} />
        <div
          className={cn(
            'pointer-events-auto relative mx-auto flex max-w-md items-stretch gap-1 border border-white/60 bg-bg-card/75 shadow-elev backdrop-blur-xl transition-[padding,border-radius] duration-300 ease-out',
            compacta ? 'rounded-[1.375rem] p-1' : 'rounded-3xl p-1.5',
          )}
        >
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.end} className="min-w-0 flex-1 rounded-2xl" data-guia={it.to}>
              {({ isActive }) => <Aba icon={it.icon} rotulo={t(it.label)} ativo={isActive} compacta={compacta} />}
            </NavLink>
          ))}
          {mais && (
            <button type="button" onClick={() => setMaisAberto(true)} className="min-w-0 flex-1 rounded-2xl" aria-haspopup="dialog" data-guia="mais">
              <Aba icon={MoreHorizontal} rotulo={t('navegacao.mais')} ativo={maisAtivo} compacta={compacta} />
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

/** Quanto rolar numa direção antes de trocar o estado: evita piscar com tremidas do dedo. */
const LIMIAR = 12;
/** Perto do topo a barra fica sempre cheia. */
const TOPO = 24;

/**
 * `true` enquanto a pessoa rola para baixo; volta a `false` ao rolar para cima,
 * ao chegar perto do topo ou ao trocar de tela.
 */
function useCompactaAoRolar(pathname: string) {
  const [compacta, setCompacta] = useState(false);

  useEffect(() => {
    setCompacta(false);
    let ultimo = window.scrollY;
    let acumulado = 0;
    let quadro = 0;

    const medir = () => {
      quadro = 0;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      // Fora dos limites é o "elástico" do iOS: não conta como rolagem.
      if (y < 0 || y > max) return;
      const delta = y - ultimo;
      ultimo = y;
      if (y <= TOPO) {
        acumulado = 0;
        setCompacta(false);
        return;
      }
      // Trocou de direção: recomeça a contar.
      acumulado = Math.sign(delta) === Math.sign(acumulado) ? acumulado + delta : delta;
      if (acumulado > LIMIAR) setCompacta(true);
      else if (acumulado < -LIMIAR) setCompacta(false);
    };
    const aoRolar = () => {
      if (!quadro) quadro = requestAnimationFrame(medir);
    };

    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => {
      window.removeEventListener('scroll', aoRolar);
      if (quadro) cancelAnimationFrame(quadro);
    };
  }, [pathname]);

  return compacta;
}

function Aba({ icon: Icon, rotulo, ativo, compacta }: { icon: NavItem['icon']; rotulo: string; ativo: boolean; compacta: boolean }) {
  return (
    <span
      className={cn(
        'press flex flex-col items-center justify-center rounded-2xl text-xs transition-[height,background-color,color] duration-300 ease-out',
        compacta ? 'h-10' : 'h-14',
        ativo ? 'bg-primary font-semibold text-white' : 'font-medium text-ink-muted hover:text-primary',
      )}
    >
      <Icon className="h-5 w-5 shrink-0" />
      {/* O rótulo encolhe até sumir, mas segue no DOM: leitor de tela continua lendo o nome da aba. */}
      <span
        className={cn(
          'grid w-full transition-[grid-template-rows,opacity,margin] duration-300 ease-out',
          compacta ? 'mt-0 grid-rows-[0fr] opacity-0' : 'mt-0.5 grid-rows-[1fr] opacity-100',
        )}
      >
        <span className="min-h-0 overflow-hidden truncate px-1 text-center">{rotulo}</span>
      </span>
    </span>
  );
}
