import type { OptionDef } from '../../schema/types';
import { cn } from '@/lib/cn';

interface Props {
  label: string;
  options: OptionDef[];
  value: string[];
  onChange: (v: string[]) => void;
  readOnly?: boolean;
}

export function ChecklistField({ label, options, value, onChange, readOnly }: Props) {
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map((opt) => {
          const on = selected.has(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              disabled={readOnly}
              onClick={() => toggle(opt.value)}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed',
                on ? 'border-primary bg-primary-50 text-primary' : 'border-divider text-ink hover:bg-bg'
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  on ? 'border-primary bg-primary text-white' : 'border-divider'
                )}
              >
                {on && '✓'}
              </span>
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
