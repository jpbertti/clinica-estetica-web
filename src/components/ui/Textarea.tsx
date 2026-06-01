import type { TextareaHTMLAttributes } from 'react';
import { forwardRef } from 'react';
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
  const areaId = id ?? rest.name ?? Math.random().toString(36).slice(2);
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
        className={cn(
          'input-field min-h-[80px] resize-y',
          error && 'border-status-error focus:border-status-error focus:ring-status-error/20',
          className
        )}
        {...rest}
      />
      {error ? (
        <p className="mt-1 text-xs text-status-error">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
});
