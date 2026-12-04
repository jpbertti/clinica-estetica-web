import type { ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { FitText } from '@/components/common/FitText';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { SideNav } from './SideNav';
import { TabBar } from './TabBar';
import type { NavItem } from './types';

/**
 * Moldura única das áreas logadas (DESIGN.md › Navegação), igual para cliente,
 * profissional, admin e super admin:
 *  - topo fixo: no celular o nome da clínica (uma linha, FitText); no computador a
 *    marca Vellora. À direita, idioma (computador), sino, troca de clínica e a conta;
 *  - celular: barra de baixo (até 5 posições, com "Mais" quando sobra item);
 *  - tablet/computador: menu lateral, sem barra de baixo.
 * Telas de fluxo (pagamento, agendamento) passam em `semBarraEm` e escondem a barra.
 */
export function AppShell({
  menu,
  abas,
  mais,
  marca,
  titulo,
  acoes,
  conta,
  onSair,
  faixa,
  flutuante,
  semBarraEm = [],
  conteudo,
  larguraMaxima = false,
}: {
  /** Menu lateral (tablet/computador). */
  menu: NavItem[];
  /** Barra de baixo (celular). Com `mais`, use no máximo 4. */
  abas: NavItem[];
  mais?: NavItem[];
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
  semBarraEm?: RegExp[];
  /** Mostra isto no lugar da página da rota (ex.: clínica indisponível). */
  conteudo?: ReactNode;
  /** Conteúdo centralizado em 1152px (cliente e profissional). */
  larguraMaxima?: boolean;
}) {
  const t = useT();
  const { pathname } = useLocation();
  const comBarra = !semBarraEm.some((re) => re.test(pathname));

  return (
    <div className="flex min-h-dvh bg-bg">
      <a href="#conteudo" className="skip-link">{t('common.skipToContent')}</a>
      <SideNav items={menu} marca={marca} onSair={onSair} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-divider bg-bg-card">
          <div className="flex h-16 items-center gap-3 px-4 md:px-6 lg:px-8">
            <div className="min-w-0 flex-1 md:hidden">
              {typeof titulo === 'string' ? <FitText className="font-display text-primary">{titulo}</FitText> : titulo}
            </div>
            <img loading="eager" src="/vellora_escrito.webp" alt="Vellora" width={384} height={109} className="hidden h-8 w-auto md:block" />
            <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-2">
              <span className="hidden md:inline-flex">
                <LanguageSwitcher compact />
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
            'w-full min-w-0 flex-1 overflow-x-clip px-4 pt-6 focus:outline-none md:px-6 md:pb-8 lg:px-8',
            // Espaço para a barra de baixo no celular (altura publicada pela própria barra).
            comBarra ? 'pb-[calc(var(--bottom-nav-h,0px)+1.5rem)]' : 'pb-6',
            larguraMaxima && 'mx-auto max-w-6xl',
          )}
        >
          <RouteErrorBoundary>
            {conteudo ?? <Outlet />}
          </RouteErrorBoundary>
        </main>
      </div>

      {flutuante}
      {comBarra && <TabBar items={abas} mais={mais} />}
    </div>
  );
}
