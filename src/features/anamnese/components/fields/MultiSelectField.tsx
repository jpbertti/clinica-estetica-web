import type { OptionDef } from '../../schema/types';
import { cn } from '@/lib/cn';

interface Props {
  label: string;
  options: OptionDef[];
  value: string[];
  onChange: (v: string[]) => void;
  readOnly?: boolean;
}

/** Chips toggláveis (seleção múltipla). */
export function MultiSelectField({ label, options, value, onChange, readOnly }: Props) {
  const selected = new Set(value ?? []);
  const toggle = (v: string) => {
    if (readOnly) return;
    const next = new Set(selected);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    onChange([...next]);
  };
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const on = selected.has(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              disabled={readOnly}
              onClick={() => toggle(opt.value)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed',
                on ? 'border-accent bg-accent text-white' : 'border-divider text-ink hover:bg-bg'
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
