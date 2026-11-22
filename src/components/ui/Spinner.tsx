import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/**
 * Indicador de carregamento curto (botões, ações pontuais).
 * Para carregar uma tela ou lista, use `Loading` (esqueleto). Ver DESIGN.md › Movimento.
 */
export function Spinner({
  size = 'md',
  className,
  style,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  style?: CSSProperties;
}) {
  const s = size === 'sm' ? 'h-4 w-4 border-2' : size === 'lg' ? 'h-10 w-10 border-[3px]' : 'h-6 w-6 border-2';
  return (
    <span
      role="status"
      style={style}
      aria-label="Carregando"
      className={cn(
        'inline-block shrink-0 animate-spin rounded-full border-current border-r-transparent opacity-80 [animation-duration:800ms]',
        s,
        className,
      )}
    />
  );
}

/** Bloco de esqueleto com brilho. Dê altura/largura pelo className. */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden style={style} className={cn('skeleton', className)} />;
}
