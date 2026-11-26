import { useEffect, useRef, type ReactNode } from 'react';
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
  const ref = useRef<HTMLDivElement>(null);

  // Mantém a aba ativa visível quando a faixa rola (ex.: tela aberta direto na última aba).
  useEffect(() => {
    const box = ref.current;
    const ativo = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !ativo) return;
    const esq = ativo.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    const dir = esq + ativo.offsetWidth;
    if (esq < box.scrollLeft) box.scrollLeft = esq - 16;
    else if (dir > box.scrollLeft + box.clientWidth) box.scrollLeft = dir - box.clientWidth + 16;
  }, [value]);

  return (
    <div
      ref={ref}
      role="tablist"
      className={cn('concentric no-scrollbar fade-x flex gap-1 overflow-x-auto border border-divider bg-bg-card shadow-card', className)}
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
              'press inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-semibold transition-colors',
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
