import { Skeleton, Spinner } from '@/components/ui/Spinner';

interface Props {
  label?: string;
  /** "lista" (padrão): esqueleto de cards. "simples": só o indicador girando. */
  variant?: 'lista' | 'simples';
  /** Quantos cards de esqueleto mostrar (variant "lista"). */
  linhas?: number;
}

/**
 * Carregamento de tela ou seção. Só aparece se demorar mais de 300ms,
 * para não "piscar" em respostas rápidas. Ver DESIGN.md › Movimento.
 */
export function Loading({ label = 'Carregando...', variant = 'lista', linhas = 3 }: Props) {
  if (variant === 'simples') {
    return (
      <div className="loading-delay flex min-h-[200px] w-full items-center justify-center text-primary" role="status" aria-label={label}>
        <Spinner size="lg" />
      </div>
    );
  }
  return (
    <div className="loading-delay stack-list w-full" role="status" aria-live="polite" aria-label={label}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: linhas }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl bg-bg-card p-5 shadow-card">
          <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3 rounded-md" />
            <Skeleton className="h-3 w-1/2 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
