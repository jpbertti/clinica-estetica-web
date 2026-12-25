import { useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { FitText } from '@/components/common/FitText';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { SideNav } from './SideNav';
import { TabBar } from './TabBar';
import type { NavEntrada, NavItem } from './types';
import { useArrastarEntreAbas } from './useArrastarEntreAbas';
import { useTopoAoRolar } from './useTopoAoRolar';
import { FAIXA_TOPO, VIDRO_CELULAR } from './vidro';

/**
 * Moldura única das áreas logadas (DESIGN.md › Navegação), igual para cliente,
 * profissional, admin e super admin:
 *  - topo fixo: no celular some ao deslizar para baixo e volta ao deslizar para cima; sem barra, só três peças de vidro soltas (nome/logo, sino e
 *    conta) sobre uma faixa desfocada; no computador a
 *    marca Lembrê. À direita, idioma (computador), sino, troca de clínica e a conta;
 *  - celular: barra de baixo (até 5 posições, com "Mais" quando sobra item); arrastar a
 *    tela para o lado troca de aba;
 *  - tablet/computador: menu lateral, sem barra de baixo.
 * Telas de fluxo (pagamento, agendamento) passam em `semBarraEm` e escondem a barra.
 */
export function AppShell({
  menu,
  abas,
  mais,
  iconeMais,
  iconeSair,
  marca,
  titulo,
  acoes,
  conta,
  onSair,
  faixa,
  flutuante,
  convite,
  semBarraEm = [],
  conteudo,
  larguraMaxima = false,
}: {
  /** Menu lateral (tablet/computador): links soltos e grupos com sub-abas. */
  menu: NavEntrada[];
  /** Barra de baixo (celular). Com `mais`, use no máximo 4. */
  abas: NavItem[];
  /** Lista do "Mais" (celular); grupos abrem as sub-abas num cartão. */
  mais?: NavEntrada[];
  /** Ícone da posição "Mais" da barra de baixo (padrão: três pontos). */
  iconeMais?: NavItem['icon'];
  /** Ícone do "Sair" do rodapé do menu lateral (padrão: seta saindo). */
  iconeSair?: NavItem['icon'];
  marca?: { logo: ReactNode; titulo: string; subtitulo: string };
  /** Título do topo no celular (nome da clínica). */
  titulo: ReactNode;
  /** Sino, troca de clínica… (antes da conta). */
  acoes?: ReactNode;
  /** Menu da conta; null para visitante (as `acoes` trazem o "Entrar"). */
  conta: ReactNode | null;
  onSair?: () => void;
  /** Faixa abaixo do topo (ex.: aviso de teste grátis). */
  faixa?: ReactNode;
  /** Botão flutuante; fica acima da barra de baixo. */
  flutuante?: ReactNode;
  /** Convite no início da área (a primeira aba), ex.: receber avisos no celular. */
  convite?: ReactNode;
  semBarraEm?: RegExp[];
  /** Mostra isto no lugar da página da rota (ex.: clínica indisponível). */
  conteudo?: ReactNode;
  /** Conteúdo centralizado em 1152px (cliente e profissional). */
  larguraMaxima?: boolean;
}) {
  const t = useT();
  const { pathname } = useLocation();
  const comBarra = !semBarraEm.some((re) => re.test(pathname));
  const arrastoRef = useArrastarEntreAbas(abas, comBarra && !conteudo);
  const rolou = useRolou();
  const topoOculto = useTopoAoRolar();

  return (
    <div className="flex min-h-dvh bg-bg">
      <a href="#conteudo" className="skip-link">{t('comum.skipToContent')}</a>
      <SideNav items={menu} marca={marca} onSair={onSair} iconeSair={iconeSair} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-oculto={topoOculto || undefined}
          className={cn(
            'sticky top-0 z-20 transition-transform duration-base ease-out motion-reduce:transition-none md:border-b md:border-divider md:bg-bg-card',
            // A faixa desfocada desce 1.5rem abaixo do topo: sobe tudo junto.
            topoOculto && 'max-md:-translate-y-[calc(100%+1.5rem)]',
          )}
        >
          {/* Celular: faixa de vidro que borra o conteúdo rolando por baixo das peças. */}
          {/* Só aparece depois de rolar: parado, a arte do topo (folhas) fica limpa atrás das peças. */}
          <div aria-hidden className={cn('absolute inset-x-0 top-0 -bottom-6 bg-bg/40 backdrop-blur-md transition-opacity duration-base md:hidden', rolou ? 'opacity-100' : 'opacity-0')} style={{ WebkitMaskImage: FAIXA_TOPO, maskImage: FAIXA_TOPO }} />
          <div className="relative flex h-16 items-center gap-3 px-4 md:px-6 lg:px-8">
            <div className="min-w-0 flex-1 md:hidden">
              <div className={cn('inline-flex h-10 max-w-full items-center rounded-full px-3', VIDRO_CELULAR)}>
                {typeof titulo === 'string' ? <FitText className="min-w-0 font-display text-primary">{titulo}</FitText> : titulo}
              </div>
            </div>
            <img loading="eager" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="hidden h-8 w-auto md:block" />
            <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-2">
              <span className="hidden md:inline-flex">
                <LanguageSwitcher />
              </span>
              {acoes}
              {conta}
            </div>
          </div>
        </header>

        {faixa}

        <main
          id="conteudo"
          tabIndex={-1}
          className={cn(
            'w-full min-w-0 flex-1 overflow-x-clip px-4 pt-6 focus:outline-none md:px-6 md:pb-[calc(var(--aviso-cookies-h,0px)+2rem)] lg:px-8',
            // Espaço para a barra de baixo no celular (altura publicada pela própria barra) e para o aviso de cookies.
            comBarra
              ? 'pb-[calc(var(--bottom-nav-h,0px)+var(--aviso-cookies-h,0px)+1.5rem)]'
              : 'pb-[calc(var(--aviso-cookies-h,0px)+1.5rem)]',
            larguraMaxima && 'mx-auto max-w-6xl',
          )}
        >
          <div ref={arrastoRef}>
            <RouteErrorBoundary>
              {!conteudo && pathname === abas[0]?.to && convite}
              {conteudo ?? <Outlet />}
            </RouteErrorBoundary>
          </div>
        </main>
      </div>

      {flutuante}
      {comBarra && <TabBar items={abas} mais={mais} iconeMais={iconeMais} />}
    </div>
  );
}

/** A página já saiu do topo? (liga a faixa desfocada atrás das peças do celular) */
function useRolou() {
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    const medir = () => setRolou(window.scrollY > 4);
    medir();
    window.addEventListener('scroll', medir, { passive: true });
    return () => window.removeEventListener('scroll', medir);
  }, []);
  return rolou;
}
