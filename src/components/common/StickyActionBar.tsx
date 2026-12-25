import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Barra de ação fixa no rodapé (DESIGN.md › Barra de ação).
 * Para o botão que conclui a tela (Confirmar, Próximo, Salvar) em telas longas.
 * Gruda acima da navegação inferior (`--bottom-nav-h`) e do aviso de cookies
 * (`--aviso-cookies-h`), e nunca fica por baixo deles.
 * - `bleed`: anula o recuo lateral do <main> para ocupar a largura toda.
 * - `mobileOnly`: some no desktop, quando a tela já tem o botão numa coluna lateral.
 * - `stack`: botões um embaixo do outro, largura total (padrão no cliente).
 */
export function StickyActionBar({
  children,
  bleed,
  mobileOnly,
  stack,
  className,
}: {
  children: ReactNode;
  bleed?: boolean;
  mobileOnly?: boolean;
  stack?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'sticky z-10 mt-6 border-t border-divider bg-bg/95 px-4 pt-3 backdrop-blur md:px-6 lg:px-8',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        bleed && '-mx-4 md:-mx-6 lg:-mx-8',
        mobileOnly && 'lg:hidden',
        className,
      )}
      style={{ bottom: 'calc(var(--bottom-nav-h, 0px) + var(--aviso-cookies-h, 0px))' }}
    >
      <div
        className={cn(
          'mx-auto max-w-6xl',
          stack ? 'flex flex-col gap-3' : 'flex flex-wrap items-center justify-end gap-3',
        )}
      >
        {children}
      </div>
    </div>
  );
}
