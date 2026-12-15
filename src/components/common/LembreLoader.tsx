import { cn } from '@/lib/cn';

/**
 * Carregamento com a marca: a estrela dourada da logo "respira" e o traço de baixo
 * se desenha do centro para fora, como no LEMBRÊ escrito. Substitui o spinner de tela.
 *
 * - `pagina`: troca de tela (fallback do Suspense). Só a estrela e o traço.
 * - `app`: abertura do app, tela cheia, com a logo escrita em cima.
 *
 * Com "reduzir movimento" a estrela fica parada (regra global do index.css).
 */
export function LembreLoader({
  variant = 'pagina',
  label = 'Carregando...',
  className,
}: {
  variant?: 'pagina' | 'app';
  label?: string;
  className?: string;
}) {
  const marca = (
    <span className="vl-mark" aria-hidden="true">
      <span className="vl-glow" />
      <svg className="vl-star" viewBox="0 0 100 100" width="48" height="48">
        <defs>
          <linearGradient id="vl-ouro" x1="0" y1="0" x2="1" y2="1">
            {/* Dourado da paleta (DESIGN.md › Cores): claro, médio e escuro no mesmo matiz. */}
            <stop offset="0%" style={{ stopColor: 'oklch(88% calc(var(--gold-c) * 1.1) var(--gold-h))' }} />
            <stop offset="55%" style={{ stopColor: 'oklch(78% var(--gold-c) var(--gold-h))' }} />
            <stop offset="100%" style={{ stopColor: 'oklch(64% var(--gold-c) var(--gold-h))' }} />
          </linearGradient>
        </defs>
        <path
          d="M50 4 C53 36 64 47 96 50 C64 53 53 64 50 96 C47 64 36 53 4 50 C36 47 47 36 50 4 Z"
          fill="url(#vl-ouro)"
        />
      </svg>
      <span className="vl-line" />
    </span>
  );

  if (variant === 'app') {
    return (
      <div
        className={cn('fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-bg', className)}
        role="status"
        aria-label={label}
      >
        <img loading="eager" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="vl-word h-9 w-auto" />
        {marca}
      </div>
    );
  }

  return (
    <div
      className={cn('loading-delay flex min-h-[60dvh] w-full items-center justify-center', className)}
      role="status"
      aria-label={label}
    >
      {marca}
    </div>
  );
}
