import type { InputHTMLAttributes, ReactNode } from 'react';
import { forwardRef, useId } from 'react';
import { cn } from '@/lib/cn';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, Props>(function Input(
  { label, hint, error, leftIcon, rightIcon, className, id, ...rest },
  ref
) {
  const reactId = useId();
  const inputId = id ?? rest.name ?? reactId;
  const descId = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="label">
          {label}
        </label>
      )}
      <div className="group relative">
        {leftIcon && <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-muted transition-colors group-focus-within:text-primary">{leftIcon}</div>}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={descId}
          className={cn(
            'input-field',
            leftIcon && 'pl-10',
            rightIcon && 'pr-10',
            error && 'border-status-error focus:border-status-error focus:ring-status-error/20',
            className
          )}
          {...rest}
        />
        {rightIcon && <div className="absolute inset-y-0 right-3 flex items-center text-ink-muted transition-colors group-focus-within:text-primary">{rightIcon}</div>}
      </div>
      {error ? (
        <p id={`${inputId}-err`} className="mt-1 text-xs text-status-error">{error}</p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="mt-1 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
});
