import { useEffect, useId, useRef, type ReactNode } from 'react';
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
  /** Nome do diálogo para leitores de tela quando não há `title`. */
  ariaLabel?: string;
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
  ariaLabel,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // As telas passam onClose novo a cada render; sem o ref, o efeito abaixo rodava de novo
  // a cada letra digitada e devolvia o foco ao painel (no celular, o teclado fechava).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableBackdropClose) {
        onCloseRef.current();
        return;
      }
      // Mantém o foco preso dentro do modal (acessibilidade por teclado).
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => panelRef.current?.focus(), 0);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(focusTimer);
      // Devolve o foco para o elemento que abriu o modal.
      prevFocus?.focus?.();
    };
  }, [open, disableBackdropClose]);

  if (!open) return null;

  return (
    <div role="presentation"
      className="modal-overlay"
      onClick={() => {
        if (!disableBackdropClose) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : (ariaLabel ?? 'Janela')}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'modal-panel focus:outline-none',
          SIZE[size]
        )}
      >
        {(title || icon) && (
          <header className="flex items-start gap-3 border-b border-divider px-6 py-4">
            {icon && <div className="text-primary">{icon}</div>}
            <div className="flex-1">
              {title && <h2 id={titleId} className="font-display text-xl font-bold text-primary">{title}</h2>}
              {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
            </div>
            <button type="button"
              onClick={onClose}
              className="rounded-full p-1 text-ink-muted hover:bg-bg hover:text-primary"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
          </header>
        )}
        <div className="fade-y flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="border-t border-divider px-6 py-4">{footer}</footer>}
      </div>
    </div>
  );
}
