import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Cabeçalho de seção padrão da vitrine do cliente:
 *  - `eyebrow` (opcional) em dourado, maiúsculas, acima do título
 *  - `title` em fonte display, cor primária
 *  - `action` (opcional) alinhada à direita
 */
export function SectionTitle({
  eyebrow,
  title,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-3', className)}>
      <div>
        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-accent">
            {eyebrow}
          </p>
        )}
        <h2 className="font-display text-2xl font-bold text-primary md:text-3xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}
