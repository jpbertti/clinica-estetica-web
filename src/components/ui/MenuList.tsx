import { Children, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Lista de atalhos: linhas que levam a outra tela (perfil, relatórios, configurações).
 * Regra no DESIGN.md › Lista de atalhos. Nunca montar essa linha à mão.
 *
 * - Um cartão só (`bg-bg-card`), itens separados por fio.
 * - `grupo` opcional: nome do grupo no sobretítulo dourado acima do cartão.
 * - `variante="grade"`: cartão com o grupo como título e os itens em cartõezinhos
 *   (1 coluna no celular, 2 no tablet, 3 no computador). O último ocupa o resto da linha.
 * - `variante="perigo"`: cartão de borda vermelha para excluir conta e sair, longe dos demais.
 */
export function MenuList({
  grupo,
  className,
  variante = 'lista',
  children,
}: {
  grupo?: string;
  className?: string;
  variante?: 'lista' | 'grade' | 'perigo';
  children: ReactNode;
}) {
  if (variante === 'grade') {
    // O último cartão ocupa o resto da linha (sem buraco no fim da grade).
    const n = Children.toArray(children).length;
    return (
      <section className={cn('concentric bg-bg-card shadow-card [--p:0.75rem] [--r:1rem]', className)}>
        {grupo && <h3 className="px-2 pb-3 pt-1 font-display text-lg font-bold text-primary">{grupo}</h3>}
        <ul
          className={cn(
            'grid gap-3 sm:grid-cols-2 lg:grid-cols-3',
            '[&>li]:rounded-xl [&>li]:bg-bg/40 [&>li]:ring-1 [&>li]:ring-divider',
            n % 2 === 1 && 'sm:[&>li:last-child]:col-span-2',
            n % 3 === 1 ? 'lg:[&>li:last-child]:col-span-3' : n % 3 === 2 ? 'lg:[&>li:last-child]:col-span-2' : 'lg:[&>li:last-child]:col-span-1',
            '[&>li>button]:h-full [&>li>button]:rounded-xl [&>li>button:hover]:bg-bg/70',
          )}
        >
          {children}
        </ul>
      </section>
    );
  }
  return (
    <div className={className}>
      {grupo && <p className="eyebrow mb-2">{grupo}</p>}
      <ul
        className={cn(
          'divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card',
          variante === 'perigo' && 'divide-status-error/15 ring-1 ring-status-error/25',
        )}
      >
        {children}
      </ul>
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
            'grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full [&>img:not(.icone-sistema)]:h-full [&>img:not(.icone-sistema)]:w-full [&>img:not(.icone-sistema)]:object-cover [&>svg]:h-5 [&>svg]:w-5',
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
