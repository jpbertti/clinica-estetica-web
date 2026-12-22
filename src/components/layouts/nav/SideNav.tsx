import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, Menu } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { ehGrupo, navAtivo, type NavEntrada, type NavGrupo, type NavItem } from './types';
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
 *
 * Grupos (Agenda, Clientes, Caixa…): uma linha com seta que abre as sub-abas logo
 * abaixo; a seta gira ao abrir. O grupo da tela atual já vem aberto. Só um grupo
 * fica aberto por vez: abrir outro fecha o anterior. Com o menu fechado (só
 * ícones), o grupo é um atalho para a primeira sub-aba.
 */
export function SideNav({
  items,
  marca,
  onSair,
  iconeSair: IconeSair = LogOut,
}: {
  items: NavEntrada[];
  /** Bloco do topo: logo (40px) + nome + papel. */
  marca?: { logo: ReactNode; titulo: string; subtitulo: string };
  /** Sem `onSair` (visitante), o rodapé "Sair" não aparece. */
  onSair?: () => void;
  /** Ícone do "Sair" do rodapé (padrão: seta saindo). */
  iconeSair?: NavItem['icon'];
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
  const grupoDaTela = items.find((e): e is NavGrupo => ehGrupo(e) && e.filhos.some((f) => navAtivo(f, pathname)))?.label ?? null;
  // Um grupo aberto por vez (pelo label); começa no grupo da tela atual.
  const [grupoAberto, setGrupoAberto] = useState<string | null>(grupoDaTela);

  // Entrou numa sub-aba (por link, busca ou voltar): o grupo dela abre e os outros fecham.
  useEffect(() => {
    if (grupoDaTela) setGrupoAberto(grupoDaTela);
  }, [grupoDaTela]);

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
          {items.map((it) =>
            ehGrupo(it) ? (
              <Grupo
                key={it.label}
                grupo={it}
                aberto={aberto}
                pathname={pathname}
                expandido={grupoAberto === it.label}
                onAlternar={() => setGrupoAberto((g) => (g === it.label ? null : it.label))}
              />
            ) : (
              <Item key={it.to} item={it} aberto={aberto} />
            ),
          )}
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
            <IconeSair className="h-5 w-5 shrink-0" />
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

const LINHA =
  'relative mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors [@media(max-height:820px)]:mb-0.5 [@media(max-height:820px)]:py-2';

function Item({ item: it, aberto }: { item: NavItem; aberto: boolean }) {
  const t = useT();
  const Icon = it.icon;
  return (
    <NavLink
      to={it.to}
      end={it.end}
      title={aberto ? undefined : t(it.label)}
      data-guia={it.to}
      className={({ isActive }) =>
        cn(LINHA, !aberto && 'justify-center px-2', isActive ? 'bg-primary-50 font-semibold text-primary' : 'text-ink hover:bg-bg hover:text-primary')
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
}

function Grupo({
  grupo,
  aberto,
  pathname,
  expandido,
  onAlternar,
}: {
  grupo: NavGrupo;
  aberto: boolean;
  pathname: string;
  expandido: boolean;
  onAlternar: () => void;
}) {
  const t = useT();
  const Icon = grupo.icon;
  const contemAtual = grupo.filhos.some((f) => navAtivo(f, pathname));
  const id = `grupo-${grupo.filhos[0].to.replace(/\W+/g, '-')}`;

  // Menu só com ícones: o grupo vira atalho para a primeira sub-aba.
  if (!aberto) {
    return (
      <NavLink
        to={grupo.filhos[0].to}
        title={t(grupo.label)}
        data-guia={grupo.filhos[0].to}
        aria-current={contemAtual ? 'page' : undefined}
        className={cn(LINHA, 'justify-center px-2', contemAtual ? 'bg-primary-50 text-primary' : 'text-ink hover:bg-bg hover:text-primary')}
      >
        {contemAtual && <span aria-hidden className="absolute left-1 h-1 w-1 rounded-full bg-accent" />}
        <Icon className="h-5 w-5 shrink-0" />
      </NavLink>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={expandido}
        aria-controls={id}
        data-guia={grupo.filhos[0].to}
        className={cn(LINHA, contemAtual ? 'font-semibold text-primary' : 'text-ink hover:bg-bg hover:text-primary')}
      >
        <Icon className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{t(grupo.label)}</span>
        <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-ink-muted transition-transform duration-base', expandido && 'rotate-180')} />
      </button>
      {/* Abre e fecha deslizando (grid 0fr → 1fr); fechado, as sub-abas saem do Tab. */}
      <div id={id} className={cn('grid transition-[grid-template-rows] duration-base ease-out', expandido ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <div className={cn('min-h-0 overflow-hidden', !expandido && 'invisible')}>
          <div className="mb-1 ml-5 border-l border-divider pl-2">
            {grupo.filhos.map((f) => {
              const Sub = f.icon;
              return (
              <NavLink
                key={f.to}
                to={f.to}
                end={f.end}
                className={({ isActive }) =>
                  cn(
                    'relative mb-0.5 flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors',
                    isActive ? 'bg-primary-50 font-semibold text-primary' : 'font-medium text-ink-muted hover:bg-bg hover:text-primary',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span aria-hidden className="absolute -left-2 h-4 w-0.5 -translate-x-1/2 rounded-full bg-accent" />}
                    <Sub className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t(f.label)}</span>
                  </>
                )}
              </NavLink>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
