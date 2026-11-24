import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

type Variant = 'primary' | 'outline' | 'text' | 'danger' | 'cancel';
type Size = 'sm' | 'md' | 'lg';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-600 shadow-card',
  outline: 'border border-primary text-primary hover:bg-primary-50',
  text: 'text-primary hover:bg-primary-50',
  danger: 'bg-status-error text-white hover:opacity-90',
  // Cancelar / fechar sem salvar: sempre dourado (DESIGN.md › Texto). Cancelar que destrói algo usa danger.
  cancel: 'text-accent hover:bg-accent/10',
};

// Alturas fixas (DESIGN.md › Botões): lg 48 (ação principal da tela), md 44, sm 36.
const SIZE: Record<Size, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  leftIcon,
  rightIcon,
  className,
  children,
  disabled,
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-fast active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        VARIANT[variant],
        SIZE[size],
        className
      )}
    >
      {loading ? (
        <Spinner size="sm" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  );
}
