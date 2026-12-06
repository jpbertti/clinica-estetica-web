import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Linha do cartão de resumo: ícone redondo, rótulo e valor.
 * Rótulo em sobretítulo; o que é (serviço, produto) em Playfair verde, o dado em tinta.
 * Usar dentro de
 * `divide-y divide-divider rounded-2xl bg-bg-card shadow-card`.
 */
export function LinhaResumo({
  icone,
  label,
  valor,
  apoio,
  destaque,
  num,
}: {
  icone: ReactNode;
  label: string;
  valor: ReactNode;
  apoio?: ReactNode;
  destaque?: boolean;
  num?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow-sm">{label}</p>
        <p
          className={cn(
            destaque ? 'font-display text-lg font-bold leading-snug text-primary' : 'text-base font-semibold text-ink',
            num && 'num',
          )}
        >
          {valor}
        </p>
        {apoio && <p className="text-sm text-ink-muted">{apoio}</p>}
      </div>
    </div>
  );
}
