import { useId, type ReactNode } from 'react';

/**
 * Linha de lista com ícone no círculo verde claro, nome em verde, apoio em cinza
 * e um campo numérico curto no fim, com a unidade dentro (%, h, pts).
 */
export function LinhaValor({
  icone,
  titulo,
  apoio,
  sufixo,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
}: {
  icone?: ReactNode;
  titulo: string;
  apoio?: string;
  sufixo?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      {icone && (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
          {icone}
        </span>
      )}
      <label htmlFor={id} className="min-w-0 flex-1">
        <span className="block font-semibold text-primary">{titulo}</span>
        {apoio && <span className="block text-sm text-ink-muted">{apoio}</span>}
      </label>
      <div className="relative w-28 shrink-0">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
          className={sufixo ? 'input-field pl-3 pr-10 text-right' : 'input-field pl-3 text-right'}
        />
        {sufixo && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-ink-muted">{sufixo}</span>
        )}
      </div>
    </div>
  );
}
