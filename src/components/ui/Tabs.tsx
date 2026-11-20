import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type TabItem<T> = { id: T; label: string; icon?: ReactNode };

/**
 * Abas segmentadas do painel (DESIGN.md › Abas). Rolam para o lado no celular,
 * sem barra de rolagem visível.
 */
export function Tabs<T extends string | number>({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn('no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-divider bg-white p-1 shadow-card', className)}
    >
      {items.map((tb) => {
        const ativo = tb.id === value;
        return (
          <button
            key={String(tb.id)}
            type="button"
            role="tab"
            aria-selected={ativo}
            onClick={() => onChange(tb.id)}
            className={cn(
              'press inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors',
              ativo ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg',
            )}
          >
            {tb.icon}
            {tb.label}
          </button>
        );
      })}
    </div>
  );
}
