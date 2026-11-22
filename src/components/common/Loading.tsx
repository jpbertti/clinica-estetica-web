import { Skeleton, Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

type Variant = 'lista' | 'painel' | 'destaque' | 'relatorio' | 'formulario' | 'detalhe' | 'simples';

interface Props {
  label?: string;
  /**
   * Formato do esqueleto, igual ao do conteúdo que vai chegar:
   * - "lista" (padrão): cards de linha (ícone + duas linhas).
   * - "painel": cartão escuro de destaque + grade de indicadores (Painel, Início, resumo de relatórios).
   * - "destaque": só o cartão escuro (quando o resto da tela já está pronto).
   * - "relatorio": cartão escuro + seção com gráfico + linhas (detalhe de relatório).
   * - "formulario": pares rótulo + campo num cartão (telas de editar).
   * - "detalhe": avatar + linhas, abas e cartão de dados (detalhe de cliente).
   * - "simples": só o indicador girando (evite em telas: prefira um esqueleto).
   */
  variant?: Variant;
  /** Quantas linhas/campos mostrar (lista, formulario). */
  linhas?: number;
  /** Partes no rodapé do cartão escuro (painel, destaque, relatorio). */
  partes?: 2 | 3;
}

/** Cartão escuro de destaque: rótulo, valor grande e as partes embaixo. */
function DestaqueSkeleton({ partes = 2 }: { partes?: 2 | 3 }) {
  return (
    <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
      <div className="px-3 pb-3 pt-3">
        <div className="skeleton-dark h-3 w-28 rounded-md" />
        <div className="skeleton-dark mt-3 h-8 w-44 rounded-lg" />
      </div>
      <div className={cn('grid border-t border-white/10 pt-1', partes === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {Array.from({ length: partes }).map((_, i) => (
          <div key={i} className="px-3 py-3">
            <div className="skeleton-dark h-2.5 w-14 rounded-md" />
            <div className="skeleton-dark mt-2 h-4 w-20 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Eyebrow dourado + título de seção. */
function TituloSkeleton() {
  return (
    <div className="mb-4 space-y-2">
      <Skeleton className="h-3 w-20 rounded-md" />
      <Skeleton className="h-5 w-40 rounded-md" />
    </div>
  );
}

/**
 * Carregamento de tela ou seção. Só aparece se demorar mais de 300ms,
 * para não "piscar" em respostas rápidas. Ver DESIGN.md › Movimento.
 */
export function Loading({ label = 'Carregando...', variant = 'lista', linhas = 3, partes = 2 }: Props) {
  if (variant === 'simples') {
    return (
      <div className="loading-delay flex min-h-[200px] w-full items-center justify-center text-primary" role="status" aria-label={label}>
        <Spinner size="lg" />
      </div>
    );
  }

  const wrap = (children: React.ReactNode, className?: string) => (
    <div className={cn('loading-delay w-full', className)} role="status" aria-live="polite" aria-label={label}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );

  if (variant === 'painel') {
    return wrap(
      <>
        <DestaqueSkeleton partes={partes} />
        <section>
          <TituloSkeleton />
          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex min-h-24 flex-col justify-between rounded-2xl bg-bg-card p-3 shadow-card">
                <Skeleton className="h-7 w-8 rounded-md" />
                <Skeleton className="h-2.5 w-3/4 rounded-md" />
              </div>
            ))}
          </div>
        </section>
      </>,
      'flex flex-col gap-8',
    );
  }

  if (variant === 'relatorio') {
    return wrap(
      <>
        <DestaqueSkeleton partes={partes} />
        <section>
          <TituloSkeleton />
          <div className="rounded-2xl bg-bg-card p-5 shadow-card">
            <div className="flex h-40 items-end gap-2">
              {[45, 70, 35, 90, 60, 80, 50].map((h, i) => (
                <Skeleton key={i} className="flex-1 rounded-md" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </section>
        <section>
          <TituloSkeleton />
          <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {Array.from({ length: linhas }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 p-4">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2 rounded-md" />
                  <Skeleton className="h-3 w-1/3 rounded-md" />
                </div>
                <Skeleton className="h-4 w-16 rounded-md" />
              </div>
            ))}
          </div>
        </section>
      </>,
      'flex flex-col gap-8',
    );
  }

  if (variant === 'formulario') {
    return wrap(
      <div className="space-y-5 rounded-2xl bg-bg-card p-5 shadow-card">
        {Array.from({ length: linhas }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24 rounded-md" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>,
    );
  }

  if (variant === 'destaque') {
    return wrap(<DestaqueSkeleton partes={partes} />);
  }

  if (variant === 'detalhe') {
    return wrap(
      <>
        <div className="flex items-center gap-4">
          <Skeleton className="h-16 w-16 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-32 rounded-md" />
            <Skeleton className="h-4 w-44 rounded-md" />
          </div>
        </div>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full" />
          ))}
        </div>
        <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {Array.from({ length: linhas }).map((_, i) => (
            <div key={i} className="space-y-2 p-4">
              <Skeleton className="h-3 w-20 rounded-md" />
              <Skeleton className="h-4 w-2/3 rounded-md" />
            </div>
          ))}
        </div>
      </>,
      'flex flex-col gap-6',
    );
  }

  return wrap(
    Array.from({ length: linhas }).map((_, i) => (
      <div key={i} className="flex items-center gap-4 rounded-2xl bg-bg-card p-5 shadow-card">
        <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3 rounded-md" />
          <Skeleton className="h-3 w-1/2 rounded-md" />
        </div>
      </div>
    )),
    'stack-list',
  );
}
