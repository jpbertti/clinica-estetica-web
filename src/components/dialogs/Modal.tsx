import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Quando true, não fecha ao clicar no backdrop. */
  disableBackdropClose?: boolean;
}

const SIZE: Record<NonNullable<Props['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  size = 'md',
  disableBackdropClose,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableBackdropClose) onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, disableBackdropClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!disableBackdropClose) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-elev',
          SIZE[size]
        )}
      >
        {(title || icon) && (
          <header className="flex items-start gap-3 border-b border-divider px-6 py-4">
            {icon && <div className="text-primary">{icon}</div>}
            <div className="flex-1">
              {title && <h2 className="font-display text-xl font-bold text-primary">{title}</h2>}
              {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
            </div>
            <button
              onClick={onClose}
              className="rounded-full p-1 text-ink-muted hover:bg-bg hover:text-primary"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
          </header>
        )}
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="border-t border-divider px-6 py-4">{footer}</footer>}
      </div>
    </div>
  );
}
