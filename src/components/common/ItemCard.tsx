import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { usePilulaDeslizante } from '@/components/ui/PilulaDeslizante';

/**
 * Cartão de item das listas do admin (DESIGN.md › Listas em cartões): Clientes,
 * Profissionais, Produtos e Lista de espera. Grade de cartões separados, nome em
 * Playfair verde, apoio em cinza e valores em tinta no rodapé.
 *
 * Tocar no cartão abre o item (`onAbrir`): o nome é o botão e cobre o cartão inteiro.
 * Botões do menu e do rodapé ficam por cima (`relative z-10`) e continuam clicáveis.
 */
export function ItemCard({
  midia,
  titulo,
  selos,
  children,
  menu,
  rodape,
  onAbrir,
  apagado = false,
  rotuloAbrir,
}: {
  /** Foto, inicial ou ícone (56px). */
  midia?: ReactNode;
  titulo: ReactNode;
  /** Badges ao lado do nome (Admin, Inativo, Novo). */
  selos?: ReactNode;
  /** Linhas de apoio (cinza). */
  children?: ReactNode;
  /** Menu ⋮ ou ação no canto. */
  menu?: ReactNode;
  /** Valores e ações, separados por uma linha. */
  rodape?: ReactNode;
  onAbrir?: () => void;
  /** Item inativo: fica mais claro. */
  apagado?: boolean;
  rotuloAbrir?: string;
}) {
  return (
    <article
      className={cn(
        'relative flex flex-col rounded-2xl bg-bg-card p-4 shadow-card transition',
        onAbrir && 'hover:shadow-elev',
      )}
    >
      <div className={cn('flex flex-1 items-start gap-3', apagado && 'opacity-60')}>
        {midia && <div className="shrink-0">{midia}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 max-w-full truncate font-display text-base font-bold text-primary">
              {onAbrir ? (
                <button
                  type="button"
                  onClick={onAbrir}
                  aria-label={rotuloAbrir}
                  className="max-w-full truncate text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary/30"
                >
                  {titulo}
                </button>
              ) : (
                titulo
              )}
            </h3>
            {selos}
          </div>
          {children && <div className="mt-1 space-y-1 text-sm text-ink-muted">{children}</div>}
        </div>
        {menu && <div className="relative z-10 -mr-2 -mt-2 shrink-0">{menu}</div>}
      </div>
      {rodape && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-3">
          {rodape}
        </div>
      )}
    </article>
  );
}

/** Dado do rodapé: rótulo em sobretítulo em cima, valor em tinta embaixo. */
export function ItemDado({ rotulo, valor, tom }: { rotulo: string; valor: ReactNode; tom?: 'alerta' | 'erro' }) {
  return (
    <div className="min-w-0">
      <p className="eyebrow-sm">{rotulo}</p>
      <p
        className={cn(
          'num truncate text-sm font-semibold',
          tom === 'alerta' ? 'text-status-warning' : tom === 'erro' ? 'text-status-error' : 'text-ink',
        )}
      >
        {valor}
      </p>
    </div>
  );
}

/** Miniatura quadrada (produto sem foto, item sem avatar). */
export function ItemMiniatura({ src, icone }: { src?: string | null; icone: ReactNode }) {
  return (
    <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
      {src ? <img loading="lazy" decoding="async" src={src} alt="" className="h-full w-full object-cover" /> : icone}
    </span>
  );
}

/** Grade de cartões: 1 coluna no celular, 2 no tablet, 3 no computador e 4 em telas largas. */
export function ItemGrid({ children }: { children: ReactNode }) {
  return <div className="anim-stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{children}</div>;
}

/** Chips de filtro (um ativo por vez), rolam de lado no celular. */
export function FiltroChips<K extends string>({
  opcoes,
  valor,
  onChange,
}: {
  opcoes: { key: K; label: string }[];
  valor: K;
  onChange: (k: K) => void;
}) {
  const { ref, pilula, grupo } = usePilulaDeslizante<HTMLDivElement>(valor);
  return (
    <div ref={ref} {...grupo} className="no-scrollbar fade-x relative -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {pilula}
      {opcoes.map((f) => (
        <button
          key={f.key}
          type="button"
          onClick={() => onChange(f.key)}
          aria-pressed={valor === f.key}
          className={cn(
            'press h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors duration-base',
            valor === f.key ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
          )}
        >
          <span className="relative">{f.label}</span>
        </button>
      ))}
    </div>
  );
}
