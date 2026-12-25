import type { TextareaHTMLAttributes } from 'react';
import { forwardRef, useId } from 'react';
import { cn } from '@/lib/cn';

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, Props>(function Textarea(
  { label, hint, error, className, id, rows = 3, ...rest },
  ref
) {
  const reactId = useId();
  const areaId = id ?? rest.name ?? reactId;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={areaId} className="label">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={areaId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${areaId}-err` : hint ? `${areaId}-hint` : undefined}
        className={cn(
          'input-field min-h-[80px] resize-y',
          error && 'border-status-error focus:border-status-error focus:ring-status-error/20',
          className
        )}
        {...rest}
      />
      {error ? (
        <p id={`${areaId}-err`} className="mt-1 text-xs text-status-error">{error}</p>
      ) : hint ? (
        <p id={`${areaId}-hint`} className="mt-1 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
});
