import { useEffect, useRef, useState } from 'react';
import { Toaster, toast as hotToast, resolveValue, type Toast } from 'react-hot-toast';
import { AlertCircle, Check, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/ui/Spinner';

/**
 * Aviso rápido do app (DESIGN.md › Avisos). Todas as chamadas `toast.success/error/…`
 * passam por aqui: um único visual, no topo e no centro, com fechar e a barra
 * do tempo que falta para sumir.
 */
const KIND: Record<string, { icon: React.ReactNode; dot: string; barra: string }> = {
  success: { icon: <Check className="h-4 w-4 [--icon-stroke:2.5]" />, dot: 'bg-primary text-white', barra: 'bg-primary' },
  error: { icon: <AlertCircle className="h-4 w-4" />, dot: 'bg-status-error text-white', barra: 'bg-status-error' },
  blank: { icon: <Info className="h-4 w-4" />, dot: 'bg-soft-gold text-accent', barra: 'bg-accent' },
  loading: { icon: <Spinner size="sm" className="text-primary" />, dot: 'bg-soft-green', barra: 'bg-primary' },
};

/**
 * Barra que esvazia no tempo do aviso. Usa Web Animations (e não animação CSS),
 * para andar até com "reduzir movimento" ligado: ela marca tempo, não enfeita.
 * Para quando o mouse está em cima, como o próprio aviso.
 */
function BarraTempo({ duracao, cor, pausado }: { duracao: number; cor: string; pausado: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const anim = useRef<Animation | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    anim.current = el.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: duracao, easing: 'linear', fill: 'forwards' });
    return () => anim.current?.cancel();
  }, [duracao]);
  useEffect(() => {
    if (pausado) anim.current?.pause();
    else anim.current?.play();
  }, [pausado]);
  return <span ref={ref} data-testid="aviso-tempo" aria-hidden className={cn('absolute inset-x-0 bottom-0 h-1 origin-left', cor)} />;
}

function ToastCard({ t }: { t: Toast }) {
  const k = KIND[t.type] ?? KIND.blank;
  const [emCima, setEmCima] = useState(false);
  const temPrazo = t.type !== 'loading' && Number.isFinite(t.duration) && (t.duration ?? 0) > 0;
  return (
    <div
      {...t.ariaProps}
      onMouseEnter={() => setEmCima(true)}
      onMouseLeave={() => setEmCima(false)}
      className={cn(
        'pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-hidden rounded-2xl border border-divider bg-bg-card py-3 pl-4 pr-2 shadow-elev transition-[opacity,transform,filter] duration-base',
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
      {temPrazo && <BarraTempo duracao={t.duration as number} cor={k.barra} pausado={emCima} />}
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
