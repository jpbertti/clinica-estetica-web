import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Lista de atalhos: linhas que levam a outra tela (perfil, relatórios, configurações).
 * Regra no DESIGN.md › Lista de atalhos. Nunca montar essa linha à mão.
 *
 * - Um cartão só (`bg-bg-card`), itens separados por fio.
 * - `grupo` opcional: nome do grupo no sobretítulo dourado acima do cartão.
 */
export function MenuList({ grupo, className, children }: { grupo?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      {grupo && <p className="eyebrow mb-2">{grupo}</p>}
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">{children}</ul>
    </div>
  );
}

/**
 * Linha da lista de atalhos: ícone num círculo verde claro, nome em Inter verde,
 * descrição em cinza e seta dourada. `perigo` deixa ícone, nome e seta em vermelho (sair, excluir conta).
 */
export function MenuItem({
  icone,
  titulo,
  descricao,
  onClick,
  perigo,
  disabled,
}: {
  icone: ReactNode;
  titulo: string;
  descricao?: ReactNode;
  onClick: () => void;
  perigo?: boolean;
  disabled?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-bg disabled:opacity-60"
      >
        <span
          className={cn(
            'grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full [&>img]:h-full [&>img]:w-full [&>img]:object-cover [&>svg]:h-5 [&>svg]:w-5',
            perigo ? 'bg-status-error-light text-status-error' : 'bg-primary/10 text-primary',
          )}
        >
          {icone}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block font-display text-base font-bold', perigo ? 'text-status-error' : 'text-primary')}>{titulo}</span>
          {descricao && <span className="block text-sm text-ink-muted">{descricao}</span>}
        </span>
        <ChevronRight className={cn('h-4 w-4 shrink-0', perigo ? 'text-status-error' : 'text-accent')} />
      </button>
    </li>
  );
}
