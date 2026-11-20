import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Estado vazio padrão (DESIGN.md › Estado vazio).
 * - `page` (padrão): lista principal da tela vazia. Ícone num círculo suave, título em Playfair.
 * - `compact`: dentro de card, aba, modal ou bloco secundário.
 * Sempre diga o que vai aparecer ali e, quando houver, o próximo passo (`action`).
 */
export function EmptyState({
  title = 'Nada por aqui ainda',
  description,
  icon,
  action,
  variant = 'page',
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  variant?: 'page' | 'compact';
  className?: string;
}) {
  const page = variant === 'page';
  return (
    <div
      className={cn(
        'anim-fade flex flex-col items-center justify-center text-center',
        page ? 'gap-3 px-4 py-12' : 'gap-2 px-4 py-8',
        className,
      )}
    >
      <div
        aria-hidden
        className={cn(
          'flex items-center justify-center rounded-full bg-primary/5 text-primary/70',
          page ? 'mb-1 h-16 w-16 [&>svg]:h-7 [&>svg]:w-7' : 'h-10 w-10 [&>svg]:h-5 [&>svg]:w-5',
        )}
      >
        {icon ?? <Inbox />}
      </div>
      <p
        className={
          page
            ? 'font-display text-xl font-bold text-primary'
            : description
              ? 'text-sm font-semibold text-ink'
              : 'max-w-sm text-sm text-ink-muted'
        }
      >
        {title}
      </p>
      {description && <p className="max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
