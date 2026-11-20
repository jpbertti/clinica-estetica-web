import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Ornamento de fechamento (DESIGN.md › Tela de resultado): dois fios dourados
 * que somem nas pontas e uma estrela no meio. Marca o fim de um fluxo.
 * Já vem no <ResultScreen>; use solto só em telas de finalização.
 */
export function Ornament({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('flex w-full items-center gap-4', className)}>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-accent/40" />
      <Sparkles className="h-5 w-5 shrink-0 text-accent-bright" />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-accent/40" />
    </div>
  );
}
