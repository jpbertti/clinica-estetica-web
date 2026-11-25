import { Toaster, toast as hotToast, resolveValue, type Toast } from 'react-hot-toast';
import { AlertCircle, Check, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/ui/Spinner';

/**
 * Aviso rápido do app (DESIGN.md › Avisos). Todas as chamadas `toast.success/error/…`
 * passam por aqui: um único visual, no topo e no centro, com fechar.
 */
const KIND: Record<string, { icon: React.ReactNode; dot: string }> = {
  success: { icon: <Check className="h-4 w-4 [--icon-stroke:2.5]" />, dot: 'bg-primary text-white' },
  error: { icon: <AlertCircle className="h-4 w-4" />, dot: 'bg-status-error text-white' },
  blank: { icon: <Info className="h-4 w-4" />, dot: 'bg-soft-gold text-accent' },
  loading: { icon: <Spinner size="sm" className="text-primary" />, dot: 'bg-soft-green' },
};

function ToastCard({ t }: { t: Toast }) {
  const k = KIND[t.type] ?? KIND.blank;
  return (
    <div
      {...t.ariaProps}
      className={cn(
        'pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border border-divider bg-bg-card py-3 pl-4 pr-2 shadow-elev transition-[opacity,transform,filter] duration-base',
        t.visible ? 'translate-y-0 opacity-100 blur-0' : '-translate-y-2 opacity-0 blur-[4px]',
      )}
    >
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', k.dot)} aria-hidden>
        {k.icon}
      </span>
      <p className="min-w-0 flex-1 text-sm font-medium text-ink">{resolveValue(t.message, t)}</p>
      {t.type !== 'loading' && (
        <button
          type="button"
          onClick={() => hotToast.dismiss(t.id)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-fast hover:bg-bg hover:text-primary"
          aria-label="Fechar aviso"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function AppToaster() {
  return (
    <Toaster
      position="top-center"
      gutter={8}
      containerStyle={{ top: 16, left: 16, right: 16 }}
      toastOptions={{ duration: 3500, success: { duration: 3000 }, error: { duration: 5000 } }}
    >
      {(t) => <ToastCard t={t} />}
    </Toaster>
  );
}
