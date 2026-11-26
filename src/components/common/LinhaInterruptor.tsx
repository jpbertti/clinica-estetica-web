import type { ReactNode } from 'react';
import { ToggleTrack } from '@/components/ui/Toggle';

/**
 * Linha inteira que liga e desliga, para listas em cartão único (`ul divide-y`):
 * ícone no círculo verde claro (opcional), nome em verde, apoio em cinza e o interruptor no fim.
 */
export function LinhaInterruptor({
  icone,
  titulo,
  descricao,
  ligado,
  onToggle,
  disabled,
}: {
  icone?: ReactNode;
  titulo: string;
  descricao?: ReactNode;
  ligado: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={onToggle}
      disabled={disabled}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
    >
      {icone && (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
          {icone}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-primary">{titulo}</span>
        {descricao && <span className="block text-sm text-ink-muted">{descricao}</span>}
      </span>
      <ToggleTrack checked={ligado} />
    </button>
  );
}
