import { cn } from '@/lib/cn';

/**
 * Interruptor liga/desliga padrão (DESIGN.md › Campos). Trilho de 44×24, bolinha de 20.
 * Use `label` quando não houver texto visível ao lado, para leitores de tela.
 */
export function Toggle({
  checked,
  onChange,
  disabled,
  label,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
    >
      <ToggleTrack checked={checked} />
    </button>
  );
}

/** Só o desenho do interruptor, para quando a linha inteira já é o botão. */
export function ToggleTrack({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative block h-6 w-11 shrink-0 rounded-full transition-colors duration-fast',
        checked ? 'bg-primary' : 'bg-divider',
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-fast',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </span>
  );
}
