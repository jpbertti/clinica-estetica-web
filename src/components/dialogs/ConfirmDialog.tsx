import { useEffect, useId, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

interface Props {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  /** Ícone no círculo do topo. Padrão: interrogação (primary) ou alerta (danger). */
  icon?: ReactNode;
  /** Exige digitar esta palavra para liberar o botão (ações sem volta, como excluir conta). */
  requireText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmação única do app (DESIGN.md › Avisos): modal pequeno e centralizado,
 * ícone em círculo, título, explicação e dois botões do mesmo tamanho.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'primary',
  icon,
  requireText,
  loading,
  onConfirm,
  onCancel,
}: Props) {
  const t = useT();
  const danger = variant === 'danger';
  const [typed, setTyped] = useState('');
  const inputId = useId();
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);
  const blocked = !!requireText && typed.trim().toUpperCase() !== requireText.toUpperCase();

  return (
    <Modal open={open} onClose={loading ? () => {} : onCancel} size="sm" ariaLabel={title}>
      <div className="flex flex-col items-center pt-2 text-center">
        <span
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-full',
            danger ? 'bg-status-error-light text-status-error' : 'bg-soft-green text-primary',
          )}
          aria-hidden
        >
          {icon ?? (danger ? <AlertTriangle className="h-6 w-6" /> : <HelpCircle className="h-6 w-6" />)}
        </span>
        <h2 className="mt-4 font-display text-xl font-bold text-primary">{title}</h2>
        <div className="mt-2 text-sm leading-relaxed text-ink-muted">{message}</div>
      </div>

      {requireText && (
        <label htmlFor={inputId} className="mt-4 block text-left">
          <span className="text-sm text-ink">
            {t('confirmarDigitando.typeA')}<strong>{requireText}</strong>{t('confirmarDigitando.typeB')}
          </span>
          <input
            id={inputId}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={requireText}
            autoComplete="off"
            autoFocus
            disabled={loading}
            className="input-field mt-2"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !blocked) onConfirm();
            }}
          />
        </label>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="cancel" onClick={onCancel} disabled={loading}>
          {cancelLabel ?? t('comum.cancelar')}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} disabled={blocked}>
          {confirmLabel ?? t('comum.confirmar')}
        </Button>
      </div>
    </Modal>
  );
}

/* ── confirmar(): substitui o window.confirm ─────────────────────────────── */

type Opts = Omit<Props, 'open' | 'loading' | 'onConfirm' | 'onCancel'>;
interface State {
  opts: Opts | null;
  resolve: ((ok: boolean) => void) | null;
}
const useConfirmStore = create<State>(() => ({ opts: null, resolve: null }));

/** `if (!(await confirmar({ title, message, variant: 'danger' }))) return;` */
export function confirmar(opts: Opts): Promise<boolean> {
  return new Promise((resolve) => useConfirmStore.setState({ opts, resolve }));
}

/** Montado uma vez na raiz do app (main.tsx). */
export function ConfirmHost() {
  const { opts, resolve } = useConfirmStore();
  const close = (ok: boolean) => {
    resolve?.(ok);
    useConfirmStore.setState({ opts: null, resolve: null });
  };
  if (!opts) return null;
  return <ConfirmDialog open {...opts} onConfirm={() => close(true)} onCancel={() => close(false)} />;
}
