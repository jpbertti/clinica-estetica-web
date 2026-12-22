import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronRight, ChevronUp, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { usePilulaDeslizante } from '@/components/ui/PilulaDeslizante';
import { useBottomNavOffset } from '../useBottomNavOffset';
import { ehGrupo, navAtivo, type NavEntrada, type NavGrupo, type NavItem } from './types';

/**
 * Barra de baixo do celular (DESIGN.md › Navegação): pílula de vidro solta do rodapé,
 * com uma faixa desfocada atrás. Até 5 posições, todas iguais: ícone + rótulo curto;
 * a ativa ganha fundo verde e fica branca.
 * Com `mais`, a última posição abre, logo acima da barra e da mesma largura, uma lista
 * de vidro com o resto do menu (ícone + nome). Grupo (seta ›) abre um cartão por cima
 * da lista com as sub-abas; a seta ⌃ do cartão fecha e volta à lista.
 * Some a partir do tablet (md), onde o menu é lateral.
 * Ao rolar para baixo a barra encolhe (some o rótulo, fica só o ícone); ao rolar para cima volta.
 * A cor verde é a pílula deslizante: vai da aba antiga para a nova (e para o "Mais" ao abrir).
 */
/** Some de cima para baixo: o vidro começa transparente e fica cheio perto do rodapé. */
const FAIXA = 'linear-gradient(in oklch to top, black 45%, transparent)';

export function TabBar({ items, mais, iconeMais = MoreHorizontal }: { items: NavItem[]; mais?: NavEntrada[]; iconeMais?: NavItem['icon'] }) {
  const t = useT();
  const { pathname } = useLocation();
  const navRef = useBottomNavOffset();
  const [maisAberto, setMaisAberto] = useState(false);
  const compacta = useCompactaAoRolar(pathname);

  const maisRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const linhasRef = useRef<HTMLDivElement>(null);
  /** Grupo com o cartão de sub-abas aberto (pelo rótulo), ou null. */
  const [grupo, setGrupo] = useState<string | null>(null);

  useEffect(() => {
    setMaisAberto(false);
    setGrupo(null);
  }, [pathname]);
  useEffect(() => {
    if (!maisAberto) setGrupo(null);
  }, [maisAberto]);

  // Aberta: o fundo trava (só a lista rola), como nos modais.
  useEffect(() => {
    if (!maisAberto) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [maisAberto]);

  // Aberta: foco no primeiro item. Esc fecha o cartão do grupo, se houver; senão a lista.
  useEffect(() => {
    if (!maisAberto) return;
    listaRef.current?.querySelector<HTMLElement>('a, button')?.focus();
  }, [maisAberto]);
  useEffect(() => {
    if (!maisAberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (grupo) return fecharGrupo();
      setMaisAberto(false);
      maisRef.current?.focus();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  });

  /** Fecha o cartão e devolve o foco à linha do grupo. */
  const fecharGrupo = () => {
    const nome = grupo;
    setGrupo(null);
    if (nome) requestAnimationFrame(() => listaRef.current?.querySelector<HTMLElement>(`[data-grupo="${nome}"]`)?.focus());
  };

  const folhas = (mais ?? []).flatMap((e) => (ehGrupo(e) ? e.filhos : [e]));
  // O "Mais" marca a tela só quando ela não tem aba própria na barra (a Agenda, por
  // exemplo, está nos dois): duas marcadas deixavam o "Mais" branco e sem fundo.
  const maisAtivo = folhas.some((it) => navAtivo(it, pathname)) && !items.some((it) => navAtivo(it, pathname));
  const grupoAberto = mais?.find((e): e is NavGrupo => ehGrupo(e) && e.label === grupo);
  const barra = usePilulaDeslizante<HTMLDivElement>(`${pathname}|${maisAberto}|${compacta}`);

  // Cartão aberto: as linhas de trás ficam fora do toque, do Tab e do leitor de tela.
  // (React 18 não conhece `inert` como prop, por isso vai direto no elemento.)
  useEffect(() => {
    linhasRef.current?.toggleAttribute('inert', !!grupoAberto);
  }, [grupoAberto]);

  return (
    <>
      <nav
        ref={navRef}
        aria-label={t('navegacao.principal')}
        data-compacta={compacta || undefined}
        className={cn(
          'pointer-events-none fixed inset-x-0 bottom-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden',
          // Aberta, fica acima do véu (que cobre também o topo do app, z-20).
          maisAberto ? 'z-[22]' : 'z-20',
        )}
      >
        {/* Faixa de vidro: borra o que passa por trás, para o olhar ir para a barra. */}
        <div aria-hidden className="absolute inset-x-0 -top-6 bottom-0 bg-bg/40 backdrop-blur-md" style={{ WebkitMaskImage: FAIXA, maskImage: FAIXA }} />
        {/* A lista do "Mais" é irmã da pílula (e não filha): vidro dentro de vidro não borra a página. */}
        <div className="relative mx-auto max-w-md">
          {mais && (
            <div
              ref={listaRef}
              id="menu-mais"
              aria-label={t('navegacao.mais')}
              role="group"
              className={cn(
                'absolute inset-x-0 bottom-full mb-2 max-h-[calc(100dvh-var(--bottom-nav-h,6rem)-5rem)] origin-bottom-right overflow-y-auto overscroll-contain rounded-3xl border border-white/60 bg-bg-card/85 p-1.5 shadow-elev backdrop-blur-xl transition-[opacity,transform,visibility] duration-base ease-out',
                maisAberto ? 'pointer-events-auto visible scale-100 opacity-100' : 'invisible translate-y-2 scale-95 opacity-0',
              )}
            >
              {/* Com o cartão de um grupo aberto, as linhas de trás desfocam e esmaecem. */}
              <div
                ref={linhasRef}
                className={cn('transition-[filter,opacity] duration-base ease-out', grupoAberto && 'opacity-60 blur-[3px]')}
              >
              {mais.map((it) => {
                const Icon = it.icon;
                if (ehGrupo(it)) {
                  const ativo = it.filhos.some((f) => navAtivo(f, pathname));
                  return (
                    <button
                      key={it.label}
                      type="button"
                      data-grupo={it.label}
                      onClick={() => setGrupo(it.label)}
                      aria-expanded={grupo === it.label}
                      className={cn(
                        'press flex h-12 w-full items-center gap-3 rounded-2xl px-4 text-left text-sm transition-colors',
                        ativo ? 'font-semibold text-primary' : 'font-medium text-ink hover:bg-primary/5',
                      )}
                    >
                      <Icon className={cn('h-5 w-5 shrink-0', ativo ? 'text-primary' : 'text-ink-muted')} />
                      <span className="min-w-0 flex-1 truncate">{t(it.label)}</span>
                      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-muted" />
                    </button>
                  );
                }
                const ativo = navAtivo(it, pathname);
                return (
                  <NavLink
                    key={it.to}
                    to={it.to}
                    end={it.end}
                    className={cn(
                      'press flex h-12 items-center gap-3 rounded-2xl px-4 text-sm transition-colors',
                      ativo ? 'bg-primary font-semibold text-white' : 'font-medium text-ink hover:bg-primary/5',
                    )}
                  >
                    <Icon className={cn('h-5 w-5 shrink-0', ativo ? 'text-white' : 'text-ink-muted')} />
                    <span className="min-w-0 truncate">{t(it.label)}</span>
                  </NavLink>
                );
              })}
              </div>
              {/* Toque nas opções desfocadas fecha o cartão e volta à lista. */}
              {grupoAberto && <button type="button" tabIndex={-1} aria-hidden className="absolute inset-0 cursor-default" onClick={fecharGrupo} />}
              {grupoAberto && <CartaoGrupo key={grupoAberto.label} grupo={grupoAberto} lista={listaRef} pathname={pathname} onFechar={fecharGrupo} />}
            </div>
          )}
          <div
            ref={barra.ref}
            {...barra.grupo}
            className={cn(
              'pointer-events-auto relative flex items-stretch gap-1 border border-white/60 bg-bg-card/75 shadow-elev backdrop-blur-xl rounded-3xl transition-[padding] duration-base ease-out',
              compacta ? 'p-1' : 'p-1.5',
            )}
          >
            {barra.pilula}
            {items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end} className="min-w-0 flex-1 rounded-2xl" data-guia={it.to}>
                {/* Com o "Mais" aberto, a pílula vai para ele: uma aba verde por vez. */}
                {({ isActive }) => <Aba icon={it.icon} rotulo={t(it.label)} ativo={isActive && !maisAberto} compacta={compacta} />}
              </NavLink>
            ))}
            {mais && (
              <button
                ref={maisRef}
                type="button"
                onClick={() => setMaisAberto((v) => !v)}
                className="min-w-0 flex-1 rounded-2xl"
                aria-expanded={maisAberto}
                aria-controls="menu-mais"
                data-guia="mais"
              >
                <Aba icon={iconeMais} rotulo={t('navegacao.mais')} ativo={maisAtivo || maisAberto} compacta={compacta} />
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Véu: desfoca um pouco a tela (topo incluso) e trava o toque nela; tocar fecha. */}
      {mais && maisAberto && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          className="anim-fade fixed inset-0 z-[21] cursor-default touch-none bg-ink/10 backdrop-blur-sm md:hidden"
          onClick={() => setMaisAberto(false)}
        />
      )}
    </>
  );
}

/**
 * Cartão das sub-abas de um grupo do "Mais": abre por cima da lista, na altura da linha
 * do grupo (sobe o que for preciso para caber). A seta ⌃ fecha e volta à lista.
 */
function CartaoGrupo({
  grupo,
  lista,
  pathname,
  onFechar,
}: {
  grupo: NavGrupo;
  lista: RefObject<HTMLDivElement | null>;
  pathname: string;
  onFechar: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [topo, setTopo] = useState(0);
  const Icon = grupo.icon;

  useLayoutEffect(() => {
    const el = ref.current;
    const linha = lista.current?.querySelector<HTMLElement>(`[data-grupo="${grupo.label}"]`);
    if (!el || !linha || !lista.current) return;
    const max = lista.current.scrollHeight - el.offsetHeight;
    setTopo(Math.max(0, Math.min(linha.offsetTop - 4, max)));
    el.querySelector<HTMLElement>('a')?.focus();
  }, [grupo.label, lista]);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t(grupo.label)}
      style={{ top: topo }}
      className="anim-fade absolute inset-x-0 z-10 rounded-3xl border border-white/60 bg-bg-card/85 p-1.5 shadow-elev backdrop-blur-xl"
    >
      <button
        type="button"
        onClick={onFechar}
        aria-expanded
        className="press flex h-12 w-full items-center gap-3 rounded-2xl px-4 text-left text-sm font-semibold text-primary"
      >
        <Icon className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{t(grupo.label)}</span>
        <ChevronUp aria-hidden className="h-4 w-4 shrink-0 text-ink-muted" />
      </button>
      <div className="mx-4 mb-1 border-t border-divider" />
      {grupo.filhos.map((f) => {
        const ativo = navAtivo(f, pathname);
        const Sub = f.icon;
        return (
          <NavLink
            key={f.to}
            to={f.to}
            end={f.end}
            className={cn(
              'press flex h-12 items-center gap-3 rounded-2xl px-4 text-sm transition-colors',
              ativo ? 'bg-primary font-semibold text-white' : 'font-medium text-ink hover:bg-primary/5',
            )}
          >
            <Sub className={cn('h-5 w-5 shrink-0', ativo ? 'text-white' : 'text-ink-muted')} />
            <span className="min-w-0 truncate">{t(f.label)}</span>
          </NavLink>
        );
      })}
    </div>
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
      data-marcada={ativo || undefined}
      className={cn(
        'press flex flex-col items-center justify-center rounded-2xl text-xs transition-[height,background-color,color] duration-base ease-out',
        compacta ? 'h-10' : 'h-14',
        ativo ? 'bg-primary font-semibold text-white' : 'font-medium text-ink-muted hover:text-primary',
      )}
    >
      {/* Ícone e rótulo com `relative`: ficam por cima da pílula deslizante. */}
      <Icon className="relative h-5 w-5 shrink-0" />
      {/* O rótulo encolhe até sumir, mas segue no DOM: leitor de tela continua lendo o nome da aba. */}
      <span
        className={cn(
          'relative grid w-full transition-[grid-template-rows,opacity,margin] duration-base ease-out',
          compacta ? 'mt-0 grid-rows-[0fr] opacity-0' : 'mt-0.5 grid-rows-[1fr] opacity-100',
        )}
      >
        <span className="min-h-0 overflow-hidden truncate px-1 text-center">{rotulo}</span>
      </span>
    </span>
  );
}
